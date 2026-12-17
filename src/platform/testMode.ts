import { storagePrefix } from './build.ts';

const key = storagePrefix + ':test-mode';

/** 새 주소 진입과 시작 화면에서 같은 명시적 동의만 인정한다. */
export function testMode() {
  try { return localStorage.getItem(key) === '1'; }
  catch { return false; }
}

/** 설정을 저장할 수 없으면 화면에서도 이전 값을 유지한다. */
export function storeTestMode(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
    return true;
  } catch { return false; }
}
