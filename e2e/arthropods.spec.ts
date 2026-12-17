import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

for (const scenario of ['golden_abyss', 'forgotten_kingdom']) {
  test(scenario + ' 작은 무음 화면에서 거미줄과 돌진을 구별한다', async ({ page }) => {
    const pack = getNodeContentPack();
    const start = startAdventure(createNewRun('shell-0', pack, undefined, scenario, 'warrior'), pack);
    await page.setViewportSize({ width: 800, height: 480 });
    await page.addInitScript(({ save, options }) => {
      localStorage.setItem('gulmasil:adventure:save:v1', save);
      localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
    }, { save: encodeAdventure(start), options: { ...defaults(true), volume: 0 } });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&resume=1&lang=ko');
    await page.getByText('저장된 모험 · 일시 정지').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 4; i++) await page.clock.fastForward(275);
    const web = scenario === 'golden_abyss';
    await expect(page.locator('.warning')).toContainText(web ? '거미줄 · 원 밖으로' : '돌진 · 옆으로');
    if (!web) await page.keyboard.down('d');
    await page.clock.fastForward(300);
    if (!web) await page.keyboard.up('d');
    for (let i = 0; i < 4; i++) await page.clock.fastForward(250);
    await expect(page.locator('.elites')).toContainText(web ? '거미줄 · 이동 감속' : '철갑충 · 반격 기회');
    await expect(page.locator('aside')).toContainText('HP 32 / 32');
  });
}
