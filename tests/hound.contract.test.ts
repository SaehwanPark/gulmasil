import { expect, it } from 'vitest';
import { encodeAdventure, decodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, observeExperimentalClock, setExperimentalPaused } from '../src/application/experimentalClock.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { eyeHeight } from '../src/engine/elevation.ts';

const pack = getNodeContentPack();
const game = (seed = 'hound-1', hero = 'warrior') => createNewRun(seed, pack, undefined, 'deep_campaign', hero);
const observe = (s: ReturnType<typeof startAdventure>) => observeExperimentalClock(s, pack).observation;

/** 수락된 입력만 이어 붙인다. */
function play(start: ReturnType<typeof startAdventure>, inputs: Parameters<typeof replayClock>[1]) {
  const next = replayClock(start, inputs, pack);
  if (!next.ok) throw new Error(next.reason);
  return next.state;
}

it('첫 경로에 한 마리만 보이고 계단·보상·난수와 기존 원정이 보존된다', () => {
  for (const seed of ['hound-1', 'hound-2', 'hound-19', 'crypt-1728']) {
    const classic = game(seed);
    const old = startAdventure(classic, pack, 38);
    const fresh = startAdventure(classic, pack, 58);
    expect(old.game.floors).toEqual(classic.floors);
    expect(fresh.game.rng).toEqual(old.game.rng);
    const { enemies, ...rest } = getCurrentFloorState(old.game);
    const { enemies: current, ...after } = getCurrentFloorState(fresh.game);
    expect(after).toEqual(rest);
    expect(current.map(e => [e.id, e.xpValue])).toEqual(enemies.map(e => [e.id, e.xpValue]));
    expect(observe(fresh).visibleEnemies.map(e => e.form)).toEqual(['hound']);
  }
});

it.each([
  { rules: 58, bite: 2800, yaw: -Math.PI / 2, dodgeYaw: 0, look: 3 * Math.PI / 4, landingY: 24 },
  { rules: 59, bite: 3260, yaw: Math.PI, dodgeYaw: -Math.PI / 2, look: Math.PI / 4, landingY: 43 },
] as const)('규칙 $rules · 방향 확정 후 복원·회피·전사 반격이 연속 진행과 같다', ({ rules, bite, yaw, dodgeYaw, look, landingY }) => {
  const start = startAdventure(game(), pack, rules);
  const pending = play(start, [{ command: 'advance', at: bite - 600 }]);
  const warning = observe(pending).visibleEnemies[0]?.warning;
  expect(warning).toMatchObject({ danger: true, impactAt: bite, yaw });
  expect(play(pending, [{ command: 'advance', at: bite }]).game.player.hp).toBeLessThan(start.game.player.hp);
  const restored = decodeAdventure(encodeAdventure(pending), pack);
  if (!restored) throw new Error('도약 예고 복원 실패');
  const dodge = [
    { command: 'steer', at: bite - 550, yaw: dodgeYaw }, { command: 'steer', at: bite - 250, yaw: null },
  ] as const;
  const avoided = play(pending, dodge);
  expect(observe(avoided).visibleEnemies[0]?.warning).toEqual({ ...warning, danger: false });
  const landing = play(avoided, [{ command: 'advance', at: bite + 200 }]);
  expect(observe(landing).visibleEnemies[0]).toMatchObject({ pos: { x: rules === 58 ? 5 : 14, y: landingY }, recovering: true });
  const counter = [
    { command: 'look', at: bite + 300, yaw: look, pitch: -.47 },
    { command: 'primary', down: true, at: bite + 300 }, { command: 'primary', down: false, at: bite + 300 },
    { command: 'advance', at: bite + 950 },
  ] as const;
  const hit = play(landing, counter);
  expect(hit.game.player.hp).toBe(start.game.player.hp);
  expect(hit.publicEvents.at(-1)).toMatchObject({ type: 'attacked', attackerId: 'player' });
  expect(play(setExperimentalPaused(restored.state, false), [...dodge, ...counter])).toEqual(hit);
});

it.each([0, 950, 2100, 2890])('%ims에 움직이는 몸통과 등 위가 구분된다', at => {
  const view = observe(play(startAdventure(game('hound-1', 'ranger'), pack), [{ command: 'advance', at }]));
  const enemy = view.visibleEnemies[0];
  if (!enemy) throw new Error('야생견이 보이지 않음');
  const dx = enemy.pos.x - view.position.x, dy = enemy.pos.y - view.position.y;
  const shot = { kind: 'aim', attack: 'shoot', yaw: Math.atan2(dx, -dy) } as const;
  const pitch = Math.atan2(.38 - eyeHeight, Math.hypot(dx, dy));
  expect(projectilePath(view, shot)?.targets).toEqual([]);
  expect(projectilePath(view, { ...shot, pitch })?.targets).toEqual([enemy]);
});

it.each(['wall', 'body'])('목표가 비어도 %s 너머로 도약하지 않는다', obstacle => {
  const bite = 2800, dodgeYaw = 0;
  const ready = play(startAdventure(game(), pack, 58), [
    { command: 'steer', at: bite - 550, yaw: dodgeYaw }, { command: 'steer', at: bite - 250, yaw: null },
  ]);
  const floor = getCurrentFloorState(ready.game);
  const other = floor.enemies.find(e => !e.form);
  if (!other) throw new Error('점유 진단용 적 누락');
  const pos = { x: 5, y: 24 };
  const enemies = floor.enemies.map(e => e === other && obstacle === 'body' ? { ...e, pos } : e);
  const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) =>
    obstacle === 'wall' && y === pos.y && x === pos.x ? 'wall' : tile));
  const floors = ready.game.floors.map(f => f === floor ? { ...f, enemies, map: { ...f.map, tiles } } : f);
  const after = play({ ...ready, game: { ...ready.game, floors } }, [{ command: 'advance', at: bite + 200 }]);
  expect(getCurrentFloorState(after.game).enemies.find(e => e.form)?.pos).toEqual({ x: 6, y: 24 });
});

it.each([0, .25])('문턱과 단차 %s에서 낮은 옆구리만 맞는다', level => {
  const view = observe(play(startAdventure(game('hound-1', 'ranger'), pack, 58), [{ command: 'advance', at: 950 }]));
  const enemy = view.visibleEnemies[0];
  if (!enemy) throw new Error('야생견이 보이지 않음');
  const ground = view.tiles.map(row => row.map((_, x) => ({
    level: x >= 6 ? level : 0, riseX: 0, riseY: 0, ceiling: 2,
  })));
  const dx = enemy.pos.x - view.position.x, dy = enemy.pos.y - view.position.y;
  const shoot = (height: number) => projectilePath({ ...view, ground }, { kind: 'aim', attack: 'shoot',
    yaw: Math.atan2(dx, -dy), pitch: Math.atan2(level + height - eyeHeight, Math.hypot(dx, dy)) });
  expect(shoot(.4)?.targets).toEqual([enemy]);
  expect(shoot(1.1)?.targets).toEqual([]);
});

it('여섯 칸 앞의 낮은 야생견에 사냥꾼의 첫 시선과 기본 사격이 일치한다', () => {
  const start = startAdventure(game('hound-1', 'ranger'), pack);
  const first = play(start, [{ command: 'primary', down: true, at: 0 }]);
  expect(first.publicEvents.at(-1)).toMatchObject({ type: 'attacked', attackerId: 'player', damage: 9 });
  const after = play(first, [{ command: 'primary', down: false, at: 3000 }, { command: 'advance', at: 3300 }]);
  expect(after.game.player.hp).toBe(start.game.player.hp);
  expect(observe(after).visibleEnemies).toEqual([]);
});
