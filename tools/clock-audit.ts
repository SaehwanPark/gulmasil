import { clockRules, currentClockRules } from '../src/application/clockRules.ts';
import { onlyStrollHeroes } from '../src/content/heroes.ts';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { pace, simulateAdventure } from './clockPolicy.ts';

const content = getNodeContentPack();
const { values } = parseArgs({ options: {
  seed: { type: 'string' }, hero: { type: 'string' }, scenario: { type: 'string' }, policy: { type: 'string' },
  delay: { type: 'string' }, rules: { type: 'string' }, trace: { type: 'boolean' }, overlap: { type: 'boolean' },
  pace: { type: 'string' },
} });
const policies = ['aggressive', 'defensive', 'resource_conserving', 'exploration_focused'] as const;
const delays = [0, 200, 450, 800];
const rules = clockRules.parse(Number(values.rules ?? currentClockRules));
const movement = pace.optional().parse(values.pace);
// 감사 정책이 지원하는 기존 이동은 규칙 1·2와 공간 입력을 쓰는 규칙 6 이후다.
if (rules === 3 || rules === 4 || rules === 5) throw new Error('감사 정책에서 지원하지 않는 이동 규칙입니다.');
if (values.scenario && content.scenarios.get(values.scenario)?.adventureCourse && rules < 21 && !content.version.includes('-probe.')) {
  throw new Error('정식 지옥 마실은 규칙 21부터 지원합니다.');
}
const seeds = values.seed ? [values.seed] : ['audit-0', 'audit-1', 'audit-2'];
const roster = onlyStrollHeroes(content, values.scenario) ? content.courtHeroes : content.classes;
if (!roster?.size) throw new Error('시나리오의 캐릭터가 없습니다.');
const heroes = values.hero ? [values.hero] : Array.from(roster.keys());
const scenarios = values.scenario ? [values.scenario] : Array.from(content.scenarios.values()).filter(
  /** 시나리오를 생략한 기본 감사에서는 전용 코스를 제외한 모험만 고른다. */
  s => s.adventure && !s.adventureCourse).map(
  /** 감사 조합의 시나리오 ID를 콘텐츠 순서대로 모은다. */
  s => s.id);
for (const seed of seeds) for (const scenario of scenarios) for (const hero of heroes) {
  for (const policy of values.policy ? [z.enum(policies).parse(values.policy)] : policies) {
    for (const delay of values.delay ? [z.coerce.number().int().min(0).max(800).parse(values.delay)] : delays) {
      const trial = { seed, scenario, hero, policy, delay, rules, overlap: Boolean(values.overlap), ...(movement && { pace: movement }) } as const;
      const result = simulateAdventure(trial, content, content.scenarios.get(scenario)?.reforgeEnabled ? 6000 : scenario === 'deep_campaign' ? 3200 : 650);
      console.log(JSON.stringify({ version: ENGINE_VERSION, content: content.version, ...result.metrics,
        ...(values.trace ? { inputs: result.inputs } : {}) }));
    }
  }
}
