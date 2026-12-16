import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { sentry } from '../src/application/court.ts';
import { createExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

test('무음·동작 감소에서도 사선과 지면 위험을 구분하고 전진해 마법진을 벗어난다', async ({ page }) => {
  test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 연습 저장');
  const pack = getNodeContentPack();
  const { game } = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'goblin_archer'), pack);
  const floor = game.floors[0];
  if (!floor) throw new Error('중정 누락');
  const enemies = ([['captain', 12, 20], ['bow', 10, 21], ['scout', 13, 21], ['hex', 14, 20]] as const)
    .map(([rank, x, y]) => sentry(pack, rank, { x, y }, rank, 'test'));
  const initial = createExperimentalClock({ ...game, floors: [{ ...floor, enemies }] });
  const ready = replayClock(initial, [{ command: 'advance', at: 1200 }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(ready.state, 0, -.18), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice');
  await page.getByText('연습 저장', { exact: true }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.clock.fastForward(60);
  const warning = page.locator('.warning');
  await expect(warning).toContainText('사격 · 옆으로');
  await expect(warning).toContainText('균열 · 원 밖으로');
  await expect(page.locator('.elites')).toContainText('측면 준비');
  await page.keyboard.down('w');
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await expect(warning).not.toContainText('⚠ 위험');
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await expect(warning).toContainText('내려찍기 · 뒤로');
  await expect(warning).not.toContainText('균열');
  await page.clock.fastForward(400);
  await page.clock.fastForward(400);
  await page.keyboard.up('w');
  await expect(page.locator('.vitals')).toContainText('HP 24 / 24');
});
