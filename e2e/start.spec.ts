import { expect, test } from '@playwright/test';

test('모드 선택 전에는 렌더러를 불러오지 않고 모험에 직업·시나리오·시드를 전달한다', async ({ page }) => {
  const chunks: string[] = [];
  page.on('request', request => {
    if (/\/assets\/(Adventure|App)-.*\.js/.test(request.url())) chunks.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByRole('radio').first()).toBeChecked();
  await expect(page.getByRole('button', { name: '모험 시작' })).toBeEnabled();
  await page.getByText('클래식', { exact: true }).click();
  await page.getByLabel('시나리오').selectOption('golden_abyss');
  await page.getByText('모험', { exact: true }).click();
  await expect(page.getByLabel('시나리오')).toHaveValue('golden_abyss');
  await expect(page.locator('option:disabled')).toHaveCount(0);
  await page.getByLabel('시나리오').selectOption('crypt_relic');
  await page.getByText('성기사', { exact: true }).click();
  await page.getByLabel('시드').fill('choice');
  expect(chunks).toEqual([]);
  await page.getByText('모험 시작').click();
  await expect(page.locator('aside')).toContainText('성기사');
  await expect(page.locator('section')).toContainText('고대 유물 회수 · 1/3층 · 시드 choice');
  expect(chunks).toEqual([expect.stringContaining('/Adventure-')]);
});

test('지원하지 않는 모험 주소에서 설정을 다시 고르고 클래식에 진입한다', async ({ page }) => {
  await page.goto('/?mode=adventure&scenario=unknown');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByText('클래식', { exact: true }).click();
  await page.getByText('독살자', { exact: true }).click();
  await page.getByText('클래식 시작').click();
  await expect(page.getByText(/독살자 Lv/)).toBeVisible();
});
