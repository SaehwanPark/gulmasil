import { z } from 'zod';
import { hero, policy, scenario } from './policy.ts';
import type { measure } from './metrics.ts';

export const plan = z.strictObject({
  scenes: z.array(scenario).nonempty().max(4),
  heroes: z.array(hero).nonempty().max(3),
  seeds: z.array(z.string().trim().min(1).max(256)).nonempty().max(12),
  policies: z.array(policy).nonempty().max(5),
}).refine(p => Object.values(p).every(a => new Set(a).size === a.length), '조건 중복');
const series = z.array(z.object({ at: z.number().int().nonnegative(), hash: z.string() }));
const baseline = z.object({
  plan, controller: z.string(), revision: z.string(),
  results: z.array(z.object({
    start: z.object({ layout: z.string(), condition: z.string(), rng: z.string() }),
    summary: z.object({ scenarioId: scenario, classId: hero, policy, seed: z.string(), stop: z.string(),
      hp: z.number(), timeMs: z.number() }),
    actions: series, observations: series, outcomes: series,
  })),
});
type Result = ReturnType<typeof measure>;
type Series = z.infer<typeof series>;
function difference(a: Series, b: Series) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const left = a[i], right = b[i];
    if (left?.hash !== right?.hash || left?.at !== right?.at) {
      return { index: i, beforeMs: left?.at ?? null, afterMs: right?.at ?? null };
    }
  }
  return null;
}

export function pair(previous: unknown, current: {
  plan: z.infer<typeof plan>; results: Result[]; controller: string;
}) {
  const a = baseline.parse(previous);
  if (JSON.stringify(a.plan) !== JSON.stringify(current.plan) || a.controller !== current.controller ||
    a.results.length !== current.results.length) throw new Error('실험 조건 또는 제어기 변경');
  const changes = current.results.map((b, i) => {
    const original = a.results[i];
    const t = b.summary;
    if (!original || original.summary.classId !== t.classId || original.summary.seed !== t.seed ||
      original.summary.policy !== t.policy || original.summary.scenarioId !== t.scenarioId) throw new Error('쌍 불일치');
    return {
      before: original.summary,
      layoutChanged: original.start.layout !== b.start.layout, conditionChanged: original.start.condition !== b.start.condition,
      rngChanged: original.start.rng !== b.start.rng,
      deltaHp: t.hp - original.summary.hp, deltaMs: t.timeMs - original.summary.timeMs, stop: t.stop,
      firstObservation: difference(original.observations, b.observations),
      firstAction: difference(original.actions, b.actions), firstCombat: difference(original.outcomes, b.outcomes),
    };
  });
  return { revision: a.revision, changes };
}
