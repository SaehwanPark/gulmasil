import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { openClockSession, runClockBatch } from '../src/application/clockSession.ts';
import { observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { supportsMode } from '../src/application/scenarioAccess.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practiceStage } from '../src/content/stroll.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { marchRoute } from './marchRoute.ts';
import { travel } from './stroll/travel.ts';

const pack = getNodeContentPack();

/** 기존 던전은 공개 탐색 정책을 쓴다. 영지와 전장은 경로를 아는 조건으로 분리한다. */
function journey(scenarioId: string) {
  if (scenarioId === 'mist_march') {
    const seed = 'survey-3', classId = 'warrior';
    return { seed, classId, policy: 'silver-fort', trial: marchRoute(seed, classId, 'silver', 'fort') };
  }
  const practice = practiceStage(scenarioId);
  if (practice || scenarioId === 'hell_stroll') {
    const seed = practice ? 'field-1' : 'route-1', classId = 'orc';
    const route = practice?.id ?? 'bonus';
    return { seed, classId, policy: route + '/clear', trial: travel({ seed, classId, route, aim: 'body' }, pack, 'clear') };
  }
  const seed = scenarioId === 'seven_citadels' ? 'storm-1' : 'audit-0', classId = 'warrior';
  return { seed, classId, policy: 'defensive', trial: simulateAdventure({
    scenario: scenarioId, hero: classId, seed, policy: 'defensive', delay: 0, rules: currentClockRules,
  }, pack, 6000) };
}

/** 공개 관찰과 사건을 전송 형식으로 대조한다. 내부 난수는 종료 후에만 비교한다. */
function compare(expected: ExperimentalClockState, actual: ExperimentalClockState) {
  /** JSON 저장으로 사라지는 undefined 속성과 객체 키 순서는 비교에서 제외한다. */
  function snapshot(state: ExperimentalClockState): unknown {
    return JSON.parse(JSON.stringify([observeExperimentalClock(state, pack), state.publicEvents]));
  }
  deepStrictEqual(snapshot(actual), snapshot(expected));
  deepStrictEqual(actual.game.rng, expected.game.rng);
}

/** 입력 약 1/3 지점에서 다음 조작 직전까지 진행한 후 두 저장 방식으로 정지·재개한다. */
function audit(scenarioId: string) {
  const { seed, classId, policy, trial: { inputs, state } } = journey(scenarioId);
  const start = openClockSession({
    schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: pack.version,
    scenarioId, seed, classId, inputs: [], timeMs: 0,
  }, pack, false);
  ok(start, scenarioId);
  const full = runClockBatch(start, inputs, state.timeMs, pack);
  if (!full.ok) throw new Error(scenarioId + ' ' + full.reason);
  compare(state, full.session.state);
  const cut = inputs.findIndex(/** 전투·이동 결정 사이에 키를 길게 누른 구간을 피한다. */
    (input, index) => index > inputs.length / 3 && (input.command === 'submit' || input.command === 'look'));
  const next = inputs[cut];
  ok(next, scenarioId);
  const before = runClockBatch(start, inputs.slice(0, cut), next.at, pack);
  if (!before.ok) throw new Error(scenarioId + ' ' + before.reason);
  const restored = openClockSession(before.session.save, pack, true);
  const browser = decodeAdventure(encodeAdventure(before.session.state), pack);
  ok(restored?.state.paused && browser?.state.paused, scenarioId);
  const resume = [{ at: next.at, command: 'resume' } as const, ...inputs.slice(cut)];
  const after = runClockBatch(restored, resume, state.timeMs, pack);
  if (!after.ok) throw new Error(scenarioId + ' ' + after.reason);
  const replay = replayClock(browser.state, [...resume, { at: state.timeMs, command: 'advance' }], pack);
  if (!replay.ok) throw new Error(scenarioId + ' ' + replay.reason);
  compare(state, after.session.state);
  compare(state, replay.state);
  const view = observeExperimentalClock(state, pack).observation;
  console.log(JSON.stringify({
    version: ENGINE_VERSION, rules: state.rules, content: pack.version, scenarioId, classId, seed, policy,
    inputs: inputs.length, saveMs: next.at, endMs: state.timeMs, status: view.status, level: view.level,
    floor: view.currentFloor, regions: view.visitedNodeIds.length, seals: view.collectedSeals.length,
    attacks: state.publicEvents.filter(/** 양쪽의 공개 공격 사건만 센다. */ event => event.type === 'attacked').length,
  }));
  equal(view.status, 'victory', scenarioId);
}

for (const scenario of pack.scenarios.values()) {
  if (supportsMode(scenario, 'adventure')) audit(scenario.id);
}
