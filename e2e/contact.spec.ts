import { expect, test, type Page } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { defaults } from '../src/adventure/options.ts';

test.use({ channel: 'chromium' });

async function enter(page: Page, gallery: boolean) {
  test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 팩의 연습 저장');
  const pack = getNodeContentPack();
  const scenario = gallery ? 'practice_08' : 'practice_10';
  const initial = startAdventure(createNewRun('battle-1', pack, undefined, scenario, 'goblin_archer'), pack, gallery ? undefined : 24);
  const walk = replayClock(initial, [{ command: 'steer', yaw: 0, at: 0 }, { command: 'steer', yaw: null, at: gallery ? 650 : 1250 }], pack);
  if (!walk.ok) throw new Error(walk.reason);
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(walk.state, gallery ? 0 : -.31, gallery ? 0 : -.06), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice');
  await page.getByText('연습 저장', { exact: true }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.locator('canvas').click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.tagName)).toBe('CANVAS');
}

test('규칙 24 저장은 즉발 사격 직후 HP를 갱신하고 이동 중에도 피해를 읽을 수 있다', async ({ page }) => {
  await enter(page, false);
  await page.clock.fastForward(200);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.combat-target')).toContainText('HP 31/39');
  await page.keyboard.down('w');
  await page.clock.fastForward(400);
  await expect(page.locator('footer p')).toContainText('8 피해');
  await page.keyboard.up('w');
  await page.clock.fastForward(350);
  await expect(page.locator('footer p')).not.toContainText('8 피해');
});

test('무음 회랑에서 수평 사격 후 위로 조준하고 지면으로 돌아와 급강하를 피한다', async ({ page }) => {
  await enter(page, true);
  await page.clock.fastForward(100);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('footer p')).toContainText('빗나감');
  await expect(page.locator('.elites')).toContainText('↑ 급강하 망령 · 공중 ↑');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
  for (let i = 0; i < 3; i++) await page.clock.fastForward(300);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.boss')).toContainText('128/136');
  await expect(page.locator('footer p')).toContainText('8 피해');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.down('w');
  await page.clock.fastForward(350);
  await page.clock.fastForward(350);
  await page.keyboard.up('w');
  await page.clock.fastForward(250);
  await page.clock.fastForward(250);
  await expect(page.locator('.warning')).toHaveText(/위험.*급강하.*반격.*0\.9초/);
  await page.keyboard.down('s');
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await page.keyboard.up('s');
  await page.clock.fastForward(400);
  await expect(page.locator('.elites')).toContainText('착지 회복');
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.boss')).toContainText('120/136');
  await expect(page.locator('body')).toContainText('HP 24 / 24');
});
