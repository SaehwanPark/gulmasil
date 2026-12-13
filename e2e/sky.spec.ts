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

test('고개에서 미탐험 관문 앞 윤곽을 조준하고 시선을 돌려도 발사 방향은 남는다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.addInitScript(raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(pass(10), 0, 0));
  await page.goto('/?mode=adventure&resume=1');
  await page.getByText('저장된 모험 · 일시 정지').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await expect(page.getByText('먼 적 · 조준 중')).toBeVisible();
  await page.keyboard.press('t');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.clock.fastForward(310);
  await expect(page.getByText('명중', { exact: true })).toBeVisible();
  await expect(page.getByText('먼 적 · 조준 중')).toHaveCount(0);
});
