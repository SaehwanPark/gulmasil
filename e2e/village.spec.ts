import { test, expect } from '@playwright/test';

for (const [side, title] of [['A 좌', '떠돌이 상인'], ['D 우', '대장간 · 남은 제작 1회']] as const) {
  test('광장에서 걸어 들어가 취소하고 실내에서 출정 · ' + title,
    /** 광장에서 상점 또는 대장간까지 걸어가 취소한 뒤 실내에서 출정한다. */
    async ({ page }) => {
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&scenario=seven_citadels&seed=storm-1');
      await expect(page.locator('header')).toContainText('인장 0/4');
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      for (let i = 0; i < 9; i++) {
        await page.getByRole('button', { name: i < 3 ? side : 'W 전진', exact: true }).click();
        await page.clock.fastForward(300);
      }
      await page.keyboard.press('e');
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: '탐험 정지' })).toBeVisible();
      await page.keyboard.press('e');
      await page.getByRole('article').filter({ hasText: '폭풍의 성채로' }).getByRole('button').click();
      await page.keyboard.press('p');
      await page.clock.fastForward(350);
      await expect(page.locator('header')).toContainText('폭풍의 성채 외곽');
    });
}
