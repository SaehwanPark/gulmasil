import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { setExperimentalPaused, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';

const pack = withAdventureProbe(getNodeContentPack());
const start = startAdventure(createNewRun('ledge-1', pack, undefined, 'ledge_probe'), pack);
const press = { command: 'jump', down: true, at: 0 } as const;
const release = { ...press, down: false };

/**
 * 도약과 방향 입력을 지정한 시계에서 재생한다.
 * @throws 입력이 거부되면 사유와 함께 중단한다.
 */
function run(inputs: Parameters<typeof replayClock>[1], state: ExperimentalClockState = start) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([0, 300, 599])('도약 %ims 저장·복원은 높이와 수평 운동량을 유지하고 누름을 해제한다',
  /** 이륙·정점·착지 직전 저장을 재개해 600ms의 위치와 점프 키 해제를 확인한다. */
  at => {
    const state = run([{ command: 'steer', yaw: Math.PI / 2, at: 0 }, press, { command: 'advance', at }]);
    if (at === 300) expect(state.air?.foot).toBeCloseTo(1.63);
    const restored = decodeAdventure(encodeAdventure(state), pack);
    if (!restored) throw new Error('도약 복원 실패');
    const landed = run([{ command: 'advance', at: 600 }], setExperimentalPaused(restored.state, false));
    expect(landed.air).toBeUndefined();
    expect(landed.position?.x).toBeCloseTo(6.4 + .01 * Math.floor(at / 10));
    expect(landed.jumpHeld).toBeFalsy();
  });

it('누르고 있어도 한 번만 뛰며 착지 직전 100ms 안에서 새로 누른 경우만 두 번째 도약한다',
  /** 계속 누르기와 착지 전 100ms 안에 다시 누르기를 구분한다. */
  () => {
    expect(run([press, { command: 'advance', at: 800 }]).air).toBeUndefined();
    for (const at of [499, 500]) {
      const next = run([press, release, { ...press, at }, { command: 'advance', at: 700 }]);
      expect(Boolean(next.air)).toBe(at === 500);
    }
  });

it.each([560, 561])('발판 이탈 100ms 경계 %ims의 점프를 구별한다',
  /** 발판을 벗어난 뒤 추가 도약을 허용하는 마지막 시각을 검사한다. */
  at => {
    const state = run([{ command: 'steer', yaw: 0, at: 0 }, { ...press, at }]);
    expect((state.air?.speed ?? 0) > 0).toBe(at === 560);
  });

it('기존 모험과 정지 중에는 도약 입력을 거절한다', /** 기존 모험 규칙과 정지 상태에서 점프가 거절돼야 한다. */ () => {
  for (const state of [startAdventure(createNewRun('old', pack), pack, 56), setExperimentalPaused(start, true)]) {
    expect(replayClock(state, [press], pack)).toMatchObject({ ok: false, reason: 'unavailable' });
  }
});

it('낮은 천장과 몸체가 닿으면 상승이 멈추고 다시 지면에 닿는다', /** 천장에 닿은 뒤 상승이 멈추고 지면으로 돌아와야 한다. */ () => {
  const game = start.game;
  const floors = game.floors.map(/** 몸체 위에 낮은 천장이 있는 시험 층을 구성한다. */ floor => ({ ...floor, map: { ...floor.map,
    ground: floor.map.ground?.map(
      /** 지면 행마다 같은 천장을 적용한다. */
      row => row.map(
        /** 칸의 천장을 높이 2.5로 설정한다. */
        surface => ({ ...surface, ceiling: 2.5 }))),
  } }));
  const low = { ...start, game: { ...game, floors } };
  const top = run([press, { command: 'advance', at: 60 }], low);
  expect(top.air?.foot).toBeCloseTo(1.2);
  expect(top.air?.speed).toBe(0);
  expect(run([{ command: 'advance', at: 300 }], top).air).toBeUndefined();
});

it('공개 입력 기록을 정점에서 복원하면 손을 뗀 상태로 착지해 다시 도약할 수 있다',
  /** 정점까지의 입력을 복원해 다음 착지 후 새 점프가 가능해야 한다. */
  () => {
    const session = openClockSession({
      schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: pack.version,
      seed: 'ledge-1', scenarioId: 'ledge_probe', classId: 'warrior', inputs: [press, { command: 'advance', at: 300 }], timeMs: 300,
    }, pack, true);
    if (!session) throw new Error('입력 복원 실패');
    const next = run([{ command: 'resume', at: 300 }, { ...press, at: 600 }], session.state);
    expect(next.air?.speed).toBeGreaterThan(0);
  });

const east = { command: 'steer', yaw: Math.PI / 2, at: 0 } as const;

it.each([[200, 6], [600, 7], [800, 8]])('첫 도약 %ims까지 출발 칸과 통과 칸을 걷기와 같이 기억한다',
  /** 시각별 첫 점프의 통과 칸 기록을 지상 이동과 비교한다. */
  (at, last) => {
    const advance = { command: 'advance', at } as const;
    const jump = run([east, press, advance]);
    const walk = run([east, advance]);
    expect(jump.game.player.pos).toEqual({ x: last, y: 8 });
    expect(jump.trail).toEqual(walk.trail);
    expect(decodeAdventure(encodeAdventure(jump), pack)?.state.trail).toEqual(walk.trail);
    expect(run([east, press, { command: 'advance', at: 173 }, advance])).toEqual(jump);
  });

it('연속 도약에서 대각선 옆 칸과 벽 너머를 기록하지 않는다',
  /** 여러 번 뛰어도 옆 칸이나 벽 너머를 지난 것으로 기록하지 않아야 한다. */
  () => {
    for (const [yaw, expected] of [
      [Math.PI / 4, [[5, 8], [6, 7], [7, 6], [8, 5], [9, 4], [10, 3]]],
      [-Math.PI / 2, [[5, 8], [4, 8], [3, 8], [2, 8], [1, 8]]],
    ] as const) {
      const state = run([{ ...east, yaw }, press, { ...release, at: 100 }, { ...press, at: 600 }, { command: 'advance', at: 2100 }]);
      expect(state.trail?.map(/** 이동 기록을 순서 있는 좌표 쌍으로 읽는다. */ p => [p.x, p.y])).toEqual(expected);
    }
  });
