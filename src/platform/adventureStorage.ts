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

/** 전편과 연습의 저장·이력이 서로를 덮지 않도록 연습 키에 접미사를 붙인다. */
function slot(key: string, practice: boolean) {
  return practice ? key + ':practice' : key;
}

/** 해당 슬롯의 원문을 읽는다. 비어 있으면 null, 저장소 접근 실패면 undefined를 반환한다. */
export function adventureSlot(practice = false) {
  try { return localStorage.getItem(slot(saveKey, practice)); } catch { return undefined; }
}

/** 선택한 브라우저 슬롯에 원문을 쓰고 용량이나 접근 문제로 실패하면 false를 반환한다. */
export function storeAdventure(raw: string, practice = false) {
  try {
    localStorage.setItem(slot(saveKey, practice), raw);
    return true;
  } catch { return false; }
}

/** 손상된 기록을 빈 목록으로 덮어쓰지 않는다. 순위는 규칙별 승리·진행도·논리 시간·행동 수 순이다. */
export function adventureHistory(practice = false) {
  try {
    const raw = localStorage.getItem(slot(historyKey, practice));
    return history.parse(raw === null ? [] : JSON.parse(raw)).sort(
      /** 최신 규칙 안에서 승리와 도달 층을 우선하고 동점은 짧은 논리 시간과 적은 행동 순으로 푼다. */
      (a, b) =>
        b.rules - a.rules || Number(b.victory) - Number(a.victory) || b.floor - a.floor ||
        a.timeMs - b.timeMs || a.actions - b.actions);
  } catch { return undefined; }
}

/** 현재 슬롯의 원문이 일치할 때만 먼저 지우고 결과를 한 번 기록한다. 이력 검증·쓰기 실패 시 false이며 삭제는 복구하지 않는다. */
export function finishAdventure(record: AdventureRecord, ownSlot: string | null | undefined, practice = false): boolean {
  try {
    if (ownSlot && adventureSlot(practice) === ownSlot) localStorage.removeItem(slot(saveKey, practice));
    const records = adventureHistory(practice);
    if (!records) return false;
    if (!records.some(/** 같은 실행이 이미 기록됐으면 재등록하지 않는다. */ other => other.runId === record.runId)) {
      localStorage.setItem(slot(historyKey, practice), JSON.stringify([entry.parse(record), ...records]));
    }
    return true;
  } catch { return false; }
}
