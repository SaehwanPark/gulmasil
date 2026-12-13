import { storagePrefix } from './build.ts';
import { z } from 'zod';

const saveKey = `${storagePrefix}:adventure:save:v1`;
const historyKey = `${storagePrefix}:adventure:history:v1`;
const entry = z.strictObject({
  mode: z.literal('adventure'), rules: z.number().int().positive(), runId: z.string().min(1),
  scenario: z.string(), hero: z.string(), seed: z.string(), floor: z.number().int().positive(),
  regions: z.number().int().positive().optional(),
  timeMs: z.number().int().nonnegative(), actions: z.number().int().nonnegative(),
  victory: z.boolean(), result: z.string(),
});
export type AdventureRecord = z.infer<typeof entry>;
const history = z.array(entry);

export function adventureSlot() {
  try { return localStorage.getItem(saveKey); } catch { return undefined; }
}

export function storeAdventure(raw: string) {
  try {
    localStorage.setItem(saveKey, raw);
    return true;
  } catch { return false; }
}

/** 손상된 기록을 빈 목록으로 덮어쓰지 않는다. 순위는 규칙별 승리·진행도·논리 시간·행동 수 순이다. */
export function adventureHistory() {
  try {
    const raw = localStorage.getItem(historyKey);
    return history.parse(raw === null ? [] : JSON.parse(raw)).sort((a, b) =>
      b.rules - a.rules || Number(b.victory) - Number(a.victory) || b.floor - a.floor ||
      a.timeMs - b.timeMs || a.actions - b.actions);
  } catch { return undefined; }
}

export function finishAdventure(record: AdventureRecord, ownSlot: string | null | undefined): boolean {
  try {
    if (ownSlot && adventureSlot() === ownSlot) localStorage.removeItem(saveKey);
    const records = adventureHistory();
    if (!records) return false;
    if (!records.some(other => other.runId === record.runId)) {
      localStorage.setItem(historyKey, JSON.stringify([entry.parse(record), ...records]));
    }
    return true;
  } catch { return false; }
}
