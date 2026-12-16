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

test('무기고 지붕에서 두 번째 턱을 잡아 깃발과 장비를 살핀 뒤 내려서서 장착한다', async ({ page }) => {
  // 소프트웨어 WebGL에서도 같은 조작·판정 시각을 쓴다. 500ms 지연 정지 전까지 이동만 묶는다.
  await page.setViewportSize({ width: 800, height: 540 });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&scenario=practice_02&hero=orc&seed=field-1');
  await page.getByRole('button', { name: '전장 지도 보기' }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  const advance = async (ms: number) => {
    for (let left = ms; left > 0; left -= 450) await page.clock.fastForward(Math.min(450, left));
  };
  await page.keyboard.press('p');
  await expect(page.locator('.prize')).toHaveCount(0);
  await page.keyboard.down('w');
  await advance(900);
  await page.keyboard.up('w');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.down('w');
  await advance(6300);
  await expect(page.locator('footer')).toContainText('황동 턱 · Space 점프');
  await page.keyboard.down('Space');
  await advance(900);
  await page.keyboard.up('Space');
  await page.keyboard.down('Space');
  await advance(300);
  await expect(page.locator('header')).toContainText('올라가는 중');
  await advance(1420);
  await page.keyboard.up('Space');
  await page.keyboard.up('w');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.down('w');
  await advance(300);
  await expect(page.locator('.prize')).toContainText('희귀 무기');
  await expect(page.locator('.elites')).toContainText('무기고 정예 대장');
  await advance(300);
  await page.keyboard.up('w');
  await advance(400);
  await expect(page.locator('.vitals')).toContainText('회랑 파수창');
  await expect(page.locator('.prize')).toHaveCount(0);
});
