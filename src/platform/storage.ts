import { storagePrefix } from './build.ts';
import {
  createEmptyHistoryStore,
  deserializeRunHistory,
  serializeRunHistory,
  type LoadHistoryResult,
  type RunHistoryStore,
} from '../engine/index.ts';

const SAVE_KEY = `${storagePrefix}:save:v1`;
const HISTORY_KEY = `${storagePrefix}:history:v1`;

/** 클래식 이어하기 슬롯에 직렬화한 상태를 쓴다. 용량 또는 접근 오류는 false로 알린다. */
export function saveRunToBrowser(serialized: string): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

/** 클래식 저장 원문을 읽는다. 빈 슬롯은 null, 읽기 거부는 undefined로 구분한다. */
export function loadRunFromBrowser(): string | null | undefined {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    return undefined;
  }
}

/** 클래식 이어하기만 지운다. 삭제 실패는 무시하고 종료 기록은 남긴다. */
export function clearSavedRun(): void {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // 무시
  }
}

/** 기록이 비어 있으면 새 이력을 제공하고 손상·접근 오류는 실패로 구분한다. */
export function loadHistoryFromBrowser(): LoadHistoryResult {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) {
      return { ok: true, store: createEmptyHistoryStore() };
    }
    return deserializeRunHistory(raw);
  } catch {
    return {
      ok: false,
      message: '브라우저 탐험 기록을 읽을 수 없습니다 (스토리지 접근 오류).',
    };
  }
}

/** 클래식 종료 이력을 한 번에 직렬화해 저장한다. 쓰기 실패는 표시할 메시지와 함께 반환한다. */
export function saveHistoryToBrowser(
  store: RunHistoryStore,
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  try {
    window.localStorage.setItem(HISTORY_KEY, serializeRunHistory(store));
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: '브라우저 탐험 기록 저장에 실패했습니다 (저장 공간 또는 권한 오류).',
    };
  }
}

/** 진행 중인 실행은 보존하고 클래식 이력만 지운다. 삭제할 수 없으면 실패 사유를 돌려준다. */
export function clearHistoryInBrowser():
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string } {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: '탐험 기록 초기화에 실패했습니다.',
    };
  }
}
