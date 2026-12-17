import { expect, test, type Page } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { sentry } from '../src/application/court.ts';
import { createExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { travel } from '../tools/stroll/travel.ts';

test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 연습 저장');
const pack = getNodeContentPack();

async function resume(page: Page, state: ExperimentalClockState, pitch = 0, en = false) {
  await page.addInitScript(({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(state, 0, pitch), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice' + (en ? '&lang=en' : ''));
  await page.getByText(en ? 'Save practice' : '연습 저장', { exact: true }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
}

for (const [scenario, goal] of [['practice_04', '북쪽 인장 찾기'], ['practice_10', '심연의 수호자 처치']] as const) {
  test(`${scenario}의 남문에서 출발할 때는 잠긴 계단보다 전장 목표를 먼저 안내한다`, async ({ page }) => {
    await resume(page, startAdventure(createNewRun('route-1', pack, undefined, scenario, 'orc'), pack));
    await expect(page.locator('footer p')).toContainText(goal);
  });
}

for (const en of [false, true]) test((en ? 'en ' : 'ko ') + '심장에서 마력원을 회수한 뒤 남문까지 돌아와야 탈출한다', async ({ page }) => {
  const { initial, inputs } = travel({ route: 'practice_10', classId: 'goblin_archer', seed: 'route-1', aim: 'body' }, pack);
  const pickup = inputs.findIndex(input => input.command === 'submit' && input.intent.kind === 'pickup');
  if (pickup < 0) throw new Error('마력원 미도달');
  const source = replayClock(initial, inputs.slice(0, pickup), pack);
  if (!source.ok) throw new Error(source.reason);
  await resume(page, source.state, 0, en);
  const prompt = page.locator('footer p');
  await expect(prompt).toContainText(en ? 'E Recover Power core' : 'E 마력원 회수');
  await page.keyboard.press('e');
  await page.clock.fastForward(100);
  await expect(prompt).toContainText(en ? 'Escape south with the power core' : '마력원을 들고 남쪽 입구로 탈출');
  await page.keyboard.down('s');
  for (let i = 0; i < 15; i++) await page.clock.fastForward(300);
  await page.keyboard.up('s');
  await expect(prompt).toContainText(en ? 'E Escape south' : 'E 남문으로 탈출');
  await page.keyboard.press('e');
  await page.clock.fastForward(100);
  await expect(page.getByRole('heading', { name: en ? 'Practice · Escaped' : '연습 · 탈출 성공' })).toBeVisible();
});

test('무음·동작 감소에서도 사선과 지면 위험을 구분하고 전진해 마법진을 벗어난다', async ({ page }) => {
  const { game } = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'goblin_archer'), pack, 29);
  const floor = game.floors[0];
  if (!floor) throw new Error('중정 누락');
  const enemies = ([['captain', 12, 20], ['bow', 10, 21], ['scout', 13, 21], ['hex', 14, 20]] as const)
    .map(([rank, x, y]) => sentry(pack, rank, { x, y }, rank, 'test'));
  const initial = createExperimentalClock({ ...game, floors: [{ ...floor, enemies }] });
  const ready = replayClock(initial, [{ command: 'advance', at: 1200 }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  await resume(page, ready.state, -.18);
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

test('성문에서 전진하다 관통 사격 한 번으로 세 척후를 쓰러뜨린다', async ({ page }) => {
  const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_01', 'goblin_archer'), pack);
  await resume(page, initial);
  await page.keyboard.down('w');
  await page.clock.fastForward(350);
  await page.keyboard.up('w');
  await page.keyboard.press('z');
  await page.clock.fastForward(350);
  await expect(page.locator('footer p')).toContainText('척후 졸개 · 11 피해 · 처치 완료 외 2명');
  await expect(page.locator('.vitals')).toContainText('HP 24 / 24');
});

test('광산에서 근접·사격·균열의 예고를 함께 읽고 남쪽으로 빠진다', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_05', 'orc'), pack);
  const pit = replayClock(initial, [{ command: 'steer', at: 0, yaw: 0 }, { command: 'steer', at: 4200, yaw: null }], pack);
  if (!pit.ok) throw new Error(pit.reason);
  await resume(page, pit.state);
  await page.clock.fastForward(30);
  const alarm = page.locator('.warning');
  await expect(alarm).toHaveText(/위험.*↖.*뒤로.*→.*옆으로.*균열.*원 밖으로/);
  await expect(page.locator('.vitals')).toContainText('HP 30 / 32');
  await page.keyboard.down('s');
  for (let i = 0; i < 4; i++) await page.clock.fastForward(400);
  await page.keyboard.up('s');
  await expect(alarm).toHaveCount(0);
  await expect(page.locator('.vitals')).toContainText('HP 30 / 32');
});
