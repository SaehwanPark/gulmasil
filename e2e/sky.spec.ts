import { test, expect } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { corridor, pass } from '../tests/fixtures/pass.ts';

for (const [label, x, indoor] of [['복도', 3, true], ['실내', 10, true], ['고개', 10, false], ['골짜기', 5, false]] as const) {
  test('원경 비교 · ' + label, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
    await page.setViewportSize({ width: 1280, height: 720 });
    const save = encodeAdventure(label === '복도' ? corridor() : pass(x, indoor), 0, 0);
    await page.addInitScript(raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), save);
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.keyboard.press('p');
    await expect(page.getByRole('img')).toHaveAccessibleName(new RegExp('지도 ' + x + (label === '복도' ? ', 30' : ', 24')));
    await info.attach(label, { body: await page.screenshot(), contentType: 'image/png' });
    expect(errors).toEqual([]);
  });
}
