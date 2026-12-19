import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { clockSave, openClockSession, runClockBatch } from '../src/application/clockSession.ts';
import { advanceExperimentalClock, observeExperimentalClock, setExperimentalPaused, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { supportsMode } from '../src/application/scenarioAccess.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practiceStage } from '../src/content/stroll.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { marchRoute } from './marchRoute.ts';
import { travel } from './stroll/travel.ts';
import { resumeInputs, verifyAdventure } from './verifyAdventure.ts';
import { checkClockTransport, openAuditClient } from './verifyTransport.ts';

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

const fixture = z.strictObject({
  record: clockSave, saved: z.string(), result: z.json(), rules: z.number().int().positive(),
  saveIndex: z.number().int().nonnegative(), saveMs: z.number().int().nonnegative(), pressPrimary: z.boolean().optional(),
});

/** 버전 문자열만 따로 검증한다. 공개 관찰 전체와 사건 순서, 종료 후 난수 상태는 JSON 형식으로 비교한다. */
function outcome(state: ExperimentalClockState): unknown {
  const frame = observeExperimentalClock(state, pack);
  const observation = { ...frame.observation, version: undefined };
  return JSON.parse(JSON.stringify({ frame: { ...frame, observation }, events: state.publicEvents, rng: state.game.rng }));
}

/** 다음 결정 직전까지의 경과 시간도 명시적인 advance로 기록한다. */
function cut(record: z.infer<typeof clockSave>, index: number, timeMs: number, paused: boolean) {
  const inputs = [...record.inputs.slice(0, index), { command: 'advance', at: timeMs }];
  return openClockSession({ ...record, inputs, timeMs }, pack, paused);
}

/**
 * 기준 버전의 정책으로만 입력을 만든다. 기록을 검사하는 버전에서는 같은 입력을 다시 고르지 않는다.
 * @throws 기본 재생과 중간 복원에 실패하거나 패배한 경로는 기준선에 포함하지 않는다.
 */
async function survey(scenarioId: string, capture: boolean, client?: Client) {
  const { seed, classId, policy, trial } = journey(scenarioId);
  const result = verifyAdventure(pack, { scenarioId, classId, seed }, trial);
  equal(result.status, 'victory', scenarioId);
  if (client) await checkClockTransport(client, pack, { scenarioId, classId, seed }, trial, result);
  if (!capture) return { ...result, policy, ...(client && { stdio: true }) };
  const { saveIndex, saveMs, pressPrimary, version, rules } = result;
  const record = clockSave.parse({ schema: 1, mode: 'adventure', version, contentVersion: pack.version,
    scenarioId, seed, classId, inputs: trial.inputs, timeMs: result.endMs });
  const before = cut(record, saveIndex, saveMs, false);
  ok(before, scenarioId);
  return { record, saved: encodeAdventure(before.state), saveIndex, saveMs, pressPrimary, rules, result: outcome(trial.state) };
}

/**
 * 입력 전체, 실제 저장 파일, 중간 입력 기록을 각각 원본과 대조한다.
 * @throws 복원 거부·시각 불일치·사건 차이가 있으면 해당 모험에서 중단한다.
 */
function check(scenarioId: string, line: string) {
  const row = fixture.parse(JSON.parse(line));
  const { record, saved, rules, saveMs, saveIndex } = row;
  equal(record.scenarioId, scenarioId);
  equal(record.inputs[saveIndex]?.at, saveMs);
  const full = cut(record, record.inputs.length, record.timeMs, false);
  const first = cut(record, saveIndex, saveMs, true);
  const browser = decodeAdventure(saved, pack);
  ok(full && first?.state.paused && browser?.state.paused, scenarioId);
  equal(browser.state.timeMs, saveMs);
  equal(record.version, full.save.version);
  equal(browser.state.game.version, record.version);
  const inputs = resumeInputs(record.inputs, { saveIndex, saveMs, pressPrimary: row.pressPrimary ?? false });
  const resumed = runClockBatch(first, inputs, record.timeMs, pack);
  const loaded = replayClock(browser.state, [...inputs, { command: 'advance', at: record.timeMs }], pack);
  if (!resumed.ok) throw new Error(scenarioId + ' ' + resumed.reason);
  if (!loaded.ok) throw new Error(scenarioId + ' ' + loaded.reason);
  for (const state of [full.state, resumed.session.state, loaded.state]) {
    equal(state.rules, rules);
    equal(state.timeMs, record.timeMs);
    equal(state.game.status, 'victory');
    deepStrictEqual(outcome(state), row.result, scenarioId);
  }
  return { scenarioId, version: record.version, rules, saveMs, endMs: record.timeMs,
    inputs: record.inputs.length, events: loaded.state.publicEvents.length };
}

/** 정지 시 키를 놓은 상태와 복원 직후, 양쪽에서 다시 400ms가 지난 공개 결과를 비교한다. */
function checkPause(state: ExperimentalClockState, label: string) {
  const before = setExperimentalPaused(state, true);
  const saved = decodeAdventure(encodeAdventure(state), pack);
  ok(saved?.state.paused, label);
  equal(saved.state.timeMs, state.timeMs, label);
  equal(saved.state.rules, state.rules, label);
  deepStrictEqual(outcome(saved.state), outcome(before), label);
  const after = [before, saved.state].map(paused => {
    const resumed = setExperimentalPaused(paused, false);
    const step = advanceExperimentalClock(resumed, state.timeMs + 400, pack);
    if (!step.ok) throw new Error(label + ' ' + step.reason);
    return outcome(step.state);
  });
  deepStrictEqual(after[0], after[1], label);
}

/** 입력 사이의 고정 시점 또는 밀치기 적중을 분기해 검사한다. 원래 완주 경로에는 정지 입력을 넣지 않는다. */
function interruptions(scenarioId: string, line: string, mode: 'intervals' | 'pushes') {
  const { record, rules, result } = fixture.parse(JSON.parse(line));
  equal(record.scenarioId, scenarioId);
  const initial = openClockSession({ ...record, inputs: [], timeMs: 0 }, pack, false);
  ok(initial, scenarioId);
  equal(initial.state.rules, rules);
  let state = initial.state, checks = 0, targets = 0;
  for (const input of record.inputs) {
    const pending = state.pendingAction;
    if (mode === 'intervals' && state.game.status === 'playing') {
      // 100ms 단위 명령의 정중앙을 피한다. 원래 실패했던 audit-0의 352711ms와 615311ms를 포함한다.
      const at = state.timeMs + Math.floor((input.at - state.timeMs) * .53);
      const point = replayClock(state, [{ command: 'advance', at }], pack);
      if (!point.ok) throw new Error(scenarioId + ' ' + point.reason);
      checkPause(point.state, [scenarioId, rules, at].join(' '));
      checks++;
    } else if (mode === 'pushes' && pending?.kind === 'ranged' && pending.impactAt <= input.at) {
      const hit = replayClock(state, [{ command: 'advance', at: pending.impactAt }], pack);
      if (!hit.ok) throw new Error(scenarioId + ' ' + hit.reason);
      const events = hit.state.game.eventLog.slice(state.game.eventLog.length);
      const count = events.filter(e => e.type === 'knocked_back').length;
      if (count && hit.state.game.status === 'playing') {
        checkPause(hit.state, [scenarioId, rules, pending.impactAt].join(' '));
        checks++;
        targets += count;
      }
    }
    const next = replayClock(state, [input], pack);
    if (!next.ok) throw new Error(scenarioId + ' ' + next.reason);
    state = next.state;
  }
  const final = replayClock(state, [{ command: 'advance', at: record.timeMs }], pack);
  if (!final.ok) throw new Error(scenarioId + ' ' + final.reason);
  equal(final.state.game.status, 'victory');
  deepStrictEqual(outcome(final.state), result, scenarioId);
  return { scenarioId, version: record.version, rules, mode, checks,
    ...(mode === 'pushes' && { targets }), endMs: final.state.timeMs };
}

const [action] = z.tuple([z.enum(['capture', 'check', 'pushes', 'intervals', '--stdio']).optional()]).parse(process.argv.slice(2));
const lines = action === 'check' || action === 'pushes' || action === 'intervals'
  ? readFileSync(0, 'utf8').trim().split(/\r?\n/) : undefined;
const client = action === '--stdio' ? await openAuditClient() : undefined;
try {
  let index = 0;
  for (const scenario of pack.scenarios.values()) {
    if (!supportsMode(scenario, 'adventure')) continue;
    const line = lines?.[index];
    if (lines) ok(line, scenario.id);
    const report = !line ? await survey(scenario.id, action === 'capture', client)
      : action === 'pushes' || action === 'intervals' ? interruptions(scenario.id, line, action) : check(scenario.id, line);
    console.log(JSON.stringify(report));
    index++;
  }
  if (lines) equal(lines.length, index);
} finally {
  await client?.close();
}
