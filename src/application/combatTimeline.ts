import { z } from 'zod';
import type { ExperimentalClockState } from './experimentalClock.ts';

const index = z.number().int().nonnegative();
export const attackOutcome = z.enum(['miss', 'hit', 'resolved', 'interrupted', 'blocked']);
const attack = z.strictObject({
  start: index, kind: z.enum(['melee', 'shoot', 'skill']),
  skillId: z.string().max(256).optional(),
  outcome: attackOutcome,
});
const entry = z.strictObject({
  at: index, from: index, to: index, attack: attack.optional(),
  ticks: z.array(z.strictObject({ event: index, start: index })).optional(),
});
const limit = 64;
export const timelineSchema = z.array(entry).max(limit);
export type CombatEntry = z.infer<typeof entry>;

/** 공개된 마지막 부여를 찾는다. 만료·다른 원인·기록 밖의 부여는 추측하지 않는다. */
function source(state: ExperimentalClockState, target: string, status: string) {
  const rows = state.combat ?? [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!row) continue;
    for (let j = row.to - 1; j >= row.from; j--) {
      const e = state.publicEvents[j];
      if ((e?.type === 'status_applied' || e?.type === 'status_expired') &&
        e.targetId === target && e.statusId === status) {
        return e.type === 'status_applied' ? row.attack?.start : undefined;
      }
    }
  }
}

/** 한 판정의 공개 사건 구간 [from,to). 같은 플레이어의 준비 구간은 겹치지 않아 시작 ms가 공격 ID다. */
export function recordCombat(before: ExperimentalClockState, after: ExperimentalClockState,
  action?: CombatEntry['attack']): ExperimentalClockState {
  const from = before.publicEvents.length, to = after.publicEvents.length;
  if (!action && from === to) return after;
  let relevant = Boolean(action);
  const ticks: { event: number; start: number }[] = [];
  for (let i = from; i < to; i++) {
    const e = after.publicEvents[i];
    if (!e) continue;
    if (e.type === 'attacked' || e.type === 'barrier_blocked' || e.type === 'actor_died' || e.type === 'status_applied' ||
      e.type === 'status_expired' || e.type === 'status_ticked' || e.type === 'terrain_triggered') relevant = true;
    if (e.type !== 'status_ticked') continue;
    const start = source(before, e.targetId, e.statusId);
    if (start !== undefined) ticks.push({ event: i, start });
  }
  if (!relevant) return after;
  const row = { at: after.timeMs, from, to, ...(action && { attack: action }), ...(ticks.length && { ticks }) };
  return { ...after, combat: [...(before.combat ?? []).slice(1 - limit), row] };
}
