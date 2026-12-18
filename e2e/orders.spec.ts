import { beforeWave } from '../tests/fixtures/heartWave.ts';
import { shieldLine } from '../tests/fixtures/shieldLine.ts';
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

/** 주어진 상하각과 언어로 무음 연습 저장을 재개해 가상 시계에서 시작한다. */
async function resume(page: Page, state: ExperimentalClockState, pitch = 0, en = false, yaw = 0) {
  await page.addInitScript(/** 훈련 장면과 동작 감소·무음 설정을 브라우저에 넣는다. */ ({ save, options }) => {
    localStorage.setItem('gulmasil:adventure:save:v1:practice', save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(state, yaw, pitch), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=practice' + (en ? '&lang=en' : ''));
  await page.getByText(en ? 'Save practice' : '연습 저장', { exact: true }).waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
}

for (const [scenario, goal] of [['practice_04', '북쪽 인장 찾기'], ['practice_10', '심연의 수호자 처치']] as const) {
  test(`${scenario}의 남문에서 출발할 때는 잠긴 계단보다 전장 목표를 먼저 안내한다`,
    /** 남문 출발 안내가 잠긴 계단보다 각 전장의 선행 목표를 가리켜야 한다. */
    async ({ page }) => {
      await resume(page, startAdventure(createNewRun('route-1', pack, undefined, scenario, 'orc'), pack));
      await expect(page.locator('footer p')).toContainText(goal);
    });
}

for (const en of [false, true]) test((en ? 'en ' : 'ko ') + '심장에서 마력원을 회수한 뒤 남문까지 돌아와야 탈출한다',
  /** 한국어와 영어로 마력원 회수와 남문 귀환, 실제 탈출을 구분한다. */
  async ({ page }) => {
    const { initial, inputs } = travel({ route: 'practice_10', classId: 'goblin_archer', seed: 'route-1', aim: 'body' }, pack);
    const pickup = inputs.findIndex(
      /** 마력원을 줍는 첫 입력의 위치를 찾는다. */
      input => input.command === 'submit' && input.intent.kind === 'pickup');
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

test('무음·동작 감소에서도 사선과 지면 위험을 구분하고 전진해 마법진을 벗어난다',
  /** 사선과 바닥 예고를 구별해 앞으로 움직이면 무음에서도 피해를 피할 수 있어야 한다. */
  async ({ page }) => {
    const { game } = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'goblin_archer'), pack, 29);
    const floor = game.floors[0];
    if (!floor) throw new Error('중정 누락');
    const enemies = ([['captain', 12, 20], ['bow', 10, 21], ['scout', 13, 21], ['hex', 14, 20]] as const)
      .map(/** 지정한 계급과 좌표로 예고가 겹칠 경비를 배치한다. */ ([rank, x, y]) => sentry(pack, rank, { x, y }, rank, 'test'));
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

test('성문에서 전진하다 관통 사격 한 번으로 세 척후를 쓰러뜨린다',
  /** 성문을 전진하며 한 번의 관통 사격으로 척후 셋을 처치하는지 확인한다. */
  async ({ page }) => {
    const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_01', 'goblin_archer'), pack);
    await resume(page, initial);
    await page.keyboard.down('w');
    await page.clock.fastForward(350);
    await page.keyboard.up('w');
    await page.keyboard.press('z');
    await page.clock.fastForward(350);
    await expect(page.locator('footer p')).toContainText('척후 졸개 · 11 피해 · 거리 감쇠 · 처치 완료 외 2명');
    await expect(page.locator('.vitals')).toContainText('HP 24 / 24');
  });

test('광산에서 근접·사격·균열의 예고를 함께 읽고 남쪽으로 빠진다',
  /** 광산의 세 예고를 함께 확인하고 남쪽 이탈 후 체력을 대조한다. */
  async ({ page }) => {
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

test('무음 중정에서 철퇴로 방패병을 밀면 준비 중인 공격이 끊긴다', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 480 });
  await resume(page, shieldLine('warrior'));
  await page.clock.fastForward(330);
  await page.clock.fastForward(330);
  await expect(page.locator('.warning')).toContainText('내려찍기');
  await page.keyboard.press('f');
  await page.clock.fastForward(390);
  await expect(page.locator('footer p')).toContainText('준비 중단 · 밀침');
  await expect(page.locator('.warning')).toHaveCount(0);
  await page.clock.fastForward(350);
  await page.clock.fastForward(400);
  await expect(page.locator('.vitals')).toContainText('HP 32 / 32');
});

test('내려찍기 60ms 전 명중은 버팀과 남은 위협을 동시에 표시한다',
  /** 무음·동작 감소에서 피해 확인이 다음 피격 경고를 덮지 않아야 한다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 450 });
    await resume(page, shieldLine('warrior'));
    for (const ms of [330, 330, 320]) await page.clock.fastForward(ms);
    await page.keyboard.press('f');
    await page.clock.fastForward(360);
    await expect(page.locator('footer p')).toContainText('8 피해 · 버팀');
    await expect(page.locator('.warning')).toContainText('내려찍기');
    await page.clock.fastForward(60);
    await expect(page.locator('.vitals')).toContainText('HP 31 / 32');
  });

test('안쪽 초소로 다가가 물러나면 다치기 전에 척후와 사수의 이름이 모두 보인다', async ({ page }) => {
  const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'warrior'), pack);
  await resume(page, start, -.11);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.down('w');
  for (let i = 0; i < 7; i++) await page.clock.fastForward(300);
  await page.keyboard.up('w');
  await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 5; i++) await page.clock.fastForward(340);
  await page.keyboard.down('s');
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await page.keyboard.up('s');
  await expect(page.locator('.vitals')).toContainText('HP 32 / 32');
  await expect(page.getByText('오인 사격 · 수비대 사수 → 척후 졸개 −3 HP')).toBeVisible();
  await expect(page.getByText(/척후 졸개 · 보복 → 수비대 사수/)).toBeVisible();
});

for (const rules of [47, 48] as const) test('규칙 ' + rules + ' 무음·동작 감소에서 중정 오인 사격과 사수 식별을 구분한다', async ({ page }) => {
  const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'warrior'), pack, rules);
  const ready = replayClock(start, [{ command: 'steer', at: 0, yaw: .55 },
    { command: 'steer', at: 3000, yaw: null }, { command: 'advance', at: 5900 }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  await resume(page, ready.state);
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  const source = rules === 47 ? '수비대 사수' : '?';
  await expect(page.getByText('오인 사격 · ' + source + ' → 척후 졸개 −3 HP')).toBeVisible();
  if (rules === 48) {
    await expect(page.getByText(/척후 졸개 · 보복 → \?/)).toBeVisible();
    for (let i = 0; i < 13; i++) await page.clock.fastForward(300);
    await expect(page.getByText(/보복 →/)).toHaveCount(0);
    await expect(page.getByText(/수비대 사수 · 사격/)).toBeVisible();
  }
});

for (const en of [false, true]) test((en ? 'en ' : 'ko ') + '무음 심장에서 고정된 사선을 피하고 매 발 다시 조준하는 경고를 읽는다',
  async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 540 });
    await resume(page, startAdventure(createNewRun('court-1', pack, undefined, 'practice_10', 'ranger'), pack), -.1, en);
    const warning = page.locator('.warning');
    /** 화면을 갱신하면서 논리 시간을 200ms씩 보낸다. */
    const ticks = async (count: number) => {
      for (let i = 0; i < count; i++) await page.clock.fastForward(200);
    };
    await ticks(4);
    await expect(warning).toContainText(en ? '↑ Fan · Aiming' : '↑ 부채꼴 · 조준 중');
    await ticks(3);
    await expect(warning).toContainText(en ? 'Locked · Find a gap' : '고정 · 틈으로');
    await page.keyboard.down('d');
    await ticks(2);
    await page.keyboard.up('d');
    await expect(warning).toContainText(en ? 'Locked · Clear' : '고정 · 사선 밖');
    await ticks(10);
    await expect(page.locator('.vitals')).toContainText('HP 24 / 24');
    await expect(warning).toContainText(en ? 'Burst 1/3 · Aiming' : '연속 사격 1/3 · 조준 중');
    await ticks(2);
    await expect(warning).toContainText(en ? 'Locked · Sidestep' : '고정 · 옆으로');
    await ticks(2);
    await expect(warning).toContainText(en ? 'Burst 2/3 · Aiming' : '연속 사격 2/3 · 조준 중');
    await expect(warning).toContainText(en ? 'Barrage · Sidestep' : '탄막 · 옆으로');
  });

test('심장에서 보병 뒤로 이동해 보복 중 물약을 마시고 다시 나를 겨누는 부채꼴을 본다', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  const state = beforeWave(pack);
  await resume(page, state, state.gaze?.pitch, false, state.gaze?.yaw);
  await page.clock.fastForward(100);
  await page.keyboard.press('q');
  await page.clock.fastForward(50);
  await page.keyboard.down('d');
  await page.clock.fastForward(350);
  await page.keyboard.up('d');
  for (let i = 0; i < 10; i++) await page.clock.fastForward(250);
  await expect(page.getByText(/회랑 보병 · 보복 → 심연의 수호자/)).toBeVisible();
  await expect(page.getByText(/심연의 수호자 · 보복 → 회랑 보병/)).toBeVisible();
  await expect(page.locator('.vitals')).toContainText('HP 16 / 24');
  await page.keyboard.press('1');
  for (let i = 0; i < 4; i++) await page.clock.fastForward(250);
  await expect(page.locator('.vitals')).toContainText('HP 24 / 24');
  for (let i = 0; i < 9; i++) await page.clock.fastForward(250);
  await expect(page.getByText(/보복 →/)).toHaveCount(0);
  await expect(page.locator('.warning')).toContainText('부채꼴 · 조준 중');
});
