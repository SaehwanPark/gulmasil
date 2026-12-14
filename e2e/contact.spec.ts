import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { defaults } from '../src/adventure/options.ts';

test.use({ channel: 'chromium' });

test('즉발 사격 직후 HP를 갱신하고 이동 중에도 피해를 읽을 수 있다', async ({ page }) => {
  test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 팩의 연습 저장');
  const pack = getNodeContentPack();
  const initial = startAdventure(createNewRun('battle-1', pack, undefined, 'practice_10', 'goblin_archer'), pack);
  const walk = replayClock(initial, [{ command: 'steer', yaw: 0, at: 0 }, { command: 'steer', yaw: null, at: 1250 }], pack);
  if (!walk.ok) throw new Error(walk.reason);
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(walk.state, -.31, -.06), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice');
  await page.getByText('연습 저장', { exact: true }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.locator('canvas').click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.tagName)).toBe('CANVAS');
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
