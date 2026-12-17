import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, observeExperimentalClock, setExperimentalPaused, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { dive } from './fixtures/dive.ts';

const pack = getNodeContentPack();

/**
 * 동쪽으로 급강하를 피한 뒤 착지한 적을 서쪽 근접 공격으로 맞힌다.
 * @throws 회피나 반격 입력이 거부되면 중단한다.
 */
function counter(start: ExperimentalClockState) {
  const dodge = replayClock(start, [
    { at: 850, command: 'submit', intent: { kind: 'move', dir: 'e' } },
    { at: 1400, command: 'advance' },
  ], pack);
  if (!dodge.ok) throw new Error(dodge.reason);
  const view = observeExperimentalClock(dodge.state, pack).observation;
  expect(view.player.hp).toBe(start.game.player.hp);
  expect(view.visibleEnemies[0]).toMatchObject({ lift: 0, pos: { x: 14, y: 21 } });
  expect(view.meleeTargets).toContain(view.visibleEnemies[0]?.id);
  const hit = replayClock(dodge.state, [
    { at: 1450, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: -Math.PI / 2 } },
    { at: 1650, command: 'advance' },
  ], pack);
  if (!hit.ok) throw new Error(hit.reason);
  expect(hit.state.publicEvents.at(-1)).toMatchObject({ type: 'attacked', attackerId: 'player' });
  return hit.state;
}

it('예고 중 복원해도 급강하가 회피를 따라가지 않으며 전사가 기본 공격으로 반격한다',
  /** 공개 예고 도중 저장을 복원한 뒤 회피·반격한 결과를 연속 진행과 비교한다. */
  () => {
    const pending = replayClock(dive(), [{ at: 800, command: 'advance' }], pack);
    if (!pending.ok) throw new Error(pending.reason);
    const view = observeExperimentalClock(pending.state, pack).observation;
    expect(view.visibleTelegraphs[0]).toMatchObject({ targetPos: view.player.pos, earliestImpactAt: 1400 });
    const saved = decodeAdventure(encodeAdventure(pending.state), pack);
    if (!saved) throw new Error('급강하 복원 실패');
    expect(counter(setExperimentalPaused(saved.state, false))).toEqual(counter(pending.state));
  });

it('사냥꾼은 공중 몸체를 올려 겨냥해야 한다', /** 궁수의 수평 사격과 위로 겨눈 사격에서 공중 표적 포함 여부를 비교한다. */ () => {
  const view = observeExperimentalClock(dive('ranger'), pack).observation;
  const shot = { kind: 'aim', attack: 'shoot', yaw: 0 } as const;
  expect(projectilePath(view, shot)?.targets).toEqual([]);
  expect(projectilePath(view, { ...shot, pitch: .4 })?.targets).toEqual(view.visibleEnemies);
});

it('저공 부유는 낮은 단차만 넘고 벽과 낮은 천장에 막힌다', /** 저공 이동의 허용 단차와 벽·천장 충돌 경계를 확인한다. */ () => {
  const a = { x: 0, y: 0 }, b = { x: 1, y: 0 };
  const low = { level: 0, riseX: 0, riseY: 0, ceiling: null };
  const high = { ...low, level: .5 };
  const tiles = [['floor', 'floor']];
  const ground = [[low, high]];
  expect(groundWaypoint(tiles, ground, a, b)).toBeUndefined();
  expect(groundWaypoint(tiles, ground, a, b, .4)).toBeDefined();
  expect(groundWaypoint([['floor', 'wall']], ground, a, b, .4)).toBeUndefined();
  expect(groundWaypoint(tiles, [[low, { ...high, ceiling: 2 }]], a, b, .4)).toBeUndefined();
});

it('술사는 회피 후 예고된 착지점에 광역기를 터뜨린다', /** 술사가 착지 지점을 조준해 회피 직후 광역기로 적을 맞혀야 한다. */ () => {
  const result = replayClock(dive('pyromancer'), [
    { at: 850, command: 'submit', intent: { kind: 'move', dir: 'e' } },
    { at: 1400, command: 'submit', intent: { kind: 'cast', skillId: 'flame_nova', target: { x: 14, y: 21 } } },
    { at: 2100, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  expect(result.state.publicEvents.some(
    /** 공개 사건에서 플레이어에게 귀속된 타격을 찾는다. */
    e => e.type === 'attacked' && e.attackerId === 'player')).toBe(true);
});

/** 같은 공개 시각의 입력에만 의존한다. */
function execute(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const observe = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation;
const field = (id: string, hero = 'warrior') => startAdventure(createNewRun('wing-1', pack, undefined, id, hero), pack);
const cycles = [
  ['practice_03', 'wasp', 2830], ['practice_05', 'stone', 2760],
  ['practice_06', 'winged', 2310], ['practice_09', 'raven', 1950],
] as const;

it.each(cycles)('%s의 %s는 방향 고정 후 회피하면 다섯 직업의 초기 공격이 닿는다', (id, form, impact) => {
  const landing = form === 'raven' || form === 'winged';
  for (const hero of ['warrior', 'rogue', 'paladin', 'ranger', 'pyromancer']) {
    const start = field(id, hero);
    const tick = impact - 500;
    const pending = execute(start, { at: tick, command: 'advance' });
    const before = observe(pending);
    const warning = before.visibleEnemies.find(e => e.form === form)?.warning;
    expect(landing ? before.visibleTelegraphs[0]?.earliestImpactAt : warning?.impactAt).toBe(impact);
    const saved = decodeAdventure(encodeAdventure(pending), pack);
    if (!saved) throw new Error(form + ' 예고 복원 실패');
    const at = impact + (form === 'winged' ? 730 : 120);
    const dodge = [
      { command: 'steer', at: tick, yaw: Math.PI / 2 },
      { command: 'steer', at: tick + (landing ? 410 : 270), yaw: null },
      { command: 'advance', at },
    ] as const;
    const ready = execute(setExperimentalPaused(saved.state, false), ...dodge);
    const uninterrupted = execute(start, ...dodge);
    // 광산의 -0 높이는 저장 JSON에서 0이다. 공개 전송 형식과 사건·일정을 대조한다.
    expect(JSON.parse(JSON.stringify(observe(ready)))).toEqual(JSON.parse(JSON.stringify(observe(uninterrupted))));
    expect(ready.publicEvents).toEqual(uninterrupted.publicEvents);
    expect(ready.enemies).toEqual(uninterrupted.enemies);
    const view = observe(ready);
    const enemy = view.visibleEnemies.find(e => e.form === form);
    if (!enemy) throw new Error('착지 후 몸체 누락');
    expect(view.player.hp).toBe(before.player.hp);
    expect(enemy.recovering).toBe(true);
    expect(enemy.lift).toBe(form === 'wasp' ? .22 : 0);
    const yaw = Math.atan2(enemy.pos.x - view.position.x, view.position.y - enemy.pos.y);
    const close = hero === 'rogue' ? execute(ready,
      { at, command: 'steer', yaw }, { at: at + 190, command: 'steer', yaw: null }) : ready;
    const hit = execute(close, { at: at + 200, command: 'look', yaw, pitch: -.14 },
      { at: at + 200, command: 'primary', down: true }, { at: at + 200, command: 'primary', down: false },
      { at: at + 750, command: 'advance' });
    expect(hit.publicEvents.some(e => e.type === 'attacked' && e.targetId === enemy.id && e.damage > 0)).toBe(true);
  }
});

it('광산 단차에서는 잠깐 뜨고 일곱 문에서 착지 후 연타한 뒤 다시 뜬다', () => {
  const mine = field('practice_05');
  const heights = [0, 930, 2100].map(at => observe(execute(mine, { command: 'advance', at }))
    .visibleEnemies.find(e => e.form === 'stone')?.lift);
  expect(heights).toEqual([0, .62, 0]);
  const doors = field('practice_06');
  const second = execute(doors, { command: 'advance', at: 2400 });
  expect(observe(second).visibleEnemies.find(e => e.form === 'winged')).toMatchObject({
    lift: 0, warning: { second: true, impactAt: 2990 },
  });
  const again = execute(second, { command: 'advance', at: 5000 });
  expect(observe(again).visibleEnemies.find(e => e.form === 'winged')?.lift).toBeGreaterThan(1);
});

it('까마귀는 강하 도중 맞아 죽으면 경고와 예약된 타격도 함께 사라진다', () => {
  let state = field('practice_09', 'ranger');
  for (const at of [600, 1600]) {
    state = execute(state, { command: 'advance', at });
    const view = observe(state);
    const bird = view.visibleEnemies.find(e => e.form === 'raven');
    if (!bird?.lift) throw new Error('공중 몸체 누락');
    const dx = bird.pos.x - view.position.x, dy = bird.pos.y - view.position.y;
    const pitch = Math.atan2(bird.lift + .475 - .86, Math.hypot(dx, dy));
    state = execute(state, { command: 'look', at, yaw: Math.atan2(dx, -dy), pitch },
      { command: 'primary', at, down: true }, { command: 'primary', at, down: false });
  }
  const view = observe(execute(state, { command: 'advance', at: 2000 }));
  expect(view.visibleEnemies.some(e => e.form === 'raven')).toBe(false);
  expect(view.visibleTelegraphs).toEqual([]);
  expect(view.player.hp).toBe(view.player.maxHp);
});

it('강하 경로가 닫히면 공개 표식만 유지하고 출발지에서 헛친다. 점유 중에는 옆에 내린다', () => {
  const state = execute(field('practice_09'), { command: 'advance', at: 900 });
  const floor = getCurrentFloorState(state.game);
  const bird = floor.enemies.find(e => e.form === 'raven');
  if (!bird || !floor.map.ground) throw new Error('요새 지형 누락');
  const row = bird.pos.y + 2;
  // 예고 도중에 한 줄 전체를 막아 대각선 우회 착지도 차단하는 진단 장면.
  const maps = [
    { ...floor.map, tiles: floor.map.tiles.map((cells, y) => y === row ? cells.map(() => 'wall' as const) : cells) },
    { ...floor.map, ground: floor.map.ground.map((cells, y) => y === row ? cells.map(s => ({ ...s, ceiling: s.level + .8 })) : cells) },
  ];
  for (const map of maps) {
    const visible = computeFov(map, state.game.player.pos, state.game.player.fovRadius);
    const game = { ...state.game, visible, floors: [{ ...floor, map }] };
    const blocked = { ...state, game };
    if (map.tiles !== floor.map.tiles) expect(observe(blocked).visibleTelegraphs[0]?.actorId).toBe('unknown');
    const after = execute(blocked, { command: 'advance', at: 2000 });
    expect(after.game.player.hp).toBe(state.game.player.hp);
    expect(getCurrentFloorState(after.game).enemies.find(e => e.id === bird.id)?.pos).toEqual(bird.pos);
    expect(after.enemies.find(e => e.id === bird.id)?.recoveryYaw).toBeDefined();
  }
  const landed = observe(execute(state, { command: 'advance', at: 2000 }));
  const pos = landed.visibleEnemies.find(e => e.id === bird.id)?.pos;
  expect(pos).toBeDefined();
  expect(pos).not.toEqual(landed.position);
  expect(landed.player.hp).toBeLessThan(state.game.player.hp);
});
