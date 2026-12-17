import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, turnView, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { pass } from './fixtures/pass.ts';

const pack = getNodeContentPack();
const start = turnView(pass(10), 0, 0);
const press = { at: 0, command: 'primary', down: true } as const;
const strafe = { at: 0, command: 'steer', yaw: Math.PI / 2 } as const;

/**
 * 기본 공격과 이동 입력을 주어진 시계에서 실행한다.
 * @throws 재생이 거부되면 실패 사유를 알린다.
 */
function play(inputs: Parameters<typeof replayClock>[1], state: ExperimentalClockState = start) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('횡이동 중 첫 발은 입력 위치에서 맞고 다음 발은 800ms에 새 시선을 따른다',
  /** 횡이동하며 시선을 바꿔 첫 발과 800ms 뒤 발사 위치·명중 결과를 비교한다. */
  () => {
    const first = play([strafe, press]);
    expect(first.shot).toMatchObject({ at: 0, origin: { x: 10, y: 24 }, yaw: 0 });
    expect(first.lastRangedOutcome).toEqual({ outcome: 'hit', timeMs: 0 });
    const turn = { command: 'look', at: 650, yaw: Math.PI, pitch: .1 } as const;
    const end = { command: 'advance', at: 800 } as const;
    const last = play([turn, end], first);
    expect(last.shot).toMatchObject({ at: 800, yaw: Math.PI, pitch: .1 });
    expect(last.shot?.origin.x).toBeCloseTo(10 + 8 / 3);
    expect(last.lastRangedOutcome).toEqual({ outcome: 'miss', timeMs: 800 });
    for (const interval of [16, 33, 125]) {
      const frames = Array.from({ length: Math.floor(800 / interval) },
        /** 800ms 안에 들어오는 일정 간격의 진행 입력을 만든다. */
        (_, index) =>
          ({ command: 'advance' as const, at: (index + 1) * interval }));
      expect(play([strafe, press, turn, ...frames, end].sort(
        /** 조작과 시계 진행을 같은 시각의 순서를 보존해 합친다. */
        (a, b) => a.at - b.at))).toEqual(last);
    }
  });

it('연타는 주기를 단축하지 못하며 해제·정지·복원 후 반복하지 않는다',
  /** 연타로 주기를 줄이지 못하고 해제·정지·복원이 반복 공격을 끊는지 확인한다. */
  () => {
    const up = { ...press, down: false, at: 100 };
    const end = { command: 'advance', at: 900 } as const;
    expect(play([press, up, { ...press, at: 200 }, { ...up, at: 799 }, end]).shot?.at).toBe(0);
    const rest = { at: 200, command: 'pause' } as const;
    const resume = { at: 200, command: 'resume' } as const;
    const held = play([press, { command: 'advance', at: 200 }]);
    const restored = decodeAdventure(encodeAdventure(held), pack);
    if (!restored) throw new Error('누름 복원 실패');
    for (const state of [restored.state, play([rest], held)]) {
      expect(play([resume, end], state).shot?.at).toBe(0);
    }
    expect(replayClock(createExperimentalClock(start.game, 18), [press], pack).ok).toBe(false);
  });

it('능선 앞에서 같은 수평 조준이 지상에서는 막히고 정점에서 쏘면 착지 전에 맞는다',
  /** 같은 능선을 겨눠 지상 사격과 점프 정점 사격의 높이·피해를 대조한다. */
  () => {
    const floors = start.game.floors.map(/** 시험장의 지면에 사선을 가릴 능선을 놓는다. */ floor => ({ ...floor, map: { ...floor.map,
      ground: floor.map.ground?.map(
        /** 능선 높이를 적용할 각 행을 복제한다. */
        (row, y) => row.map(
          /** 14행만 높이 1.1의 능선으로 만든다. */
          s => y === 14 ? { ...s, level: 1.1 } : s)),
    } }));
    const ground = { ...start, game: { ...start.game, floors } };
    const aim = { command: 'look', yaw: 0, pitch: -.014, at: 0 } as const;
    expect(play([aim, press], ground).lastRangedOutcome?.outcome).toBe('miss');
    const apex = { ...ground, air: { foot: .63, speed: 0, launch: null, at: 10 } };
    const hit = play([aim, press], apex);
    expect(hit.lastRangedOutcome).toEqual({ timeMs: 0, outcome: 'hit' });
    expect(hit.shot?.height).toBeCloseTo(1.49);
  });
