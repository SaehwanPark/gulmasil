import { expect, test } from '@playwright/test';

test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 전장 지도');

test('중정에서 방문한 길을 정지 지도에 남기고 저장 뒤에도 같은 위치에서 확인한다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&scenario=practice_02&hero=orc&seed=field-1');
  const toggle = page.getByRole('button', { name: '전장 지도 보기' });
  await toggle.waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.keyboard.down('w');
  for (let i = 0; i < 3; i++) await page.clock.fastForward(300);
  await page.keyboard.up('w');
  await page.keyboard.press('p');
  await toggle.focus();
  await page.keyboard.press('Enter');
  const map = page.getByRole('img', { name: /북쪽이 위인 전장 지도.*방문 4칸/ });
  await expect(map).toBeVisible();
  const position = await map.getAttribute('aria-label');
  await page.getByRole('button', { name: '전장 지도 접기' }).click();
  await page.getByRole('button', { name: '연습 저장' }).click();
  await expect(page.getByText('연습 저장 완료')).toBeVisible();
  await page.clock.resume();
  await page.goto('/?mode=adventure&resume=practice');
  await toggle.click();
  await expect(map).toBeVisible();
  expect(await map.getAttribute('aria-label')).toBe(position);
});
