import { z } from 'zod';
import { hero, policy, scenario } from './policy.ts';
import type { measure } from './metrics.ts';

export const plan = z.strictObject({
  scenes: z.array(scenario).nonempty().max(scenario.options.length),
  heroes: z.array(hero).nonempty().max(hero.options.length),
  seeds: z.array(z.string().trim().min(1).max(256)).nonempty().max(12),
  policies: z.array(policy).nonempty().max(policy.options.length),
}).refine(
  /** 실험 계획의 각 조건 축에 중복이 있는지 검증한다. */
  p => Object.values(p).every(
    /** 한 축에서 고유 값 개수가 줄어들면 같은 조건이 반복된 것으로 본다. */
    a => new Set(a).size === a.length), '조건 중복');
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
/** 시간이나 해시가 처음 달라진 인덱스와 양쪽 시각(ms)을 반환한다. 한쪽이 먼저 끝나면 그 시각은 null이다. */
function difference(a: Series, b: Series) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const left = a[i], right = b[i];
    if (left?.hash !== right?.hash || left?.at !== right?.at) {
      return { index: i, beforeMs: left?.at ?? null, afterMs: right?.at ?? null };
    }
  }
  return null;
}

/**
 * 기준 결과를 검증하고 같은 조건끼리 체력·시간 차이와 최초 관찰·입력·전투 분기를 계산한다.
 * @throws Error - 기준 형식, 계획, 제어기 또는 쌍의 조건이 맞지 않을 때.
 */
export function pair(previous: unknown, current: {
  plan: z.infer<typeof plan>; results: Result[]; controller: string;
}) {
  const a = baseline.parse(previous);
  if (JSON.stringify(a.plan) !== JSON.stringify(current.plan) || a.controller !== current.controller ||
    a.results.length !== current.results.length) throw new Error('실험 조건 또는 제어기 변경');
  const changes = current.results.map(
    /** 같은 위치의 두 결과가 시나리오·직업·시드·정책까지 일치할 때만 전후 차이를 계산한다. */
    (b, i) => {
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
