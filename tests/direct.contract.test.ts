import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { arcs, contacts } from '../src/application/direct.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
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

/**
 * 방향 공격 입력의 형식을 검증하고 같은 시험장에서 재생한다.
 * @throws 잘못된 형식이나 거부된 입력을 실패로 알린다.
 */
function run(inputs: unknown) {
  const result = replayClock(initial, clockTrace.parse(inputs), pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('빈 곳도 준비와 회복을 거치며 이동하면 효과 시점에 빗나간다',
  /** 빈 곳을 치거나 판정 전에 이동해 빗나가도 공격 회복이 필요하다. */
  () => {
    const empty = { ...swing, intent: { ...swing.intent, yaw: Math.PI } };
    for (const sequence of [[empty], [swing, { command: 'steer', at: 0, yaw: Math.PI }]]) {
      const prepared = run([...sequence, { command: 'advance', at: 199 }]);
      expect(prepared.playerReadyAt).toBe(600);
      expect(observeExperimentalClock(prepared, pack).attack?.impactAt).toBe(200);
      const after = run([...sequence, { command: 'advance', at: 200 }]);
      expect(after.publicEvents.some(/** 빗나간 공격에서 피해가 발생했는지 검사한다. */ e => e.type === 'attacked')).toBe(false);
      expect(after.playerReadyAt).toBe(600);
    }
  });

it('가까운 한 몸체만 맞힌다', /** 방향이 겹치는 표적 중 가까운 몸체 하나에만 피해를 줘야 한다. */ () => {
  const hits = run([swing, { command: 'advance', at: 200 }]).publicEvents.filter(
    /** 근접 공격의 명중 사건을 추린다. */
    e => e.type === 'attacked');
  expect(hits).toMatchObject([{ targetId: 'near' }]);
});

it.each(['ranger', 'pyromancer'])('%s 방향 공격은 저장 후 시점과 독립적으로 효과를 적용한다',
  /** 영웅별 방향 공격을 저장하고 시선을 돌려도 처음 겨눈 적이 맞아야 한다. */
  hero => {
    const start = createExperimentalClock(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', hero));
    const intent = hero === 'ranger' ? { kind: 'aim', attack: 'shoot', yaw: 0 }
      : { kind: 'aim', attack: 'skill', skillId: 'firebolt', yaw: 0 };
    const prepared = replayClock(start, clockTrace.parse([{ command: 'submit', at: 0, intent }]), pack);
    if (!prepared.ok) throw new Error(prepared.reason);
    const restored = decodeAdventure(encodeAdventure(prepared.state, Math.PI, 0), pack);
    if (!restored) throw new Error('저장 복원 실패');
    const impact = replayClock(restored.state, [{ command: 'resume', at: 0 }, { command: 'advance', at: 300 }], pack);
    if (!impact.ok) throw new Error(impact.reason);
    expect(impact.state.publicEvents.filter(
      /** 복원한 방향 공격으로 맞은 대상만 확인한다. */
      e => e.type === 'attacked')).toMatchObject([{ targetId: 'f1-goblin_archer-3' }]);
  });

it('대각선의 몸체 거리와 벽이 무기별 도달 범위를 제한한다',
  /** 무기별 사거리 끝의 대각선 표적과 벽에 가린 몸체를 구분한다. */
  () => {
    const tiles = observeExperimentalClock(initial, pack).observation.tiles;
    const diagonal = [makeEnemy('diagonal', 6, 3)];
    expect(contacts(tiles, origin, Math.PI / 4, arcs.dagger, diagonal)).toEqual([]);
    expect(contacts(tiles, origin, Math.PI / 4, arcs.sword, diagonal)).toEqual(diagonal);
    const wall = makeOpenArena(game, origin, [], { x: 5, y: 3 });
    const blocked = observeExperimentalClock(createExperimentalClock(wall), pack).observation.tiles;
    expect(contacts(blocked, origin, 0, { reach: 6, halfAngle: 0 }, [makeEnemy('far', 5, 1)])).toEqual([]);
  });

it('규칙 82의 공개 사격 예고를 정지 저장해도 방향이 유지되고 회피 시각에 따라 명중이 달라진다',
  /** 정지 저장한 사격 예고의 방향과 회피 타이밍에 따른 피해를 비교한다. */
  () => {
    const start = createExperimentalClock(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', 'ranger'), 82);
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

it('석주 옆 궁수의 예고를 복원한 뒤 발사와 도착 사이에도 횡이동으로 피할 수 있다', () => {
  const start = startAdventure(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', 'ranger'), pack);
  const ready = replayClock(start, [{ at: 2400, command: 'advance' }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  const saved = decodeAdventure(encodeAdventure(ready.state), pack);
  if (!saved) throw new Error('저장 복원 실패');
  const warning = observeExperimentalClock(saved.state, pack).observation.visibleEnemies[0]?.warning;
  expect(warning).toMatchObject({ impactAt: 3150, duration: 750, danger: true, ranged: true });
  expect(warning?.yaw).toBeCloseTo(Math.atan2(1, -4));
  for (const [at, hp] of [[3700, 24], [3750, 23]] as const) {
    const run = replayClock(saved.state, [
      { command: 'resume', at: 2400 }, { command: 'steer', at, yaw: Math.PI / 2 },
      { command: 'advance', at: 3800 },
    ], pack);
    if (!run.ok) throw new Error(run.reason);
    expect(run.state.game.player.hp).toBe(hp);
  }
});

it.each(['ranger', 'pyromancer'])('%s 직선 공격이 8칸 앞의 보이는 적까지 닿는다',
  /** 여덟 칸 거리의 보이는 표적까지 직선 공격이 통하는지 본다. */
  hero => {
    const base = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', hero);
    const start = createExperimentalClock(makeOpenArena(base, { x: 1, y: 4 }, [makeEnemy('far', 9, 4)]));
    const intent = hero === 'ranger' ? { kind: 'aim', attack: 'shoot', yaw: Math.PI / 2 }
      : { kind: 'aim', attack: 'skill', skillId: 'firebolt', yaw: Math.PI / 2 };
    const result = replayClock(start, clockTrace.parse([
      { command: 'submit', at: 0, intent }, { command: 'advance', at: 300 },
    ]), pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.publicEvents.filter(
      /** 먼 적에게 닿은 타격을 추린다. */
      e => e.type === 'attacked')).toMatchObject([{ targetId: 'far' }]);
  });

it('벽 직전 노출된 몸체를 먼저 맞히고 벽·시야·바닥 너머로 진행하지 않는다',
  /** 벽 앞 몸체의 일부 노출과 미탐색 경계·상하각에 따른 사선 종료를 확인한다. */
  () => {
    const ranger = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', 'ranger');
    const start = makeOpenArena(ranger, { x: 1, y: 4 }, [makeEnemy('edge', 5, 4)], { x: 5, y: 3 });
    const view = observeExperimentalClock(createExperimentalClock(start), pack).observation;
    const intent = { kind: 'aim', attack: 'shoot', yaw: Math.atan2(3.9, .5) } as const;
    const visibleEnemies = view.visibleEnemies.map(
      /** 몸체 일부가 모서리에 나오도록 연속 좌표를 조정한다. */
      e => ({ ...e, pos: { x: 5, y: 3.8 } }));
    const partial = { ...view, visibleEnemies };
    expect(contacts(view.tiles, view.position, intent.yaw, { reach: 6, halfAngle: 0 }, visibleEnemies)).toEqual([]);
    expect(projectilePath(partial, intent)?.targets).toEqual(visibleEnemies);
    expect(projectilePath(view, intent)?.distance).toBeCloseTo(Math.hypot(3.9, .5));
    const visible = view.visible.map(
      /** 사선이 끊기도록 시야를 행 단위로 좁힌다. */
      row => row.map(
        /** 기존 시야 중 4열부터 가린다. */
        (v, x) => v && x < 4));
    const east = { ...intent, yaw: Math.PI / 2 };
    expect(projectilePath({ ...view, visible }, east)).toMatchObject({ distance: 2.5, targets: [] });
    for (const pitch of [-.8, .8]) {
      expect(projectilePath(view, { ...east, pitch })?.targets).toEqual([]);
    }
    expect(clockTrace.safeParse([{ command: 'submit', at: 0, intent: { ...east, pitch: 1.26 } }]).success).toBe(false);
  });

it('관통 사격은 보이는 첫 네 몸체만 순서대로 맞힌다', /** 관통 화살이 보이는 순서대로 최대 네 몸체에만 피해를 줘야 한다. */ () => {
  const base = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', 'ranger');
  const actors = [8, 7, 6, 4, 2].map(/** 표적의 가로좌표를 명중 순서 비교용 ID로 쓴다. */ x => makeEnemy(String(x), x, 4, 60));
  const start = createExperimentalClock(makeOpenArena({
    ...base, player: { ...base.player, skills: ['piercing_shot'] },
  }, { x: 1, y: 4 }, actors));
  const intent = { kind: 'aim', attack: 'skill', skillId: 'piercing_shot', yaw: Math.PI / 2 } as const;
  const result = replayClock(start, [
    { command: 'submit', at: 0, intent }, { command: 'advance', at: 300 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  expect(result.state.publicEvents.flatMap(
    /** 공격 사건에서 표적 ID를 발생 순서대로 읽는다. */
    e => e.type === 'attacked' ? [e.targetId] : [])).toEqual(['2', '4', '6', '7']);
});

it('arrow-46 입력 이력은 기록한 버전의 사거리와 상하각으로 재생한다',
  /** 버전별 사거리와 고개 각도를 달리해 arrow-46의 명중 결과를 대조한다. */
  () => {
    /**
     * 기록 버전과 상하각으로 300ms의 사격 이력을 연다.
     * @throws 세션을 복원할 수 없으면 실패한다.
     */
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
      return session.state.publicEvents.filter(/** 사격 결과에서 실제 피해 사건만 남긴다. */ e => e.type === 'attacked');
    }
    expect(replay('2.9.0', 0)).toEqual([]);
    expect(replay('2.11.0', -.11)).toEqual(replay('2.83.0', -.11));
    expect(replay('2.83.0', -.11)).toMatchObject([{ targetId: 'f1-goblin_archer-4', damage: 9, targetHpAfter: 0 }]);
    // 규칙 83의 중앙 초소에는 원래 있던 두 번째 고블린 궁수가 선다.
    for (const [version, targetId] of [['2.123.0', 'f1-goblin_archer-4'], [ENGINE_VERSION, 'f1-goblin_archer-2']] as const) {
      expect(replay(version, -.11)).toMatchObject([{ targetId, damage: 8, targetHpAfter: 1, attenuated: true }]);
      expect(replay(version, -.26)).toEqual([]);
    }
  });
