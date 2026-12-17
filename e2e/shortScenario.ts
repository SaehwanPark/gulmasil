import type { Page } from '@playwright/test';

/** 단기 시드에 고정된 과거 입력 검사는 시작 전에 브라우저 설정을 명시한다. */
export async function allowShortScenarios({ page }: { page: Page }) {
  await page.addInitScript(
    /** 같은 테스트의 저장 복원과 재시작에서도 설정을 유지한다. */
    () => localStorage.setItem('gulmasil:test-mode', '1'));
}
