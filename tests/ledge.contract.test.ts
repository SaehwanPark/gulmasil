import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import {
  advanceExperimentalClock, createExperimentalClock, setExperimentalPaused, startAdventure, steer, turnView, type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy } from './fixtures/openArena.ts';

const pack = withAdventureProbe(getNodeContentPack());
const start = startAdventure(createNewRun('ledge-1', pack, undefined, 'ledge_probe'), pack);

/**
 * 낙하 시험의 지정한 절대 시각까지 진행한다.
 * @throws 시계 진행이 거부되면 사유를 전달한다.
 */
function advance(state: ExperimentalClockState, time: number) {
  const result = advanceExperimentalClock(state, time, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('방향을 놓아도 가시는 실제 착지에 한 번 발동하고 정지·복원·시간 분할에 무관하다',
  /** 발판 이탈 후 방향을 놓고 복원해도 착지 피해는 한 번만 발생해야 한다. */
  () => {
    const edge = steer(advance(steer(start, 0), 460), null);
    const falling = advance(edge, 647);
    expect(falling.air?.foot).toBeGreaterThan(0);
    expect(falling.game.player.hp).toBe(start.game.player.hp);
    const restored = decodeAdventure(encodeAdventure(falling), pack);
    if (!restored) throw new Error('낙하 복원 실패');
    expect(advance(restored.state, 900).timeMs).toBe(647);
    const landed = advance(edge, 900);
    expect(landed.air).toBeUndefined();
    expect(landed.game.player.hp).toBe(start.game.player.hp - 4);
    expect(advance(setExperimentalPaused(restored.state, false), 900)).toEqual(landed);
  });

it('후진은 절벽 앞에서 멈추고 전진을 계속하면 가시를 지나 안전하게 착지한다',
  /** 절벽에서의 후진 제한과 전진 관성으로 가시를 넘는 경로를 대조한다. */
  () => {
    const back = advance(steer(turnView(start, Math.PI, 0), 0), 900);
    expect(back.game.player.pos.y).toBe(7);
    const safe = advance(steer(start, 0), 900);
    expect(safe.game.player.pos.y).toBe(5);
    expect(safe.air).toBeUndefined();
    expect(safe.game.player.hp).toBe(start.game.player.hp);
  });

it('북쪽 인장을 회수한 뒤 동쪽 계단으로 걸어서 돌아와 탈출한다',
  /** 북쪽 인장을 들고 동쪽 계단으로 귀환하는 입력으로 승리를 검증한다. */
  () => {
    const run = replayClock(start, [
      { command: 'steer', at: 0, yaw: 0 },
      { command: 'steer', at: 1800, yaw: null },
      { command: 'submit', at: 1800, intent: { kind: 'pickup' } },
      { command: 'steer', at: 2400, yaw: Math.PI / 2 },
      { command: 'steer', at: 3300, yaw: Math.PI },
      { command: 'steer', at: 5100, yaw: -Math.PI / 2 },
      { command: 'steer', at: 6000, yaw: null },
      { command: 'submit', at: 6000, intent: { kind: 'use_exit' } },
      { command: 'advance', at: 6100 },
    ], pack);
    if (!run.ok) throw new Error(run.reason);
    expect(run.state.game.status).toBe('victory');
  });

it('840ms의 착지와 동시에 준비된 적 공격이 들어와도 저장 전후 사건 순서와 체력이 같다',
  /** 착지와 공격이 겹치는 840ms의 판정 순서를 중간 복원과 대조한다. */
  () => {
    const guard = { ...makeEnemy('guard', 6, 6), attack: 12 };
    const arena = createExperimentalClock({ ...start.game,
      floors: start.game.floors.map(/** 착지 지점을 공격할 경비 하나만 배치한다. */ floor => ({ ...floor, enemies: [guard] })) });
    const ready = { ...arena, enemies: [{ id: guard.id, phase: 'impact' as const, at: 840,
      windup: { yaw: -Math.PI / 2, ranged: false } }] };
    const edge = steer(advance(steer(ready, 0), 460), null);
    const before = advance(edge, 839);
    const restored = decodeAdventure(encodeAdventure(before), pack);
    if (!restored) throw new Error('동시 착지 복원 실패');
    expect(before.air?.foot).toBeGreaterThan(0);
    const after = advance(edge, 840);
    expect(after.air).toBeUndefined();
    expect(after.game.player.hp).toBeLessThan(start.game.player.hp - 4);
    expect(advance(setExperimentalPaused(restored.state, false), 840)).toEqual(after);
  });

it('낙하 중 지면 조작을 거절하고 이전 팩 또는 과거 시각의 낙하 저장은 열지 않는다',
  /** 공중에서의 지상 행동 거부와 잘못된 낙하 저장의 복원 실패를 확인한다. */
  () => {
    const air = advance(steer(start, 0), 507);
    for (const kind of ['pickup', 'use_exit'] as const) {
      expect(replayClock(air, [{ command: 'submit', at: 507, intent: { kind } }], pack))
        .toMatchObject({ ok: false, reason: 'unavailable' });
    }
    const raw = encodeAdventure(air);
    expect(decodeAdventure(raw.replace(pack.version, '1.1.6.3.6.1-probe.1'), pack)).toBeUndefined();
    expect(decodeAdventure(raw.replace('"at":510', '"at":507'), pack)).toBeUndefined();
  });

/** 진입 변의 높이만 바꾸는 지형 진단이다. 시작점의 발 높이는 1이다. */
function ramp(level: number, riseY: number, ceiling = 4) {
  return createExperimentalClock({ ...start.game, floors: start.game.floors.map(
    /** 진입면을 바꿀 시험 지형을 각 층에 적용한다. */
    floor => ({
      ...floor, map: { ...floor.map, ground: floor.map.ground?.map(/** 낙하 경로의 지면을 행 단위로 복제한다. */ (row, y) =>
        row.map(
          /** 좌표 (5, 7)에만 높이·경사·천장을 지정한다. */
          (s, x) => x === 5 && y === 7 ? { ...s, level, riseY, ceiling } : s)) },
    })) });
}

it('경사의 중심 높이가 아닌 진입 변의 단차를 검사한다', /** 경사의 진입 변 높이에 따라 올라설 수 있는지 구분한다. */ () => {
  const climb = advance(steer(ramp(1.5, -1), 0), 300);
  expect(climb.game.player.pos.y).toBe(7);
  expect(climb.air).toBeUndefined();
  expect(advance(steer(ramp(1, 1), 0), 300).game.player.pos.y).toBe(8);
});

it('낮은 천장과 점유된 착지점에 진입하지 않고 방향을 바꿀 수 있다',
  /** 천장이나 적이 착지를 막아도 다른 방향으로 움직일 수 있어야 한다. */
  () => {
    const low = advance(steer(ramp(1, 0, 2.29), 0), 300);
    expect(low.game.player.pos.y).toBe(8);
    const occupied = createExperimentalClock({ ...start.game, floors: start.game.floors.map(
      /** 예정 착지점에 경비를 배치해 점유 상태로 만든다. */
      floor =>
        ({ ...floor, enemies: [makeEnemy('guard', 5, 6)] })) });
    const edge = advance(steer(occupied, 0), 550);
    expect(edge.game.player.pos.y).toBe(7);
    expect(advance(steer(edge, -Math.PI / 2), 900).game.player.pos.x).toBe(4);
  });

it('기절해도 낙하하며 지면 화염은 닿을 때만 발동한다',
  /** 기절 중에도 낙하는 진행되고 화염 피해는 접지 후에만 발생해야 한다. */
  () => {
    const flame = createExperimentalClock({ ...start.game, floors: start.game.floors.map(
      /** 같은 절벽 구조에서 함정 종류만 바꾼다. */
      floor => ({
        ...floor, map: { ...floor.map, tiles: floor.map.tiles.map(
          /** 각 행에서 교체할 가시를 찾는다. */
          row => row.map(
            /** 가시 함정을 화염 함정으로 바꾼다. */
            tile => tile === 'spike_trap' ? 'fire_trap' as const : tile)) },
      })) });
    const falling = advance(steer(flame, 0), 460);
    const player = { ...falling.game.player, statuses: [{ statusId: 'stunned', remainingTurns: 2 }] };
    const stunned = { ...falling, game: { ...falling.game, player } };
    expect(advance(stunned, 839).game.player.hp).toBe(player.hp);
    expect(advance(stunned, 840).game.player.hp).toBe(player.hp - 5);
    expect(advance(steer(flame, 0), 900).game.player.hp).toBe(player.hp);
  });
