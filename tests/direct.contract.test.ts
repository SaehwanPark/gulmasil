import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { arcs, contacts } from '../src/application/direct.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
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

it('벽 직전 노출된 몸체를 먼저 맞히고 벽·시야·바닥 너머로 진행하지 않는다', () => {
  const ranger = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', 'ranger');
  const start = makeOpenArena(ranger, { x: 1, y: 4 }, [makeEnemy('edge', 5, 4)], { x: 5, y: 3 });
  const view = observeExperimentalClock(createExperimentalClock(start), pack).observation;
  const intent = { kind: 'aim', attack: 'shoot', yaw: Math.atan2(3.9, .5) } as const;
  const visibleEnemies = view.visibleEnemies.map(e => ({ ...e, pos: { x: 5, y: 3.8 } }));
  const partial = { ...view, visibleEnemies };
  expect(contacts(view.tiles, view.position, intent.yaw, { reach: 6, halfAngle: 0 }, visibleEnemies)).toEqual([]);
  expect(projectilePath(partial, intent)?.targets).toEqual(visibleEnemies);
  expect(projectilePath(view, intent)?.distance).toBeCloseTo(Math.hypot(3.9, .5));
  const visible = view.visible.map(row => row.map((v, x) => v && x < 4));
  const east = { ...intent, yaw: Math.PI / 2 };
  expect(projectilePath({ ...view, visible }, east)).toMatchObject({ distance: 2.5, targets: [] });
  for (const pitch of [-.8, .8]) {
    expect(projectilePath(view, { ...east, pitch })?.targets).toEqual([]);
  }
  expect(clockTrace.safeParse([{ command: 'submit', at: 0, intent: { ...east, pitch: 1.26 } }]).success).toBe(false);
});

it('관통 사격은 보이는 첫 네 몸체만 순서대로 맞힌다', () => {
  const base = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', 'ranger');
  const actors = [8, 7, 6, 4, 2].map(x => makeEnemy(String(x), x, 4, 60));
  const start = createExperimentalClock(makeOpenArena({
    ...base, player: { ...base.player, skills: ['piercing_shot'] },
  }, { x: 1, y: 4 }, actors));
  const intent = { kind: 'aim', attack: 'skill', skillId: 'piercing_shot', yaw: Math.PI / 2 } as const;
  const result = replayClock(start, [
    { command: 'submit', at: 0, intent }, { command: 'advance', at: 300 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  expect(result.state.publicEvents.flatMap(e => e.type === 'attacked' ? [e.targetId] : [])).toEqual(['2', '4', '6', '7']);
});

it('arrow-46 입력 이력은 기록한 버전의 사거리와 상하각으로 재생한다', () => {
  function replay(version: string, pitch: number) {
    const session = openClockSession({
      schema: 1, mode: 'adventure', version, contentVersion: pack.version,
      seed: 'arrow-46', scenarioId: 'deep_gauntlet', classId: 'ranger', timeMs: 300,
      inputs: [
        { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'shoot', yaw: 0, pitch } },
        { command: 'advance', at: 300 },
      ],
    }, pack, false);
    if (!session) throw new Error('입력 이력 복원 실패');
    return session.state.publicEvents.filter(e => e.type === 'attacked');
  }
  expect(replay('2.9.0', 0)).toEqual([]);
  expect(replay('2.11.0', -.11)).toEqual(replay(ENGINE_VERSION, -.11));
  expect(replay(ENGINE_VERSION, -.11)).toMatchObject([{ targetId: 'f1-goblin_archer-4' }]);
  expect(replay(ENGINE_VERSION, -.26)).toEqual([]);
});
