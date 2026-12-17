import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { approach } from '../tools/stroll/wyvern.ts';

test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 원정 저장');

test('무음·동작 감소에서도 비룡의 불길을 벗어나 착지 때 반격하고 물기를 피한다', async ({ page }) => {
  const pack = getNodeContentPack();
  const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'warrior'), pack);
  const square = replayClock(start, approach, pack);
  if (!square.ok) throw new Error(square.reason);
  await page.setViewportSize({ width: 800, height: 480 });
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(square.state, 0, 0), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=1&lang=en');
  await page.getByText('Saved Adventure · Paused').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  const warning = page.locator('.warning');
  const phase = page.locator('.elites');
  // 입력·판독 시각은 그대로 맞추고, 사이 구간은 500ms 지연 정지보다 짧게 나눈다.
  const tick = async (ms: number) => {
    for (let left = ms; left > 0; left -= 300) await page.clock.fastForward(Math.min(left, 300));
  };
  await tick(1050);
  await expect(warning).toContainText('Fire breath');
  await expect(phase).toContainText('Gliding');
  await page.keyboard.down('d');
  await tick(450);
  await page.keyboard.up('d');
  await tick(800);
  await expect(warning).toContainText('Embers');
  await page.keyboard.down('w');
  await tick(750);
  await page.keyboard.up('w');
  await expect(phase).toContainText('Counter now');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('f');
  await tick(300);
  await expect(phase).toContainText('51/58');
  await tick(2700);
  await expect(warning).toContainText('Bite');
  await page.keyboard.down('d');
  await tick(700);
  await page.keyboard.up('d');
  await tick(300);
  await expect(phase).toContainText('Turning');
  await expect(page.getByText('HP 32 / 32')).toBeVisible();
});
