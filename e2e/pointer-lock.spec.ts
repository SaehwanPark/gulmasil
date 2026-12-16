import { expect, test, type Page } from '@playwright/test';

// Chromium headless shell은 실제 잠금 요청을 WrongDocumentError로 거부한다.
test.use({ channel: 'chromium' });

// 시작과 잠금 사이에 렌더링이 500ms를 넘겨 지연 정지로 바뀌지 않도록 게임 시각만 고정한다.
async function openAdventure(page: Page, url: string) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(url);
  await page.getByText('탐험 시작').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
}

async function lockPointer(page: Page) {
  await page.locator('canvas').click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.tagName)).toBe('CANVAS');
}

test('실제 포인터 잠금을 풀면 명시적으로 재개할 때까지 정지한다', async ({ page }) => {
  await openAdventure(page, '/?mode=adventure');
  await page.getByText('탐험 시작').click();
  await lockPointer(page);
  await page.clock.fastForward(200);
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByText('마우스 잠금 해제')).toBeVisible();
  const clock = page.locator('header');
  await page.clock.fastForward(400);
  await expect(clock).toContainText('0.2 s');
  await page.keyboard.press('p');
  await page.clock.fastForward(300);
  await expect(clock).toContainText('0.5 s');
});

test('crypt-1728 이동 중 휠을 돌려도 우클릭 배정과 확정한 시전을 유지', async ({ page }) => {
  await openAdventure(page, '/?mode=adventure&hero=pyromancer');
  await page.keyboard.press('p');
  await lockPointer(page);
  const current = page.getByRole('group', { name: '마우스 기술' }).getByRole('button').nth(1);
  await page.keyboard.down('w');
  await page.mouse.wheel(0, 100);
  await expect(current).toContainText('MP 6');
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.casting')).toBeVisible();
  await page.clock.fastForward(200);
  await page.keyboard.up('w');
  await expect(page.getByRole('img')).toHaveAccessibleName('지도 8, 16 · 북쪽');
  // 적 중심은 사거리 4 밖(4.33)에 있어 더 가까운 바닥을 조준한다.
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.casting p')).toContainText('보이는 적 1명');
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.aim')).toContainText('준비 중');
  await page.mouse.wheel(0, -100);
  await expect(current).toContainText('MP 6');
  await page.clock.fastForward(300);
  await expect(page.locator('aside')).toContainText('MP 13');
  await expect(current).toContainText('대기');
});

test('잠금 후 좌클릭을 유지하면 즉시 발사하고 휠 입력 후 반복하지 않는다', async ({ page }) => {
  await openAdventure(page, '/?mode=adventure&hero=ranger');
  await page.keyboard.press('p');
  await lockPointer(page);
  const recovery = page.getByText('회복 중', { exact: true });
  await expect(recovery).toHaveCount(0);
  await page.mouse.down();
  await expect(recovery).toBeVisible();
  await page.clock.fastForward(400);
  await page.clock.fastForward(450);
  await expect(recovery).toBeVisible();
  await page.mouse.wheel(0, 100);
  await page.clock.fastForward(400);
  await page.clock.fastForward(400);
  await page.mouse.up();
  await expect(recovery).toHaveCount(0);
});
