import { allowShortScenarios } from './shortScenario.ts';
import { expect, test, type Page } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

test.beforeEach(allowShortScenarios);

const pack = getNodeContentPack();
const saveKey = 'gulmasil:adventure:save:v1';
test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 저장 전용');

/** 잠행 검사에 쓸 시련이나 중정 상태를 원본과 비교할 수 있도록 정지 복원한다. */
async function enter(page: Page, court = false, yaw?: number, rules?: 36 | 50) {
  const state = court ? startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'orc'), pack, rules)
    : startAdventure(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', 'ranger'), pack, 82);
  await page.addInitScript(/** 해당 모드 저장과 무음 설정을 동시에 설치한다. */ ({ save, key, options }) => {
    localStorage.setItem(key, save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { save: encodeAdventure(state, yaw), key: saveKey + (court ? ':practice' : ''), options: { ...defaults(true), volume: 0 } });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=' + (court ? 'practice' : '1'));
  await page.getByText('저장된 모험 · 일시 정지').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  return state;
}

test('W 이동 도중 양쪽 Shift를 전환한 결과가 같은 시각 공개 입력과 일치한다',
  /** 전진 중 두 Shift 키를 교대해 사용하고 동일 시각의 재생 상태·사건과 비교한다. */
  async ({ page }) => {
    const start = await enter(page);
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    await page.clock.fastForward(300);
    await page.keyboard.down('ShiftLeft');
    await expect(page.locator('.sneaking')).toHaveText('잠행 중');
    await page.keyboard.down('ShiftRight');
    await page.keyboard.up('ShiftLeft');
    await page.clock.fastForward(300);
    await expect(page.locator('.sneaking')).toHaveText('잠행 중');
    await expect(page.locator('.awareness')).toContainText('경계');
    await page.keyboard.up('ShiftRight');
    await page.clock.fastForward(200);
    await expect(page.locator('.sneaking')).toHaveCount(0);
    await expect(page.locator('.awareness')).toContainText('추격');
    await page.keyboard.press('p');
    await page.keyboard.up('w');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    const raw = await page.evaluate(/** 잠행 입력 후 해당 모험 키의 저장을 읽는다. */ key => localStorage.getItem(key), saveKey);
    const actual = decodeAdventure(raw ?? '', pack)?.state;
    const run = replayClock(start, [
      { command: 'steer', at: 0, yaw: 0 },
      { command: 'steer', at: 300, yaw: 0, sneak: true },
      { command: 'steer', at: 600, yaw: 0 },
      { command: 'pause', at: 800 },
    ], pack);
    if (!actual || !run.ok) throw new Error('잠행 복원 실패');
    expect(actual.timeMs).toBe(run.state.timeMs);
    expect(actual.position).toEqual(run.state.position);
    expect(actual.enemies).toEqual(run.state.enemies);
    expect(actual.publicEvents).toEqual(run.state.publicEvents);
  });

test('규칙 36 중정에서 잠행으로 물러날 때 보이는 적의 추격과 경계 인원을 구분한다',
  /** 규칙 36의 중정에서 잠행으로 후퇴할 때 경계와 추격 표시를 구분한다. */
  async ({ page }) => {
    // 5.45초, 6초, 7.8초의 경계·추격 전환을 유지한다.
    await page.setViewportSize({ width: 800, height: 540 });
    await enter(page, true, 0.55, 36);
    await page.keyboard.press('p');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('w');
    const marker = page.locator('.awareness');
    for (let i = 0; i < 12; i++) await page.clock.fastForward(450);
    await page.clock.fastForward(50);
    await expect(marker).toContainText('경계 4명');
    await page.keyboard.up('w');
    await page.keyboard.down('s');
    await page.clock.fastForward(300);
    await page.clock.fastForward(250);
    // 앞줄에 완전히 가려진 넷째 경비는 현재 반응 대신 마지막 목격으로만 남는다.
    await expect(marker).toContainText('추격 1명 · 경계 2명');
    await expect(page.locator('[data-sighting=memory]')).toHaveCount(1);
    for (let i = 0; i < 4; i++) await page.clock.fastForward(450);
    await expect(marker).toHaveText(/척후 졸개 · 추격$/);
  });

test('잠행 키 변경, 공격·착지 후 재진입과 창·포커스 상실 뒤 누름 해제를 구분한다',
  /** 재배정 후 착지·공격과 창 전환·초점 상실에 따른 잠행 복귀 및 해제를 비교한다. */
  async ({ page }) => {
    await enter(page, true);
    await page.getByText('도움말·설정').click();
    const key = page.getByLabel('잠행', { exact: true });
    await expect(key.locator('option[value="KeyW"]')).toBeDisabled();
    await key.selectOption('KeyB');
    await expect(page.getByLabel('점프', { exact: true }).locator('option[value="KeyB"]')).toBeDisabled();
    await page.getByRole('button', { name: '적용' }).click();
    await page.keyboard.press('p');
    const marker = page.locator('.sneaking');
    await page.keyboard.down('Shift');
    await expect(marker).toHaveCount(0);
    await page.keyboard.up('Shift');
    await page.keyboard.down('b');
    await page.keyboard.press('Space');
    await expect(marker).toHaveText('잠행 중단');
    for (let i = 0; i < 3; i++) await page.clock.fastForward(300);
    await expect(marker).toHaveText('잠행 중');
    await page.keyboard.press('q');
    await expect(marker).toHaveText('잠행 중단');
    for (let i = 0; i < 4; i++) await page.clock.fastForward(250);
    await expect(marker).toHaveText('잠행 중');
    await page.keyboard.press('k');
    await page.keyboard.press('i');
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    await expect(marker).toHaveCount(0);
    await page.keyboard.up('b');
    await page.keyboard.down('b');
    await expect(marker).toHaveText('잠행 중');
    await page.evaluate(/** 잠행 키를 누른 채 창의 초점 상실을 알린다. */ () => window.dispatchEvent(new Event('blur')));
    await expect(page.getByText('포커스 이탈')).toBeVisible();
    await page.keyboard.press('p');
    await expect(marker).toHaveCount(0);
    await page.keyboard.up('b');
  });

// 안쪽 사수가 가린 적은 마지막 목격으로 남고, 거리를 좁힌 사수는 척후와 함께 추격한다.
for (const [post, rules, visible, chasing] of [['이전', 50, 3, 1], ['현재', undefined, 2, 2]] as const) {
  test(post + ' 중정의 밟지 않은 적 칸을 목격하고 뒤돌아 정지해도 마지막 좌표만 남긴다',
    /** 직접 밟지 않은 적 칸을 보고 돌아섰을 때 탐색 기억과 목격 표식을 구분한다. */
    async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 540 });
      await enter(page, true, .55, rules);
      await page.keyboard.press('p');
      await page.keyboard.down('Shift');
      await page.keyboard.down('w');
      for (let i = 0; i < 8; i++) await page.clock.fastForward(400);
      await page.keyboard.up('w');
      const map = page.locator('.mini svg');
      const current = map.locator('[data-sighting=current]');
      const memory = map.locator('[data-sighting=memory]');
      await expect(current).toHaveCount(visible);
      await expect(memory).toHaveCount(3 - visible);
      await expect(map.locator('rect[x="54"][y="53"]')).toHaveCount(0);
      /** 오른쪽 방향키 네 번으로 반대편을 바라본다. */
      const turn = async () => {
        for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
      };
      await turn();
      await expect(current).toHaveCount(0);
      await expect(memory).toHaveCount(3);
      /** 목격 기억의 지도 좌표를 정지 전후로 비교할 수 있게 읽는다. */
      const positions = () => memory.evaluateAll(
        /** 화면에 남은 기억 표식 전부를 한 번에 조회한다. */
        nodes => nodes.map(
          /** 각 SVG 표식의 중심 좌표만 추출한다. */
          n => [n.getAttribute('cx'), n.getAttribute('cy')]));
      const last = await positions();
      await page.keyboard.press('p');
      await page.clock.fastForward(6000);
      expect(await positions()).toEqual(last);
      await page.keyboard.press('p');
      await turn();
      await expect(memory).toHaveCount(3 - visible);
      await expect(current).toHaveCount(visible);
      await turn();
      for (let i = 0; i < 5; i++) await page.clock.fastForward(400);
      expect(await positions()).toEqual(last);
      await expect(page.locator('.awareness')).toHaveCount(0);
      expect(Number(await memory.first().getAttribute('opacity'))).toBeLessThan(.9);
      for (let i = 0; i < 8; i++) await page.clock.fastForward(400);
      await expect(memory).toHaveCount(0);
    });

  test(post + ' 중정에서 시선을 돌리는 의심부터 고도 경계와 추격까지 실제 목격과 함께 읽는다',
    /** 경비가 돌아보고 경계하다 추격하는 과정을 현재 목격 표식과 대조한다. */
    async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 540 });
      await enter(page, true, .55, rules);
      await page.keyboard.press('p');
      await page.keyboard.down('Shift');
      await page.keyboard.down('w');
      const marker = page.locator('.awareness');
      for (let i = 0; i < 10; i++) await page.clock.fastForward(400);
      await expect(marker).toContainText('의심');
      for (let i = 0; i < 3; i++) await page.clock.fastForward(400);
      await page.clock.fastForward(250);
      await expect(marker).toContainText('경계');
      await page.keyboard.up('w');
      await page.keyboard.down('s');
      for (let i = 0; i < 3; i++) await page.clock.fastForward(350);
      await expect(marker).toContainText('고도 경계');
      await page.clock.fastForward(300);
      await expect(marker).toContainText('추격 ' + chasing + '명');
      await expect(page.locator('.mini title', { hasText: '추격' })).toHaveCount(chasing);
      const orders = page.locator('.elites');
      if (rules === 50) await expect(orders).toContainText('붉은 깃 대장');
      else {
        await expect(marker).toContainText('수비대 사수');
        await expect(orders).not.toContainText('붉은 깃 대장');
      }
      await page.keyboard.up('s');
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
      await expect(orders).not.toContainText('붉은 깃 대장');
      await expect(marker).toHaveCount(0);
    });
}
