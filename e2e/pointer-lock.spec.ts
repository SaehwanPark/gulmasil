import { allowShortScenarios } from './shortScenario.ts';
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(allowShortScenarios);

// Chromium headless shell은 실제 잠금 요청을 WrongDocumentError로 거부한다.
test.use({ channel: 'chromium' });

// 시작과 잠금 사이에 렌더링이 500ms를 넘겨 지연 정지로 바뀌지 않도록 게임 시각만 고정한다.
/** 가상 시계를 설치하고 주어진 모험 화면의 시작 직전에 멈춘다. */
async function openAdventure(page: Page, url: string) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(url);
  await page.getByText('탐험 시작').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
}

/** 캔버스를 클릭해 실제 포인터 잠금을 요청하고 확인한다. */
async function lockPointer(page: Page) {
  await page.locator('canvas').click();
  await expect.poll(
    /** 브라우저의 비동기 잠금 처리가 끝날 때까지 상태를 읽는다. */
    () => page.evaluate(
      /** 현재 잠긴 요소의 태그를 반환한다. */
      () => document.pointerLockElement?.tagName)).toBe('CANVAS');
}

test('실제 포인터 잠금을 풀면 명시적으로 재개할 때까지 정지한다',
  /** 잠금 해제 직후부터 명시적 재개까지 게임 시간이 멈춰야 한다. */
  async ({ page }) => {
    await openAdventure(page, '/?mode=adventure&scenario=deep_gauntlet&seed=travel-1');
    await page.getByText('탐험 시작').click();
    await lockPointer(page);
    await page.clock.fastForward(200);
    await page.evaluate(/** 페이지에서 브라우저 포인터 잠금을 직접 해제한다. */ () => document.exitPointerLock());
    await expect(page.getByText('마우스 잠금 해제')).toBeVisible();
    const clock = page.locator('header');
    await page.clock.fastForward(400);
    await expect(clock).toContainText('0.2 s');
    await page.keyboard.press('p');
    await page.clock.fastForward(300);
    await expect(clock).toContainText('0.5 s');
  });

test('crypt-1728 이동 중 휠을 돌려도 우클릭 배정과 확정한 시전을 유지',
  /** 이동 중 휠을 돌려도 우클릭 배정과 확정된 기술 판정을 유지해야 한다. */
  async ({ page }) => {
    await openAdventure(page, '/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=pyromancer');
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

test('잠금 후 좌클릭을 유지하면 즉시 발사하고 휠 입력 후 반복하지 않는다',
  /** 잠금 뒤 첫 좌클릭의 즉발 사격과 휠 전환 뒤 반복 중단을 확인한다. */
  async ({ page }) => {
    await openAdventure(page, '/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=ranger');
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
