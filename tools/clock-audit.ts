import { parseArgs } from 'node:util';
import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';

const content = getNodeContentPack();
const { values } = parseArgs({ options: {
  seed: { type: 'string' }, hero: { type: 'string' }, scenario: { type: 'string' }, policy: { type: 'string' },
  delay: { type: 'string' }, rules: { type: 'string' }, trace: { type: 'boolean' }, overlap: { type: 'boolean' },
} });
const policies = ['aggressive', 'defensive', 'resource_conserving', 'exploration_focused'] as const;
const delays = [0, 200, 450, 800];
const rules = z.union([z.literal(1), z.literal(2), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16), z.literal(17), z.literal(18), z.literal(19), z.literal(20), z.literal(21), z.literal(22)]).parse(Number(values.rules ?? '22'));
if (values.scenario && content.scenarios.get(values.scenario)?.adventureCourse && rules < 21 && !content.version.includes('-probe.')) {
  throw new Error('정식 지옥 마실은 규칙 21부터 지원합니다.');
}
const seeds = values.seed ? [values.seed] : ['audit-0', 'audit-1', 'audit-2'];
const heroes = values.hero ? [values.hero] : Array.from(content.classes.keys());
const scenarios = values.scenario ? [values.scenario] : Array.from(content.scenarios.values()).filter(s => s.adventure && !s.adventureCourse).map(s => s.id);
for (const seed of seeds) for (const scenario of scenarios) for (const hero of heroes) {
  for (const policy of values.policy ? [z.enum(policies).parse(values.policy)] : policies) {
    for (const delay of values.delay ? [z.coerce.number().int().min(0).max(800).parse(values.delay)] : delays) {
      const trial = { seed, scenario, hero, policy, delay, rules, overlap: Boolean(values.overlap) } as const;
      const result = simulateAdventure(trial, content, content.scenarios.get(scenario)?.reforgeEnabled ? 6000 : scenario === 'deep_campaign' ? 3200 : 650);
      console.log(JSON.stringify({ version: ENGINE_VERSION, content: content.version, ...result.metrics,
        ...(values.trace ? { inputs: result.inputs } : {}) }));
    }
  }
}
