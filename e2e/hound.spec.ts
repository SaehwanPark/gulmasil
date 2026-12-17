import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

for (const reduced of [false, true]) {
  test('야생견 물기 방향과 회피 뒤 빈틈 · 동작 감소 ' + reduced, async ({ page }) => {
    const pack = getNodeContentPack();
    const start = startAdventure(createNewRun('hound-1', pack, undefined, 'deep_campaign', 'warrior'), pack);
    await page.setViewportSize(reduced ? { width: 800, height: 480 } : { width: 1280, height: 720 });
    await page.addInitScript(({ save, options }) => {
      localStorage.setItem('gulmasil:adventure:save:v1', save);
      localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
    }, { save: encodeAdventure(start, Math.PI / 2, -.32), options: { ...defaults(reduced), volume: reduced ? 0 : .7 } });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&resume=1&lang=ko');
    await page.getByText('저장된 모험 · 일시 정지').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 8; i++) await page.clock.fastForward(275);
    await expect(page.locator('.warning')).toContainText('도약 물기 · 옆으로');
    await page.keyboard.down('a');
    await page.clock.fastForward(300);
    await page.keyboard.up('a');
    await expect(page.locator('.warning')).toContainText('범위 밖');
    for (let i = 0; i < 2; i++) await page.clock.fastForward(275);
    await expect(page.locator('.elites')).toContainText('야생견 · 반격 기회');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('f');
    await page.clock.fastForward(300);
    await page.clock.fastForward(200);
    await expect(page.locator('aside')).toContainText('HP 32 / 32');
    await expect(page.getByText(/야생견 · 8 피해/)).toBeVisible();
  });
}
