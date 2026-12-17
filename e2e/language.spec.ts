import { deserializeSave } from '../src/engine/save.ts';
import { decodeAdventure } from '../src/application/adventureSave.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { expect, test } from '@playwright/test';

test.skip(process.env.VITE_GULMASIL_LANGUAGE !== '1', '영문 화면 검증 빌드');

for (const mode of ['adventure', 'classic']) {
  test(`${mode} 언어 변경 중 포커스·입력을 유지하고 선택한 설정으로 진입한다`, async ({ page }) => {
    await page.goto('/?mode=invalid&lang=invalid');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    if (mode === 'classic') await page.getByText('클래식', { exact: true }).click();
    await page.getByLabel('시나리오').selectOption('crypt_relic');
    await page.getByText('성기사', { exact: true }).click();
    await page.getByLabel('시드').fill('모험 {0} & seed');
    const selector = page.locator('[name=lang]');
    await selector.focus();
    if (mode === 'classic') await selector.selectOption('en');
    else await selector.press('e');
    await expect(selector).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('alert')).toContainText('Unsupported');
    await expect(page.getByLabel('Scenario')).toHaveValue('crypt_relic');
    await expect(page.getByLabel('Seed')).toHaveValue('모험 {0} & seed');
    await expect(page.getByRole('radio', { name: 'Paladin' })).toBeChecked();
    await page.getByRole('button', { name: mode === 'classic' ? 'Start Classic' : 'Start Adventure' }).click();
    await expect(page.locator('canvas').first()).toBeVisible();
    const query = new URL(page.url()).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({ mode, scenario: 'crypt_relic', hero: 'paladin', seed: '모험 {0} & seed' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.goto('/?mode=' + mode);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.goto('/');
    await expect(selector).toHaveValue('en');
    await selector.selectOption('ko');
    await expect(page.getByRole('heading', { name: '굴마실' })).toBeVisible();
  });
}

test('저장소 접근이 막혀도 선택한 언어로 실행한다', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('blocked', 'SecurityError'); },
  }));
  await page.goto('/');
  await page.locator('[name=lang]').selectOption('en');
  await expect(page.getByText('Browser storage is unavailable.')).toBeVisible();
  await page.getByText('Start Adventure').click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('같은 입력 뒤 언어와 무관하게 두 모드의 저장이 런 식별자를 제외하고 일치한다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });

  const play = async (language: string) => {
    await page.goto('/?mode=adventure&seed=travel-1&lang=' + language);
    await expect(page.locator('.pause')).toBeVisible();
    await page.clock.pauseAt(new Date(language === 'ko' ? '2026-01-01T00:01:00Z' : '2026-01-01T00:02:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    await page.clock.fastForward(300);
    await page.keyboard.up('w');
    await page.keyboard.press('p');
    await page.getByRole('button', { name: /모험 저장|Save Adventure/i }).click();
    const raw = await page.evaluate(() => localStorage.getItem('gulmasil:adventure:save:v1'));
    const saved = decodeAdventure(raw ?? '', getNodeContentPack());
    if (!saved) throw new Error('Adventure save missing');
    expect(saved.state.timeMs).toBe(300);
    await page.clock.resume();
    await page.goto('/?mode=classic&seed=travel-1&scenario=crypt_relic&lang=' + language);
    await expect(page.locator('canvas').first()).toBeVisible();
    await page.keyboard.press('.');

    await page.keyboard.press('m');
    await page.getByRole('button', { name: /브라우저 저장|Save in browser/i }).click();
    const classic = deserializeSave(await page.evaluate(() => localStorage.getItem('gulmasil:save:v1') ?? ''));
    if (!classic.ok) throw new Error(classic.message);
    expect(classic.state.turn).toBe(1);
    return {
      adventure: { ...saved.state, game: { ...saved.state.game, runId: '' } },
      classic: { ...classic.state, runId: '' },
    };
  };
  const ko = await play('ko');
  const en = await play('en');
  expect(en).toEqual(ko);
});
