import { expect, test, type Page } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { fortDoor, mageDoor, swordDoor } from '../tools/stroll/masters.ts';

/** 정식 팩에서 입력만으로 만든 연습 저장을 작은 무음 화면으로 재개한다. */
async function resume(page: Page, scenario: string, inputs: Parameters<typeof replayClock>[1], hero = 'warrior') {
  const pack = getNodeContentPack();
  const initial = startAdventure(createNewRun('duel-1', pack, undefined, scenario, hero), pack);
  const result = replayClock(initial, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  await page.setViewportSize({ width: 800, height: 480 });
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(result.state), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice&lang=ko');
  await page.getByText('저장된 모험 · 일시 정지').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
}

test('검사를 한 걸음 옆으로 흘리고 방향키로 돌아서 납도 중 두 번 벤다', async ({ page }) => {
  await resume(page, 'practice_03', swordDoor);
  await page.clock.fastForward(300);
  await expect(page.locator('.warning')).toContainText(/위험 ↑ 백철 검사 · 발도 · 옆으로/);
  await page.keyboard.down('a');
  await page.clock.fastForward(300);
  await page.keyboard.up('a');
  await expect(page.locator('.warning')).toContainText('범위 밖');
  await page.clock.fastForward(200);
  await page.clock.fastForward(300);
  await expect(page.locator('.elites')).toContainText(/↘ 백철 검사 · 납도.*반격 기회/);
  for (let i = 0; i < 3; i++) {
    if (i) await page.clock.fastForward(200);
    await page.keyboard.press('ArrowRight');
  }
  await page.keyboard.down('w');
  await page.clock.fastForward(400);
  await page.keyboard.up('w');
  await page.keyboard.press('ArrowRight');
  await page.clock.fastForward(50);
  await page.keyboard.down('q');
  await page.clock.fastForward(400);
  await expect(page.locator('.elites')).toContainText(/↑ 백철 검사 10\/20 · 납도/);
  for (let i = 0; i < 3; i++) await page.clock.fastForward(300);
  await page.keyboard.up('q');
  await expect(page.locator('footer p')).toContainText('처치');
  await expect(page.locator('aside')).toContainText('HP 32 / 32');
});

test('청옥 장벽 차단과 마지막 조준을 무음으로 확인하고 장벽이 내려간 뒤 사격한다', async ({ page }) => {
  await resume(page, 'practice_06', mageDoor, 'ranger');
  const walk = async (key: string, ms: number) => {
    await page.keyboard.down(key);
    await page.clock.fastForward(ms / 2);
    await page.clock.fastForward(ms / 2);
    await page.keyboard.up(key);
  };
  await page.keyboard.press('q');
  await page.clock.fastForward(250);
  await expect(page.locator('footer p')).toContainText('청옥 마법사 · 장벽 차단');
  await expect(page.locator('.elites')).toContainText(/24\/24 · 무적 장벽 · 4발 남음/);
  await walk('a', 300);
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await walk('d', 600);
  await page.clock.fastForward(300);
  await walk('a', 600);
  await page.clock.fastForward(300);
  await expect(page.locator('.warning')).toContainText('마법탄 4/4 · 고정');
  await expect(page.locator('.elites')).toContainText('무적 장벽 · 1발 남음');
  await walk('d', 300);
  await page.clock.fastForward(200);
  await expect(page.locator('.elites')).toContainText(/24\/24 · 탈진.*반격 기회/);
  await page.keyboard.down('q');
  await page.clock.fastForward(100);
  // 규칙 88: 사냥꾼 이동 직후(600ms 이내) 정밀 사격 보너스(+15%, 9 -> 10 피해)
  await expect(page.locator('footer p')).toContainText('청옥 마법사 · 10 피해');
  for (let i = 0; i < 6; i++) await page.clock.fastForward(300);
  await page.keyboard.up('q');
  await expect(page.locator('footer p')).toContainText('처치');
  await expect(page.locator('aside')).toContainText('HP 23 / 24');
});

test('먼 장궁을 보고 휴식을 멈추고 첫 기둥을 돌아 재장전 중에 단궁으로 반격한다', async ({ page }) => {
  await resume(page, 'practice_09', fortDoor, 'ranger');
  const warning = page.locator('.warning');
  await expect(warning).toContainText('↑ 장궁 · 조준 중 · 엄폐');
  await expect(page.getByText(/금시위 신궁/)).toHaveCount(0);
  await page.keyboard.press('r');
  await expect(page.getByText('원거리 교전 중')).toBeVisible();
  await page.keyboard.press('p');
  for (let i = 0; i < 4; i++) await page.clock.fastForward(350);
  await expect(warning).toContainText('고정 · 옆으로');
  await page.keyboard.down('a');
  await page.clock.fastForward(150);
  await expect(warning).toContainText('고정 · 사선 밖');
  await page.clock.fastForward(150);
  await page.keyboard.up('a');
  await page.clock.fastForward(350);
  await expect(warning).toHaveCount(0);
  await page.keyboard.down('a');
  await page.clock.fastForward(300);
  await page.keyboard.up('a');
  await page.keyboard.down('w');
  for (let i = 0; i < 4; i++) await page.clock.fastForward(300);
  await page.keyboard.up('w');
  await page.keyboard.down('d');
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await page.keyboard.up('d');
  await expect(page.locator('.elites')).toContainText(/금시위 신궁 20\/20 · 재장전.*반격 기회/);
  await page.keyboard.down('q');
  for (let i = 0; i < 5; i++) await page.clock.fastForward(350);
  await page.keyboard.up('q');
  await expect(page.locator('footer p')).toContainText('처치');
  await expect(page.locator('aside')).toContainText('HP 21 / 24');
});
