import { deepStrictEqual, ok } from 'node:assert/strict';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { openClockSession, runClockBatch } from '../src/application/clockSession.ts';
import { observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import type { ContentPack } from '../src/content/schema.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';

/** 공개 관찰과 사건을 전송 형식으로 대조한다. 내부 난수는 종료 후에만 비교한다. */
function compare(pack: ContentPack, expected: ExperimentalClockState, actual: ExperimentalClockState) {
  /** JSON 저장으로 사라지는 undefined 속성과 객체 키 순서는 비교에서 제외한다. */
  function snapshot(state: ExperimentalClockState): unknown {
    return JSON.parse(JSON.stringify([observeExperimentalClock(state, pack), state.publicEvents]));
  }
  deepStrictEqual(snapshot(actual), snapshot(expected));
  deepStrictEqual(actual.game.rng, expected.game.rng);
}

type Inputs = Parameters<typeof runClockBatch>[1];
type Checkpoint = { saveIndex: number; saveMs: number; pressPrimary?: boolean };

/** 정지는 누르고 있던 키를 해제한다. 연속 공격을 비교할 때는 재개 직후 같은 시각에 키를 다시 누른다. */
export function resumeInputs(inputs: Inputs, { saveIndex, saveMs: at, pressPrimary }: Checkpoint): Inputs {
  const resume: Inputs = [{ command: 'resume', at }];
  if (pressPrimary) resume.push({ command: 'primary', down: true, at });
  return [...resume, ...inputs.slice(saveIndex)];
}

/**
 * 첫 1/3 이후의 다음 조작 직전에 저장한다. 원래 입력과 두 저장의 남은 입력이 같은 결과를 내는지 검사한다.
 * @throws 입력 재생이나 복원에 실패하거나 공개 관찰·사건 또는 난수 상태가 달라진 경우.
 */
export function verifyAdventure(
  pack: ContentPack,
  { scenarioId, classId, seed }: { scenarioId: string; classId: string; seed: string },
  { state, inputs }: { state: ExperimentalClockState; inputs: Inputs },
) {
  const start = openClockSession({
    schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: pack.version,
    scenarioId, seed, classId, inputs: [], timeMs: 0,
  }, pack, false);
  ok(start, scenarioId);
  const full = runClockBatch(start, inputs, state.timeMs, pack);
  if (!full.ok) throw new Error(scenarioId + ' ' + full.reason);
  compare(pack, state, full.session.state);
  const cut = inputs.findIndex(/** 전투·이동 결정 사이에 키를 길게 누른 구간을 피한다. */
    (input, index) => index > inputs.length / 3 && (input.command === 'submit' || input.command === 'look'));
  const next = inputs[cut];
  ok(next, scenarioId);
  const before = runClockBatch(start, inputs.slice(0, cut), next.at, pack);
  if (!before.ok) throw new Error(scenarioId + ' ' + before.reason);
  const restored = openClockSession(before.session.save, pack, true);
  const browser = decodeAdventure(encodeAdventure(before.session.state), pack);
  ok(restored?.state.paused && browser?.state.paused, scenarioId);
  const checkpoint = { saveIndex: cut, saveMs: next.at, ...(before.session.state.primaryHeld && { pressPrimary: true }) };
  const resume = resumeInputs(inputs, checkpoint);
  const after = runClockBatch(restored, resume, state.timeMs, pack);
  if (!after.ok) throw new Error(scenarioId + ' ' + after.reason);
  const replay = replayClock(browser.state, [...resume, { at: state.timeMs, command: 'advance' }], pack);
  if (!replay.ok) throw new Error(scenarioId + ' ' + replay.reason);
  compare(pack, state, after.session.state);
  compare(pack, state, replay.state);
  const view = observeExperimentalClock(state, pack).observation;
  return {
    version: ENGINE_VERSION, rules: state.rules, content: pack.version, scenarioId, classId, seed,
    inputs: inputs.length, ...checkpoint, endMs: state.timeMs, status: view.status, level: view.level,
    floor: view.currentFloor, regions: view.visitedNodeIds.length, seals: view.collectedSeals.length,
    attacks: state.publicEvents.filter(/** 양쪽의 공개 공격 사건만 센다. */ event => event.type === 'attacked').length,
  };
}
