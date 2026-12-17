import { allowShortScenarios } from './shortScenario.ts';
import { expect, test } from '@playwright/test';

test.beforeEach(allowShortScenarios);

test('자동 탐색은 수동 시점 입력으로 해제되고 새 적 발견 즉시 정지한다',
  /** 가상 시계로 지도 방향·위치를 따라가며 수동 전환과 위협 발견 후 자동 진행이 멈추는지 본다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.down('Shift');
    await page.keyboard.press('o');
    await expect(page.locator('.sneaking')).toHaveCount(0);
    await page.keyboard.up('Shift');
    await page.clock.fastForward(100);
    await expect(page.getByRole('img')).toHaveAttribute('aria-label', '지도 19, 7 · 북서쪽');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByText('자동 행동 중단')).toBeVisible();
    const marker = await page.getByRole('img').getAttribute('aria-label');
    await page.clock.fastForward(400);
    await expect(page.getByRole('img')).toHaveAttribute('aria-label', marker ?? '');
    await page.getByText('O 탐색').click();
    await page.clock.fastForward(100);
    await expect(page.getByRole('img')).toHaveAttribute('aria-label', '지도 19, 6 · 북쪽');
    await page.clock.fastForward(300);
    await expect(page.getByRole('img')).toHaveAttribute('aria-label', '지도 20, 5 · 북동쪽');
    for (let i = 0; i < 3; i++) await page.clock.fastForward(400);
    await expect(page.getByText('위협 발견')).toBeVisible();
    const time = await page.locator('header').innerText();
    await page.clock.fastForward(1000);
    expect(await page.locator('header').innerText()).toEqual(time);
  });
