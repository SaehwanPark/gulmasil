import { expect, test } from '@playwright/test';

test('검증 장면은 별도 빌드의 모험에서만 시작하고 공개 저장을 덮지 않는다', async ({ page }) => {
  const probe = process.env.VITE_GULMASIL_PROBE === '1';
  await page.goto('/?mode=classic&scenario=adventure_probe');
  await expect(page.getByRole('alert')).toBeVisible();
  const scenes = page.getByLabel('시나리오');
  await expect(scenes.locator('option')).toHaveCount(probe ? 9 : 7);
  await page.getByText('클래식', { exact: true }).click();
  await expect(scenes.locator('option')).toHaveCount(6);
  if (!probe) {
    await page.goto('/?mode=adventure&scenario=adventure_probe');
    await expect(page.getByRole('alert')).toBeVisible();
    return;
  }
  await page.evaluate(() => localStorage.setItem('gulmasil:adventure:save:v1', 'public'));
  await page.getByText('모험', { exact: true }).click();
  await scenes.selectOption('adventure_probe');
  await page.getByLabel('시드').fill('probe-1');
  await page.getByText('모험 시작').click();
  await expect(page.locator('section')).toContainText('검증용 유물 회수 · 1/1층 · 시드 probe-1');
  await page.getByText('모험 저장', { exact: true }).click();
  await expect(page.getByText('모험 저장 완료')).toBeVisible();
  await page.getByText('시작 화면').click();
  await page.getByText('모험 이어하기').click();
  await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gulmasil:adventure:save:v1'))).toBe('public');
});
