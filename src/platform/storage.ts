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

/** 브라우저 localStorage에 직렬화된 게임 상태를 저장합니다. */
export function saveRunToBrowser(serialized: string): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

/** 브라우저 localStorage에서 저장된 게임 상태를 읽어옵니다. */
export function loadRunFromBrowser(): string | null {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}

/** 저장된 게임 데이터를 삭제합니다. */
export function clearSavedRun(): void {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // 무시
  }
}

/** 브라우저 localStorage에서 탐험 기록 저장소를 불러옵니다. */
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

/** 브라우저 localStorage에 탐험 기록 저장소를 저장합니다. */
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

/** 브라우저 localStorage의 탐험 기록을 초기화합니다. */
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
