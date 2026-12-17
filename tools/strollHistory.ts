import { deepStrictEqual } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { clockSave, openClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { supportsMode } from '../src/application/scenarioAccess.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practiceStage } from '../src/content/stroll.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import type { GameState } from '../src/engine/types.ts';
import { travel } from './stroll/travel.ts';

const pack = getNodeContentPack();
const seed = 'route-1';
const fixture = z.strictObject({
  record: clockSave, saved: z.string(), split: z.number().int().positive(),
  result: z.json(),
  other: z.array(z.strictObject({
    id: z.string(), mode: z.enum(['classic', 'adventure']), saved: z.string(), digest: z.string(),
  })).nonempty(),
});

/** 모든 층의 지도를 생성 순서대로 모아 버전 간 동일성을 확인한다. */
const maps = (game: GameState) => game.floors.map(/** 전체 층 상태에서 비교 대상인 지도만 남긴다. */ f => f.map);
/** 게임 기록과 분리해 전 층의 지도 JSON만 SHA-256으로 식별한다. */
const digest = (game: GameState) => createHash('sha256').update(JSON.stringify(maps(game))).digest('hex');
/** 저장 전후 비교를 위해 JSON 왕복으로 직렬화 가능한 값만 남긴다. */
const json = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** 재생한 엔진의 표시 버전만 제외한다. 공개 규칙·관찰과 전체 사건 순서는 원본과 같아야 한다. */
function outcome(state: ExperimentalClockState) {
  const frame = observeExperimentalClock(state, pack);
  return json({ frame: { ...frame, observation: { ...frame.observation, version: undefined } }, events: state.publicEvents });
}

/** 이전 커밋의 엔진에서 실행한다. 마지막 계단 전환 뒤의 브라우저 저장과 전체 입력을 함께 내보낸다. */
function capture() {
  const classId = 'goblin_archer';
  const { initial, inputs, state } = travel({ classId, route: 'standard', aim: 'body', seed }, pack);
  deepStrictEqual(state.game.status, 'victory');
  let split = 0;
  for (const [index, input] of inputs.entries()) {
    if (input.command === 'submit' && input.intent.kind === 'descend') split = index + 2;
  }
  const final = replayClock(initial, inputs.slice(0, split), pack);
  if (!final.ok || final.state.game.currentFloor !== 10) throw new Error('마지막 전장 진입 실패');
  const other = [];
  for (const [id, scenario] of pack.scenarios) {
    if (id === 'hell_stroll' || practiceStage(id)) continue;
    const game = createNewRun(seed, pack, undefined, id, 'warrior');
    if (supportsMode(scenario, 'classic')) {
      other.push({ id, mode: 'classic', saved: serializeSave(game), digest: digest(game) });
    }
    if (supportsMode(scenario, 'adventure')) {
      const start = startAdventure(game, pack);
      other.push({ id, mode: 'adventure', saved: encodeAdventure(start), digest: digest(start.game) });
    }
  }
  const record = { schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: pack.version,
    seed, scenarioId: 'hell_stroll', classId, inputs, timeMs: state.timeMs };
  return fixture.parse({ record, split, saved: encodeAdventure(final.state), result: outcome(state), other });
}

/**
 * 구버전 전편의 전체 재생과 10층 저장 복원을 원본 승리 결과와 대조하고 다른 시나리오의 지도도 비교한다.
 * @throws Error - 검증·복원·재생이 실패하거나 결과가 기준과 다른 경우.
 */
function check(raw: unknown) {
  const { record, saved, result, split, other } = fixture.parse(raw);
  const replay = openClockSession(record, pack, false);
  const start = decodeAdventure(saved, pack)?.state;
  if (!replay || !start || start.game.currentFloor !== 10 || start.rules !== replay.state.rules) throw new Error('구버전 복원 실패');
  const end = replayClock(start, [{ command: 'resume', at: start.timeMs }, ...record.inputs.slice(split)], pack);
  if (!end.ok) throw new Error(end.reason);
  for (const state of [replay.state, end.state]) {
    deepStrictEqual(state.game.status, 'victory');
    deepStrictEqual(outcome(state), result);
  }
  for (const entry of other) {
    const base = createNewRun(seed, pack, undefined, entry.id, 'warrior');
    const game = entry.mode === 'classic' ? base : startAdventure(base, pack).game;
    const restored = entry.mode === 'classic' ? deserializeSave(entry.saved) : decodeAdventure(entry.saved, pack);
    if (!restored || 'ok' in restored && !restored.ok) throw new Error('이전 지도 복원 실패 ' + entry.id);
    const old = 'ok' in restored ? restored.state : restored.state.game;
    deepStrictEqual(old.scenarioId, entry.id);
    deepStrictEqual(digest(game), entry.digest);
    deepStrictEqual(json(maps(old)), json(maps(game)));
  }
  return { version: record.version, rules: start.rules, current: ENGINE_VERSION, inputs: record.inputs.length,
    events: end.state.publicEvents.length, elapsed: end.state.timeMs, maps: other.length };
}

const [action] = z.tuple([z.enum(['capture', 'check'])]).parse(process.argv.slice(2));
console.log(JSON.stringify(action === 'capture' ? capture() : check(JSON.parse(readFileSync(0, 'utf8')))));
