import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import {
  advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, steer,
  type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { fits } from '../src/application/motion.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const content = getNodeContentPack();
const game = createNewRun('travel-1', content, undefined, 'deep_gauntlet', 'warrior');
const center = { x: 5, y: 4 };

/**
 * 연속 이동을 지정한 밀리초 시각까지 진행한다.
 * @throws 이동 시계가 거부하면 사유를 알린다.
 */
function advance(state: ExperimentalClockState, to: number) {
  const result = advanceExperimentalClock(state, to, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('연속 이동은 방향 전환과 정지 시각이 같으면 시계 분할에 무관하다',
  /** 동일한 회전·정지 입력에 진행 간격을 더해도 최종 상태가 같아야 한다. */
  () => {
    const initial = createExperimentalClock(makeOpenArena(game, center, []));
    const commands = [
      { command: 'steer', at: 0, yaw: Math.PI / 2 },
      { command: 'steer', at: 173, yaw: 0 },
      { command: 'steer', at: 321, yaw: null },
      { command: 'advance', at: 460 },
    ];
    const replay = replayClock(initial, clockTrace.parse(commands), content);
    if (!replay.ok) throw new Error(replay.reason);
    const view = observeExperimentalClock(replay.state, content).observation;
    expect(view.position.x).toBeCloseTo(5 + 17 / 30);
    expect(view.position.y).toBeCloseTo(3.5);
    const split = Array.from({ length: 27 },
      /** 17ms 간격의 중간 진행 표본을 넣는다. */
      (_, i) => ({ command: 'advance', at: i * 17 }));
    expect(replayClock(initial, clockTrace.parse([...commands, ...split].sort(
      /** 방향 조작과 중간 진행을 시간순으로 병합한다. */
      (a, b) => a.at - b.at)), content)).toEqual(replay);
  });

it('벽·모서리와 적을 통과하지 않고 벽을 따라 전진한다',
  /** 벽과 적을 뚫지 않고 벽을 따라 미끄러지는 위치 한계를 확인한다. */
  () => {
    const arena = makeOpenArena(game, center, [makeEnemy('near', 4, 4)], { x: 6, y: 4 });
    const state = createExperimentalClock(arena);
    expect(fits(arena, { x: 5.35, y: 3.35 })).toBe(false);
    expect(fits(arena, { x: 5.3, y: 3.3 })).toBe(true);
    expect(advance(steer(state, Math.PI / 2), 500).position?.x).toBeLessThanOrEqual(5.25);
    expect(advance(steer(state, -Math.PI / 2), 500).position?.x).toBeGreaterThanOrEqual(4.5);
    const slide = advance(steer(state, Math.PI / 4), 240);
    expect(slide.position?.y).toBeLessThan(3.5);
    expect(slide.position?.x).toBeLessThanOrEqual(5.25);
  });

it('소수 좌표는 저장하지만 이동 입력은 재개하지 않으며 칸과 다른 좌표는 거부한다',
  /** 복원 후 소수 좌표는 남고 이동은 멈추며 칸과 좌표가 다른 저장은 거부해야 한다. */
  () => {
    const moving = advance(steer(createExperimentalClock(game), -Math.PI / 4), 110);
    const save = encodeAdventure(moving, 0, 0);
    const restored = decodeAdventure(save, content);
    expect(restored?.state.position?.x).toBeCloseTo(20 - Math.SQRT1_2 * 11 / 30);
    expect(restored?.state.steering).toBeUndefined();
    expect(decodeAdventure(encodeAdventure({ ...moving, position: center }, 0, 0), content)).toBeUndefined();
    const old = decodeAdventure(encodeAdventure({ ...createExperimentalClock(game), rules: 2 }, 0, 0), content);
    expect(old?.state.rules).toBe(2);
    expect(clockTrace.safeParse([{ at: 0, command: 'steer', yaw: Infinity }]).success).toBe(false);
  });

it('한 걸음은 열린 모서리로 우회하고 양쪽이 막힌 대각선은 거부한다',
  /** 대각선 한 걸음에서 한쪽만 막힌 모서리와 양쪽이 막힌 모서리를 구분한다. */
  () => {
    const wall = makeOpenArena(game, center, [], { x: 6, y: 4 });
    const input = clockTrace.parse([{ at: 0, command: 'submit', intent: { kind: 'move', dir: 'ne' } }]);
    const moving = replayClock(createExperimentalClock(wall), input, content);
    if (!moving.ok) throw new Error(moving.reason);
    expect(observeExperimentalClock(advance(moving.state, 50), content).observation.position).toEqual({ x: 5, y: 3 });
    expect(advance(moving.state, 100).game.player.pos).toEqual({ x: 6, y: 3 });
    const floors = wall.floors.map(
      /** 대각선 우회로를 닫은 시험 층을 만든다. */
      f => ({ ...f, map: { ...f.map, tiles: f.map.tiles.map(
        /** 모서리 주변 타일을 행별로 복제한다. */
        (row, y) =>
          row.map(/** 좌표 (5, 3)에 두 번째 벽을 놓는다. */ (tile, x) => y === 3 && x === 5 ? 'wall' as const : tile)) } }));
    expect(replayClock(createExperimentalClock({ ...wall, floors }), input, content)).toMatchObject({
      ok: false, reason: 'blocked_by_wall',
    });
  });

it('추격 중 표시된 몸체와 효과 시점 판정은 같은 위치를 사용한다',
  /** 추격 중 보이는 몸체와 공격 시점의 타격 좌표를 대조한다. */
  () => {
    const chasing = createExperimentalClock(makeOpenArena(game, center, [makeEnemy('near', 5, 2)]));
    const frame = advance(chasing, 900);
    expect(observeExperimentalClock(frame, content).observation.visibleEnemies[0]?.pos.y).toBeCloseTo(2 + 1 / 6);
    const legacy = advance({ ...chasing, rules: 7 }, 900);
    expect(observeExperimentalClock(legacy, content).observation.visibleEnemies[0]?.pos.y).toBe(2.5);
    const attack = replayClock(advance(chasing, 700), clockTrace.parse([
      { at: 700, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: 0 } },
      { at: 900, command: 'advance' },
    ]), content);
    if (!attack.ok) throw new Error(attack.reason);
    expect(attack.state.lastMeleeOutcome?.outcome).toBe('miss');
    expect(observeExperimentalClock(advance(frame, 1400), content).observation.visibleEnemies[0]?.pos.y).toBe(3);
  });

it('복도 끝의 플레이어가 대각선 적의 실제 사거리 밖이라면 옆으로 접근한다',
  /** 대각선 사거리 밖의 적이 옆으로 접근한 뒤 공격해야 한다. */
  () => {
    const start = createExperimentalClock(makeOpenArena(game, center, [makeEnemy('pursuer', 4, 4, 50)]));
    const corner = advance(steer(start, Math.PI / 2), 1800);
    expect(corner.position?.x).toBeGreaterThan(9);
    expect(corner.game.player.hp).toBe(start.game.player.hp);
    const caught = advance(steer(corner, null), 12000);
    expect(caught.game.player.hp).toBeLessThan(start.game.player.hp);
  });

it('추격 중 준비 경계를 지나 다음 걸음까지 100ms마다 전진하고 저장 후에도 이어진다',
  /** 100ms 단위 추격 위치를 확인하고 중간 복원 후 연속 진행과 비교한다. */
  () => {
    const start = createExperimentalClock(makeOpenArena(game, center, [makeEnemy('far', 5, 1)]));
    for (let t = 800; t <= 1500; t += 100) {
      const view = observeExperimentalClock(advance(start, t), content).observation;
      expect(view.visibleEnemies[0]?.pos.y).toBeCloseTo(1 + (t - 800) / 600);
    }
    const run = createExperimentalClock(createNewRun('crypt-370', content, undefined, 'deep_gauntlet', 'warrior'));
    const saved = decodeAdventure(encodeAdventure(advance(run, 1900)), content);
    if (!saved) throw new Error('추격 준비 중 저장 복원 실패');
    expect(advance({ ...saved.state, paused: false }, 2100)).toEqual(advance(run, 2100));
  });

it('시선과 이동은 독립적으로 재생하고 정지·이전 규칙에서는 시선 명령을 거부한다',
  /** 시선과 걸음의 독립 재생 및 정지·이전 규칙에서의 시선 입력 거부를 확인한다. */
  () => {
    const initial = createExperimentalClock(game, 15);
    const gaze = { yaw: Math.PI / 2, pitch: .25 };
    const look = { command: 'look', at: 40, ...gaze } as const;
    const inputs = clockTrace.parse([
      { command: 'steer', at: 0, yaw: -Math.PI / 4 }, look, { command: 'advance', at: 150 },
    ]);
    const replay = replayClock(initial, inputs, content);
    if (!replay.ok) throw new Error(replay.reason);
    const view = observeExperimentalClock(replay.state, content).observation;
    expect(view).toMatchObject({ rules: 15, gaze, heading: -Math.PI / 4 });
    expect(view.position.x).toBeCloseTo(20 - Math.SQRT1_2 / 2);
    expect(view.position.y).toBeCloseTo(8 - Math.SQRT1_2 / 2);
    const saved = decodeAdventure(encodeAdventure(replay.state), content);
    if (!saved) throw new Error('시선 복원 실패');
    expect(saved.state.gaze).toEqual(gaze);
    expect(saved.state.steering).toBeUndefined();
    expect(replayClock(saved.state, [{ ...look, at: 150, yaw: 0 }], content).ok).toBe(false);
    expect(replayClock(createExperimentalClock(game, 14), [look], content).ok).toBe(false);
    expect(clockTrace.safeParse([{ ...look, pitch: 1.26 }]).success).toBe(false);
    expect(replayClock(initial, [...inputs.slice(0, 2), { command: 'advance', at: 90 },
      { command: 'advance', at: 150 }], content)).toEqual(replay);
  });
