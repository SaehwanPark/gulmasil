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

function play(inputs: Parameters<typeof replayClock>[1], state: ExperimentalClockState = start) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('횡이동 중 첫 발은 입력 위치에서 맞고 다음 발은 800ms에 새 시선을 따른다', () => {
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
    const frames = Array.from({ length: Math.floor(800 / interval) }, (_, index) =>
      ({ command: 'advance' as const, at: (index + 1) * interval }));
    expect(play([strafe, press, turn, ...frames, end].sort((a, b) => a.at - b.at))).toEqual(last);
  }
});

it('연타는 주기를 단축하지 못하며 해제·정지·복원 후 반복하지 않는다', () => {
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

it('능선 앞에서 같은 수평 조준이 지상에서는 막히고 정점에서 쏘면 착지 전에 맞는다', () => {
  const floors = start.game.floors.map(floor => ({ ...floor, map: { ...floor.map,
    ground: floor.map.ground?.map((row, y) => row.map(s => y === 14 ? { ...s, level: 1.1 } : s)),
  } }));
  const ground = { ...start, game: { ...start.game, floors } };
  const aim = { command: 'look', yaw: 0, pitch: -.014, at: 0 } as const;
  expect(play([aim, press], ground).lastRangedOutcome?.outcome).toBe('miss');
  const apex = { ...ground, air: { foot: .63, speed: 0, launch: null, at: 10 } };
  const hit = play([aim, press], apex);
  expect(hit.lastRangedOutcome).toEqual({ timeMs: 0, outcome: 'hit' });
  expect(hit.shot?.height).toBeCloseTo(1.49);
});
