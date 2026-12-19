import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 전장 지도');

test('중정에서 방문한 길을 정지 지도에 남기고 저장 뒤에도 같은 위치에서 확인한다',
  /** 중정 이동 경로와 현재 위치를 정지 지도에서 저장 전후로 대조한다. */
  async ({ page }) => {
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
    await expect(page.locator('.survey')).not.toContainText('회랑 남쪽 줄');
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

/** 이동 키의 총 유지 시간(ms)을 보존하면서 500ms 지연 정지 이내의 중간 프레임만 묶는다. */
async function advance(page: Page, ms: number) {
  for (let left = ms; left > 0; left -= 450) await page.clock.fastForward(Math.min(450, left));
}

test('무기고 지붕에서 두 번째 턱을 잡아 깃발과 장비를 살핀 뒤 내려서서 장착한다',
  /** 두 번째 턱에서 공개되는 깃발과 장비를 확인한 뒤 착지해 장착한다. */
  async ({ page }) => {
    // 소프트웨어 WebGL에서도 같은 조작·판정 시각을 쓴다. 500ms 지연 정지 전까지 이동만 묶는다.
    await page.setViewportSize({ width: 800, height: 540 });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=practice_02&hero=orc&seed=field-1');
    await page.getByRole('button', { name: '전장 지도 보기' }).waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await expect(page.locator('.prize')).toHaveCount(0);
    await expect(page.getByRole('img', { name: /^지도 .*입구/ })).toHaveCount(0);
    await page.keyboard.down('w');
    await advance(page, 900);
    await page.keyboard.up('w');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.down('w');
    await advance(page, 6300);
    await expect(page.locator('footer')).toContainText('황동 턱 · Space 점프');
    await expect(page.getByRole('img', { name: /^지도 .*서쪽 · 입구 동쪽/ })).toBeVisible();
    await page.keyboard.down('Space');
    await advance(page, 900);
    await page.keyboard.up('Space');
    await page.keyboard.down('Space');
    await advance(page, 300);
    await expect(page.locator('header')).toContainText('올라가는 중');
    await advance(page, 1420);
    await page.keyboard.up('Space');
    await page.keyboard.up('w');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.down('w');
    await advance(page, 300);
    await expect(page.locator('.prize')).toContainText('희귀 무기');
    await expect(page.locator('.elites')).toContainText('무기고 정예 대장');
    await expect(page.locator('.prize')).toContainText('회랑 파수창');
    await page.keyboard.up('w');
    await page.keyboard.press('p');
    await page.getByRole('button', { name: '전장 지도 보기' }).focus();
    await page.keyboard.press('Enter');
    const compare = page.locator('.survey-prize');
    await expect(compare).toContainText('회랑 파수창');
    await expect(compare).toContainText('근접 위력');
    await expect(page.locator('.survey')).toContainText('입구 동쪽 · 직선 약');
    await expect(page.locator('.survey')).toContainText('동쪽으로 복귀 · 경비가 막으면 회랑 남쪽 줄로');
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    await advance(page, 300);
    await page.keyboard.up('w');
    await advance(page, 400);
    await expect(page.locator('.vitals')).toContainText('회랑 파수창');
    await expect(page.locator('.prize')).toHaveCount(0);
  });

test('동쪽 보관소에서 계단을 바라볼 때 먼 경비와 아직 걷지 않은 길은 미니맵에 뜨지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 450 });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&scenario=practice_02&hero=warrior&seed=field-1');
  await page.getByRole('button', { name: '전장 지도 보기' }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  /** 북쪽을 보며 보관소에 다가간 뒤 서쪽으로 돌아 실제 갈림길을 지난다. 한 칸은 300ms다. */
  async function walk(key: string, cells: number) {
    await page.keyboard.down(key);
    await advance(page, cells * 300);
    await page.keyboard.up(key);
  }
  await walk('w', 3);
  await walk('d', 21);
  await walk('w', 2);
  await walk('d', 7);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await walk('w', 7);
  const lane = page.locator('.mini rect[x="66"][y="54"]');
  const seen = page.locator('.mini [data-sighting=current]');
  await expect(lane).toHaveCount(0);
  await expect(seen).toHaveCount(0);
  await walk('w', 8);
  await expect(lane).toHaveCount(1);
  await walk('w', 2);
  await expect(seen.first()).toBeVisible();
});
