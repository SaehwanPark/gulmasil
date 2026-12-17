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
    const fresh = startAdventure(classic, pack);
    expect(old.game.floors).toEqual(classic.floors);
    expect(fresh.game.rng).toEqual(old.game.rng);
    const { enemies, ...rest } = getCurrentFloorState(old.game);
    const { enemies: current, ...after } = getCurrentFloorState(fresh.game);
    expect(after).toEqual(rest);
    expect(current.map(e => [e.id, e.xpValue])).toEqual(enemies.map(e => [e.id, e.xpValue]));
    expect(observe(fresh).visibleEnemies.map(e => e.form)).toEqual(['hound']);
  }
});

it('방향 확정 후 복원·회피·전사 반격이 연속 진행과 같다', () => {
  const start = startAdventure(game(), pack);
  const pending = play(start, [{ command: 'advance', at: 2200 }]);
  const warning = observe(pending).visibleEnemies[0]?.warning;
  expect(warning).toMatchObject({ danger: true, impactAt: 2800, yaw: -Math.PI / 2 });
  expect(play(pending, [{ command: 'advance', at: 2800 }]).game.player.hp).toBeLessThan(start.game.player.hp);
  const restored = decodeAdventure(encodeAdventure(pending), pack);
  if (!restored) throw new Error('도약 예고 복원 실패');
  const dodge = [
    { command: 'steer', at: 2250, yaw: 0 }, { command: 'steer', at: 2550, yaw: null },
  ] as const;
  const avoided = play(pending, dodge);
  expect(observe(avoided).visibleEnemies[0]?.warning).toEqual({ ...warning, danger: false });
  const landing = play(avoided, [{ command: 'advance', at: 3000 }]);
  expect(observe(landing).visibleEnemies[0]).toMatchObject({ pos: { x: 5, y: 24 }, recovering: true });
  const counter = [
    { command: 'look', at: 3100, yaw: 3 * Math.PI / 4, pitch: -.47 },
    { command: 'primary', down: true, at: 3100 }, { command: 'primary', down: false, at: 3100 },
    { command: 'advance', at: 3750 },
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
