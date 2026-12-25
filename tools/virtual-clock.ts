import { heroFor } from '../src/content/heroes.ts';
import { clockRules, currentClockRules } from '../src/application/clockRules.ts';
import { compatibleAdventurePack, supportsMode } from '../src/application/scenarioAccess.ts';
import { readFileSync } from 'node:fs';
import { clockTrace, replayClock, replayLimit } from '../src/application/clockReplay.ts';
import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import {
  advanceExperimentalClock,
  startAdventure,
  claimExperimentalReward,
  observeExperimentalClock,
  submitClockIntent,
  submitExperimentalMove,
} from '../src/application/experimentalClock.ts';

const schema = z.object({
  scenario: z.string().min(1).optional(),
  rules: z.coerce.number().pipe(clockRules).optional(),
  class: z.string().min(1).default('warrior'),
  trace: z.string().optional(),
  seed: z.string().trim().min(1).max(256).default('clock-demo'),
  advance: z.coerce.number().int().min(0).max(replayLimit.timeMs).default(1200),
  move: z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']).optional(),
  target: z.string().min(1).optional(),
  claim: z.coerce.number().int().min(0).optional(),
  before: z.coerce.number().int().min(0).max(60_000).default(0),
}).refine(
  /** 이동과 공격을 동시에 예약하거나 입력 시각이 종료 시각(ms)을 넘는 요청을 거른다. */
  (options) => !(options.move && options.target) && options.before <= options.advance, {
  message: '이동과 공격은 동시에 예약할 수 없으며 시작 시각은 종료 시각 이하여야 합니다',
});
const args = process.argv.slice(2);
const raw: Record<string, string> = {};
for (let index = 0; index < args.length; index += 2) {
  const key = args[index];
  const value = args[index + 1];
  if (!key || !value || !['--scenario', '--rules', '--class', '--trace', '--seed', '--advance', '--move', '--target', '--before', '--claim'].includes(key)) {
    throw new Error('사용법: pnpm run experiment:clock -- [--seed SEED] [--scenario ID] [--rules N] [--class ID] [--trace JSON] [--advance MS] [--before MS] [--move DIR | --target ID] [--claim INDEX]');
  }
  raw[key.slice(2)] = value;
}
const options = schema.parse(raw);
const content = getNodeContentPack();
if (!heroFor(content, options.scenario, options.class) || (options.scenario && !content.scenarios.has(options.scenario))) {
  throw new Error('시나리오 또는 직업을 찾을 수 없습니다');
}
if (options.scenario && !supportsMode(content.scenarios.get(options.scenario), 'adventure')) {
  throw new Error('클래식 전용 시나리오입니다');
}
// 시나리오를 생략한 단층 실험은 기존 고정 입력을 유지한다. 명시한 원정은 새 규칙으로 시작한다.
const scenario = options.scenario ?? 'crypt_relic';
const rules = options.rules ?? (options.scenario ? currentClockRules : 81);
if (!compatibleAdventurePack(content.version, content.version, scenario, rules)) {
  throw new Error('해당 모험을 지원하지 않는 규칙입니다');
}
let state = startAdventure(createNewRun(options.seed, content, options.scenario ? undefined : 1,
  scenario, options.class), content, rules);
if (options.trace !== undefined) {
  if (options.move || options.target || options.claim !== undefined || raw.before !== undefined) {
    throw new Error('--trace와 개별 명령을 함께 사용할 수 없습니다');
  }
  const trace = options.trace === '-' ? readFileSync(0, 'utf8') : options.trace;
  const replay = replayClock(state, clockTrace.parse(JSON.parse(trace)), content);
  if (!replay.ok) throw new Error(`입력 ${replay.index} 거부 — ${replay.reason}`);
  state = replay.state;
}
const before = advanceExperimentalClock(state, options.trace === undefined ? options.before : state.timeMs, content);
if (!before.ok) throw new Error(`시간 진행 거부: ${before.reason}`);
state = before.state;
if (options.move) {
  const move = submitExperimentalMove(state, options.move, content);
  if (!move.ok) throw new Error(`이동 거부: ${move.reason}`);
  state = move.state;
}
if (options.target) {
  const attack = submitClockIntent(state, { kind: 'melee', targetId: options.target }, content);
  if (!attack.ok) throw new Error(`공격 거부: ${attack.reason}`);
  state = attack.state;
}
const advanced = advanceExperimentalClock(state, options.advance, content);
if (!advanced.ok) throw new Error(`시간 진행 거부: ${advanced.reason}`);
state = advanced.state;
if (options.claim !== undefined) {
  const claimed = claimExperimentalReward(state, options.claim, content);
  if (!claimed.ok) throw new Error(`보상 선택 거부: ${claimed.reason}`);
  state = claimed.state;
}
process.stdout.write(`${JSON.stringify(observeExperimentalClock(state, content), null, 2)}\n`);
