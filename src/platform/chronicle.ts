import { addVictory, itinerary, parseChronicle, recordVisit, type Chronicle, type JourneyView, type Mode } from '../application/chronicle.ts';
import { heroFor } from '../content/heroes.ts';
import type { ContentPack } from '../content/schema.ts';
import { storagePrefix } from './build.ts';
import { adventureHistory } from './adventureStorage.ts';
import { loadHistoryFromBrowser } from './storage.ts';

/** 기존 순위표는 수정하지 않는다. 구 모험은 원어 이름을 정확히 확인하고 종족 ID를 유지한다. */
function importVictories(book: Chronicle, pack: ContentPack, mode: Mode) {
  const ids = itinerary(pack, mode);
  let result = book;
  if (mode === 'classic') {
    const history = loadHistoryFromBrowser();
    if (!history.ok) return result;
    for (const row of history.store.records) {
      const id = ids.find(/** 정규 클래식 기록의 ID를 조회한다. */ key => key === row.scenarioId);
      if (row.outcome === 'victory' && id && pack.classes.has(row.classId)) result = addVictory(result, id, row.classId);
    }
  } else {
    const heroes = [...pack.classes.values(), ...pack.courtHeroes?.values() ?? []];
    for (const row of adventureHistory() ?? []) {
      if (!row.victory) continue;
      const id = ids.find(/** 번역 전 시나리오명으로 기존 ID를 확인한다. */ key => pack.scenarios.get(key)?.name === row.scenario);
      const hero = heroes.find(/** 이전 종족을 같은 성장표의 공통 직업으로 바꾸지 않는다. */ h => h.name === row.hero);
      if (id && hero && heroFor(pack, id, hero.id)) result = addVictory(result, id, hero.id);
    }
  }
  return result;
}

/** 순위표의 보관 한도와 무관하게 모드별 완주 집합을 보존한다. */
function key(mode: Mode) {
  return storagePrefix + ':chronicle:' + mode + ':v1';
}

/** 접근 실패와 손상을 빈 프로필과 구분한다. */
export function readBook(pack: ContentPack, mode: Mode): Chronicle | undefined {
  try {
    const raw = localStorage.getItem(key(mode));
    if (raw === null) return importVictories({ lastClass: null, victories: [], discoveries: [] }, pack, mode);
    const value: unknown = JSON.parse(raw);
    return parseChronicle(value, pack, mode);
  } catch { return undefined; }
}

/** 진행 상황이 바뀐 화면에서만 호출한다. 저장 실패는 게임 진행을 막지 않는다. */
export function logVisit(pack: ContentPack, mode: Mode, scenario: string, view: JourneyView) {
  const book = readBook(pack, mode);
  if (!book) return false;
  const next = recordVisit(book, pack, mode, scenario, view);
  if (next === book) return true;
  try {
    localStorage.setItem(key(mode), JSON.stringify(next));
    return true;
  } catch { return false; }
}
