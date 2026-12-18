import { expect } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../../src/application/adventureSave.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { observeExperimentalClock, setExperimentalPaused, startAdventure, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { createNewRun } from '../../src/engine/step.ts';

export const pack = getNodeContentPack();

export function enter(scenario: string, hero = 'warrior') {
  return startAdventure(createNewRun('duel-1', pack, undefined, scenario, hero), pack);
}

export const view = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation;

/** 거부까지 정상 동작으로 세지 않도록 첫 실패의 명령 번호와 원인을 보존한다. */
export function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.index + ' ' + result.reason);
  return result.state;
}

export const advance = (state: ExperimentalClockState, at: number) => play(state, { command: 'advance', at });

/** 입력을 놓은 시점에 저장한다. 분할·복원한 시간표, 판정, 사건과 공개 관찰을 연속 재생에 대조한다. */
export function checkRestores(start: ExperimentalClockState, times: number[], end: number) {
  const expected = advance(start, end);
  for (const at of times) {
    const mid = advance(start, at);
    const saved = decodeAdventure(encodeAdventure(mid), pack);
    if (!saved?.state.paused) throw new Error('복원 실패 ' + at);
    const actual = advance(setExperimentalPaused(saved.state, false), end);
    expect(actual.enemies).toEqual(expected.enemies);
    expect(actual.publicEvents).toEqual(expected.publicEvents);
    expect(actual.game.rng).toEqual(expected.game.rng);
    expect(view(actual)).toEqual(view(expected));
  }
}
