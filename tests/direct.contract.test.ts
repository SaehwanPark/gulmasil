import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { arcs, contacts } from '../src/application/direct.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const game = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', 'warrior');
const origin = { x: 5, y: 4 };
const enemy = makeEnemy('near', 5, 3, 50);
const arena = makeOpenArena(game, origin, [enemy, makeEnemy('second', 6, 3, 50)]);
const initial = createExperimentalClock(arena);
const swing = { at: 0, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: 0 } };

function run(inputs: unknown) {
  const result = replayClock(initial, clockTrace.parse(inputs), pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('빈 곳도 준비와 회복을 거치며 이동하면 효과 시점에 빗나간다', () => {
  const empty = { ...swing, intent: { ...swing.intent, yaw: Math.PI } };
  for (const sequence of [[empty], [swing, { command: 'steer', at: 0, yaw: Math.PI }]]) {
    const prepared = run([...sequence, { command: 'advance', at: 199 }]);
    expect(prepared.playerReadyAt).toBe(600);
    expect(observeExperimentalClock(prepared, pack).attack?.impactAt).toBe(200);
    const after = run([...sequence, { command: 'advance', at: 200 }]);
    expect(after.publicEvents.some(e => e.type === 'attacked')).toBe(false);
    expect(after.playerReadyAt).toBe(600);
  }
});

it('가까운 한 몸체만 맞힌다', () => {
  const hits = run([swing, { command: 'advance', at: 200 }]).publicEvents.filter(e => e.type === 'attacked');
  expect(hits).toMatchObject([{ targetId: 'near' }]);
});

it.each(['ranger', 'pyromancer'])('%s 방향 공격은 저장 후 시점과 독립적으로 효과를 적용한다', hero => {
  const start = createExperimentalClock(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', hero));
  const intent = hero === 'ranger' ? { kind: 'aim', attack: 'shoot', yaw: 0 }
    : { kind: 'aim', attack: 'skill', skillId: 'firebolt', yaw: 0 };
  const prepared = replayClock(start, clockTrace.parse([{ command: 'submit', at: 0, intent }]), pack);
  if (!prepared.ok) throw new Error(prepared.reason);
  const restored = decodeAdventure(encodeAdventure(prepared.state, Math.PI, 0), pack);
  if (!restored) throw new Error('저장 복원 실패');
  const impact = replayClock(restored.state, [{ command: 'resume', at: 0 }, { command: 'advance', at: 300 }], pack);
  if (!impact.ok) throw new Error(impact.reason);
  expect(impact.state.publicEvents.filter(e => e.type === 'attacked')).toMatchObject([{ targetId: 'f1-goblin_archer-3' }]);
});

it('대각선의 몸체 거리와 벽이 무기별 도달 범위를 제한한다', () => {
  const tiles = observeExperimentalClock(initial, pack).observation.tiles;
  const diagonal = [makeEnemy('diagonal', 6, 3)];
  expect(contacts(tiles, origin, Math.PI / 4, arcs.dagger, diagonal)).toEqual([]);
  expect(contacts(tiles, origin, Math.PI / 4, arcs.sword, diagonal)).toEqual(diagonal);
  const wall = makeOpenArena(game, origin, [], { x: 5, y: 3 });
  const blocked = observeExperimentalClock(createExperimentalClock(wall), pack).observation.tiles;
  expect(contacts(blocked, origin, 0, { reach: 6, halfAngle: 0 }, [makeEnemy('far', 5, 1)])).toEqual([]);
});

it('공개 사격 예고를 정지 저장해도 방향이 유지되고 회피 시각에 따라 명중이 달라진다', () => {
  const start = createExperimentalClock(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', 'ranger'));
  const ready = replayClock(start, [{ at: 1800, command: 'advance' }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  const saved = decodeAdventure(encodeAdventure(ready.state, 0, 0), pack);
  if (!saved) throw new Error('저장 복원 실패');
  const view = observeExperimentalClock(saved.state, pack).observation;
  expect(view.visibleEnemies[0]?.warning).toMatchObject({ impactAt: 2000, danger: true, yaw: Math.PI });
  for (const [delay, hp] of [[0, 24], [100, 23]] as const) {
    const result = replayClock(saved.state, [
      { command: 'resume', at: 1800 }, { command: 'steer', at: 1800 + delay, yaw: Math.PI / 2 },
      { command: 'advance', at: 2000 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.game.player.hp).toBe(hp);
    expect(observeExperimentalClock(result.state, pack).observation.visibleEnemies[0]?.warning).toBeUndefined();
  }
});

it.each(['ranger', 'pyromancer'])('%s 직선 공격이 8칸 앞의 보이는 적까지 닿는다', hero => {
  const base = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', hero);
  const start = createExperimentalClock(makeOpenArena(base, { x: 1, y: 4 }, [makeEnemy('far', 9, 4)]));
  const intent = hero === 'ranger' ? { kind: 'aim', attack: 'shoot', yaw: Math.PI / 2 }
    : { kind: 'aim', attack: 'skill', skillId: 'firebolt', yaw: Math.PI / 2 };
  const result = replayClock(start, clockTrace.parse([
    { command: 'submit', at: 0, intent }, { command: 'advance', at: 300 },
  ]), pack);
  if (!result.ok) throw new Error(result.reason);
  expect(result.state.publicEvents.filter(e => e.type === 'attacked')).toMatchObject([{ targetId: 'far' }]);
});
