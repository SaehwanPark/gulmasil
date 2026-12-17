import { test, expect } from '@playwright/test';
import { allowShortScenarios } from './shortScenario.ts';

test('설정은 정지 중에만 적용하며 물리 키 교환과 저자극 설정을 새로고침 뒤에도 유지한다',
  /** 정지 중에 바꾼 키와 동작 감소 설정이 새로고침 후에도 남아야 한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await allowShortScenarios({ page });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1');
    const open = page.getByRole('button', { name: '도움말·설정' });
    await page.getByText('시작 화면').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'I 가방' })).toBeFocused();
    await open.click();
    const dialog = page.getByRole('dialog', { name: '도움말·설정' });
    await dialog.getByLabel('전진').selectOption('KeyF');
    await expect(dialog.getByLabel('근접')).toHaveValue('KeyW');
    await dialog.getByLabel('정지', { exact: true }).selectOption('KeyQ');
    await dialog.getByLabel('동작 감소').check();
    await expect(dialog.getByLabel('타격 흔들림')).toBeDisabled();
    await dialog.getByLabel('수직 시야각').press('End');
    await dialog.getByLabel('음량').press('Home');
    await dialog.getByRole('button', { name: '적용' }).click();
    await expect(open).toBeFocused();
    await expect(page.locator('header')).toContainText('0.0 s');
    await page.reload();
    await open.click();
    await expect(dialog.getByLabel('수직 시야각')).toHaveValue('95');
    await expect(dialog.getByLabel('음량')).toHaveValue('0');
    await expect(dialog.getByLabel('동작 감소')).toBeChecked();
    await dialog.getByLabel('전진').selectOption('KeyG');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    // 한 틱보다 짧은 키 입력과 누르고 이동하는 입력을 구분한다.
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('q');
    await expect(page.getByText('F 전진')).toBeVisible();
    await page.keyboard.press('f');
    await page.clock.fastForward(300);
    await expect(page.getByRole('img')).toHaveAccessibleName('지도 19, 7 · 북서쪽');
    await page.keyboard.press('q');
    await expect(page.getByText('탐험 계속')).toBeVisible();
  });

test('좁은 정지 창에서 긴 시드와 설정 제목이 잘리지 않는다',
  /** 폭 390픽셀에서 256자 시드와 도움말 창의 가로 넘침을 검사한다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await page.goto('/?mode=adventure&seed=' + 'W'.repeat(256));
    const pause = page.getByRole('dialog', { name: '탐험 정지' });
    await expect(pause).toContainText('W'.repeat(256));
    expect(await pause.evaluate(
      /** 정지 창의 내용이 보이는 폭 안에 드는지 잰다. */
      el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await pause.getByRole('button', { name: '도움말·설정' }).click();
    const settings = page.getByRole('dialog', { name: '도움말·설정' });
    await expect(settings).toBeVisible();
    expect(await settings.evaluate(
      /** 도움말과 설정의 가로 스크롤 발생 여부를 확인한다. */
      el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
