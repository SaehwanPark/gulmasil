import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

test('무음·동작 감소로 등 뒤의 강하를 피한 뒤 반격 방향을 찾는다', async ({ page }) => {
  const pack = getNodeContentPack();
  const state = startAdventure(createNewRun('wing-1', pack, undefined, 'practice_09', 'warrior'), pack);
  await page.setViewportSize({ width: 800, height: 480 });
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(state, Math.PI, 0), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice&lang=ko');
  await page.getByText('저장된 모험 · 일시 정지').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  for (let i = 0; i < 5; i++) await page.clock.fastForward(290);
  await expect(page.locator('.warning')).toContainText(/[↓↘] · 강하 · 옆으로 피하고 반격/);
  await page.keyboard.down('a');
  await page.clock.fastForward(210);
  await page.clock.fastForward(200);
  await page.keyboard.up('a');
  await page.clock.fastForward(250);
  await expect(page.locator('.elites')).toContainText(/↗ 거대 까마귀.*반격 기회/);
  await expect(page.locator('aside')).toContainText('HP 32 / 32');
});

test('무음 중정에서 거미줄과 강하를 함께 읽고 연타가 끝난 뒤 반격한다', async ({ page }) => {
  const pack = getNodeContentPack();
  const state = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'warrior'), pack);
  await page.setViewportSize({ width: 800, height: 480 });
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(state, 0, -.2), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice&lang=ko');
  await page.getByText('저장된 모험 · 일시 정지').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.keyboard.down('w');
  for (let i = 0; i < 12; i++) await page.clock.fastForward(250);
  await page.keyboard.up('w');
  await page.clock.fastForward(200);
  await page.clock.fastForward(200);
  await expect(page.locator('.warning')).toContainText(/거미줄.*강하/);
  await page.keyboard.down('d');
  await page.clock.fastForward(225);
  await page.clock.fastForward(225);
  await page.keyboard.up('d');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 6; i++) await page.clock.fastForward(250);
  await expect(page.locator('.elites')).toContainText('날개 가고일 · 반격 기회');
  await page.keyboard.press('f');
  await page.clock.fastForward(250);
  await expect(page.locator('.elites')).not.toContainText('근접 불가');
  await page.clock.fastForward(200);
  await expect(page.locator('footer p')).toContainText('날개 가고일 · 11 피해');
  await expect(page.locator('aside')).toContainText('HP 32 / 32');
});
