import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { surveyRoute } from '../tools/surveyRoute.ts';

if (process.env.VITE_MARCH_PREVIEW === '1') {
  test('은광 측량도를 들고 수문을 열면 저장 복원 뒤에도 해결 기록이 남는다', async ({ page }) => {
    const { checkpoints } = surveyRoute('survey-3', true, false);
    const state = checkpoints[1];
    if (!state) throw new Error('수문 앞 기록 누락');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(state, 0, 0));
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('e');
    await expect(page.getByRole('article').filter({ hasText: '은광의 측량도' })).toContainText('입구 확인');
    await page.getByRole('button', { name: /수문 열기/ }).click();
    await page.keyboard.press('p');
    await page.clock.fastForward(300);
    await page.clock.fastForward(350);
    await page.keyboard.press('p');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.clock.resume();
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.keyboard.press('i');
    await expect(page.getByRole('article').filter({ hasText: '은광의 측량도' })).toContainText('해결');
    await expect(page.getByRole('button', { name: /수문 열기/ })).toHaveCount(0);
  });
}
