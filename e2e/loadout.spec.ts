import { allowShortScenarios } from './shortScenario.ts';
import { expect, test, type Page } from '@playwright/test';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { defaults, rebind } from '../src/adventure/options.ts';

test.beforeEach(allowShortScenarios);

test.use({ channel: 'chromium' });
const pack = getNodeContentPack();

/**
 * 정식 팩에 물약과 키 재배정을 준비하고 연습 또는 기본 모험을 정지 복원해 슬롯 키를 돌려준다.
 * @throws 초기 치유 물약이 없으면 중단한다.
 */
async function start(page: Page, practice: boolean, lowMana = false) {
  test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 저장 전용');
  const scenario = practice ? 'practice_02' : 'deep_gauntlet';
  const initial = startAdventure(createNewRun('court-1', pack, undefined, scenario, practice ? 'orc' : 'pyromancer'), pack);
  const { game } = initial;
  const potion = game.player.inventory.find(/** 예비 약과 현장 보급품의 원형을 고른다. */ i => i.defId === 'healing_potion');
  if (!potion) throw new Error('시작 물약 누락');
  const player = { ...game.player, ...(lowMana && { mana: 0 }), inventory: [...game.player.inventory, { ...potion, id: 'reserve' }] };
  const supply = { pos: { ...player.pos, y: player.pos.y - 2 }, item: { ...potion, id: 'supply' } };
  const floors = game.floors.map(
    /** 첫 층에만 플레이어 북쪽 두 칸의 보급품을 더한다. */
    (floor, i) => i ? floor : { ...floor, groundItems: [...floor.groundItems, supply] });
  const options = rebind({ ...defaults(true), volume: 0 }, 'KeyV', 'KeyJ');
  const key = 'gulmasil:adventure:save:v1' + (practice ? ':practice' : '');
  await page.addInitScript(/** 기존 저장을 유지하며 비어 있는 슬롯과 조작 설정을 준비한다. */ ({ key, save, options }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, save);
    localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
  }, { key, save: encodeAdventure({ ...initial, game: { ...game, player, floors } }), options });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&resume=' + (practice ? 'practice' : '1'));
  await page.getByText('저장된 모험 · 일시 정지').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  return key;
}

for (const practice of [false, true]) {
  test((practice ? '중정' : '시련') + ' 배정과 전투 후 물약 한 병만 소비하고 저장한다',
    /** 중정과 시련에서 배정 후 싸우고 저장해 물약 소모와 공격 기록을 검사한다. */
    async ({ page }) => {
      const key = await start(page, practice);
      const skill = practice ? '철벽 방어' : '비전 방벽';
      await page.keyboard.press('i');
      await page.getByLabel('4번 물약').selectOption({ label: '치유 물약' });
      await page.getByRole('button', { name: 'K 기술' }).click();
      await page.locator('.choices').getByRole('button', { name: skill }).click();
      await page.keyboard.press('j');
      await page.locator('.assign-grid button').first().click();
      await expect(page.locator('.assign-grid button').last()).toContainText(skill);
      await page.keyboard.press('Escape');
      await expect(page.getByText('탐험 시작')).toBeFocused();
      await expect(page.locator('header')).toContainText('0.0 s');
      await page.keyboard.press('p');
      await page.locator('canvas').click();
      await expect.poll(
        /** 클릭 뒤 포인터 잠금이 완료될 때까지 확인한다. */
        () => page.evaluate(
          /** 실제로 잠긴 요소의 태그를 조회한다. */
          () => document.pointerLockElement?.tagName)).toBe('CANVAS');
      await page.keyboard.down('w');
      await page.mouse.down();
      await page.clock.fastForward(350);
      await page.keyboard.up('w');
      await page.clock.fastForward(400);
      await page.mouse.up();
      await expect(page.locator('.quickbar button').last()).toContainText('J');
      await expect(page.locator('.quickbar button').last()).toContainText('대기');
      await page.keyboard.press('j');
      await expect(page.locator('.quickbar button').last()).toContainText('실패');
      await page.keyboard.down('1');
      await page.clock.fastForward(220);
      await page.keyboard.down('1');
      await page.clock.fastForward(350);
      await page.keyboard.up('1');
      const belt = page.getByRole('group', { name: '물약' }).getByRole('button');
      await expect(belt.first()).toContainText('소진');
      await expect(belt.last()).toContainText('1병');
      await page.keyboard.down('Shift');
      await page.keyboard.down('w');
      await page.clock.fastForward(400);
      await page.keyboard.up('w');
      await expect(page.locator('.sneaking')).toHaveText('잠행 중');
      await expect(belt.first()).toContainText('1병');
      await page.keyboard.press('p');
      await page.keyboard.up('Shift');
      await page.getByText(practice ? '연습 저장' : '모험 저장', { exact: true }).click();
      await expect(page.getByText(/저장 완료/)).toBeVisible();
      const save = await page.evaluate(/** 배정과 전투를 마친 해당 모드의 저장을 읽는다. */ key => localStorage.getItem(key), key);
      const state = decodeAdventure(save ?? '', pack)?.state;
      expect(state?.loadout.belt[0]?.itemId).toBe('supply');
      expect(state?.loadout.belt[3]?.itemId).toBe('reserve');
      expect(state?.loadout.bindings[0]).toEqual(state?.loadout.bindings[5]);
      expect(state?.game.player.inventory.filter(
        /** 남은 치유 물약을 인스턴스 수로 센다. */
        i => i.defId === 'healing_potion')).toHaveLength(2);
      expect(state?.combat?.filter(/** 준비 또는 판정 기록 중 공격이 있는 행을 센다. */ row => row.attack)).toHaveLength(1);
      await page.clock.resume();
      await page.reload();
      await page.getByText('저장된 모험 · 일시 정지').waitFor();
      await page.clock.pauseAt(new Date('2026-01-01T00:02:00Z'));
      await page.keyboard.press('p');
      await expect(page.locator('.sneaking')).toHaveCount(0);
      await expect(belt.first()).toContainText('1병');
      await expect(belt.last()).toContainText('1병');
      await expect(page.locator('.quickbar button').last()).toContainText(skill);
    });
}

test('조준 중 기술창으로 전환하면 시계를 멈추고 잠금과 미확정 조준을 해제한다',
  /** 미확정 조준에서 기술창으로 전환해 잠금·조준 해제와 정지를 확인한다. */
  async ({ page }) => {
    await start(page, false);
    await page.keyboard.press('p');
    await page.locator('canvas').click();
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('.casting')).toBeVisible();
    await page.keyboard.press('k');
    await expect(page.getByRole('dialog', { name: '기술' })).toBeVisible();
    await expect.poll(
      /** 기술창으로 전환해 포인터가 풀릴 때까지 확인한다. */
      () => page.evaluate(
        /** 문서에서 현재 포인터 잠금 대상을 읽는다. */
        () => document.pointerLockElement)).toBeNull();
    await page.keyboard.press('i');
    await page.getByRole('button', { name: '닫기 Esc' }).click();
    await page.clock.fastForward(400);
    await expect(page.locator('header')).toContainText('0.0 s');
    await page.keyboard.press('p');
    await expect(page.locator('.casting')).toHaveCount(0);
    await expect(page.locator('.combat-target')).toHaveCount(0);
  });

test('무음의 좁은 창에서도 전투 칸과 경고가 조준선을 가리지 않는다',
  /** 좁은 무음 화면에서 경고·전투 칸과 조준선의 겹침을 검사한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.addInitScript(
      /** 첫 화면을 열기 전에 무음 옵션을 설치한다. */
      options => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options)),
      { ...defaults(true), volume: 0 });
    await page.goto('/?mode=adventure&signals=guardian');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 12; i++) await page.clock.fastForward(400);
    await page.keyboard.down('Shift');
    await expect(page.locator('.sneaking')).toHaveText('잠행 중');
    await expect(page.locator('.awareness')).toContainText('추격');
    for (const [width, height] of [[320, 568], [390, 640], [568, 320], [667, 375], [700, 390], [800, 540], [1280, 720]] as const) {
      await page.setViewportSize({ width, height });
      await page.clock.fastForward(20);
      await expect(page.locator('.quickbar button')).toHaveCount(10);
      await expect(page.locator('.quickbar')).toBeInViewport({ ratio: 1 });
      /** 선택한 컨트롤의 화면상 경계를 픽셀로 구한다. */
      const rect = (selector: string) => page.locator(selector).evaluate(/** 브라우저 레이아웃에서 네 변의 좌표를 복사한다. */ el => {
        const { top, right, bottom, left } = el.getBoundingClientRect();
        return { top, right, bottom, left };
      });
      const [alarm, bar, hp, boss, mini, header, target, goal] = await Promise.all(
        ['.warning', '.quickbar', 'aside', '.boss', '.mini', 'header', '.reticle-info', 'footer p'].map(rect));
      if (!alarm || !bar || !hp || !boss || !mini || !header || !target || !goal) throw new Error('표시 누락');
      expect(hp.right).toBeLessThanOrEqual(boss.left);
      expect(boss.right).toBeLessThanOrEqual(mini.left);
      expect(mini.left).toBeGreaterThan(width / 2 + 10);
      expect(mini.bottom).toBeLessThan(alarm.top);
      expect(header.bottom).toBeLessThanOrEqual(boss.top);
      expect(boss.bottom).toBeLessThanOrEqual(target.top);
      expect(target.bottom).toBeLessThan(height / 2 - 10);
      expect(alarm.top).toBeGreaterThan(height / 2 + 10);
      expect(alarm.bottom).toBeLessThanOrEqual(goal.top);
      expect(goal.bottom).toBeLessThanOrEqual(bar.top);
    }
  });

test('전진 점프 중 기술 발동과 기본 공격 홀드는 포커스를 잃으면 반복하지 않는다',
  /** 도약 중 누른 공격과 기술이 초점 상실 뒤 반복되지 않아야 한다. */
  async ({ page }) => {
    await start(page, true);
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    await page.keyboard.down('Space');
    await page.clock.fastForward(100);
    await expect(page.locator('header')).toContainText('상승');
    await page.keyboard.press('x');
    await expect(page.locator('.aim')).toContainText('준비 중');
    await page.clock.fastForward(350);
    await expect(page.getByText(/빗나감/)).toBeVisible();
    await expect(page.locator('.aim')).toContainText('회복 중');
    await page.keyboard.up('Space');
    await page.keyboard.up('w');
    await page.clock.fastForward(400);
    await page.keyboard.down('q');
    await page.clock.fastForward(180);
    await expect(page.locator('.aim')).toContainText('준비 중');
    await page.evaluate(/** 키를 놓기 전에 창의 초점 상실을 발생시킨다. */ () => window.dispatchEvent(new Event('blur')));
    await expect(page.getByText('포커스 이탈')).toBeVisible();
    await page.keyboard.press('p');
    for (let i = 0; i < 4; i++) await page.clock.fastForward(300);
    await expect(page.locator('.aim').filter({ hasText: /준비 중|회복 중/ })).toHaveCount(0);
    await page.keyboard.up('q');
  });

test('마법 기본 공격 자원이 모자랄 때 근접으로 바뀌지 않고 숫자는 물약만 쓴다',
  /** 마나가 없는 기본 마법이 근접으로 바뀌지 않고 숫자 키는 물약만 소모해야 한다. */
  async ({ page }) => {
    const key = await start(page, false, true);
    await page.keyboard.press('p');
    await page.keyboard.press('q');
    await expect(page.getByRole('group', { name: '마우스 기술' }).getByRole('button').first()).toContainText('실패 · MP 4 부족');
    await page.keyboard.press('1');
    await page.clock.fastForward(170);
    await page.keyboard.press('p');
    await page.getByText('모험 저장', { exact: true }).click();
    const save = await page.evaluate(/** 마나 부족 사례에서 실제 저장한 상태를 꺼낸다. */ key => localStorage.getItem(key), key);
    const state = decodeAdventure(save ?? '', pack)?.state;
    expect(state?.game.player.inventory.filter(
      /** 치유 물약만 세어 숫자 입력의 소모를 확인한다. */
      i => i.defId === 'healing_potion')).toHaveLength(1);
    expect(state?.game.player.mana).toBe(0);
    expect(state?.combat?.some(/** 자원 부족에도 공격 기록이 생겼는지 검사한다. */ row => row.attack)).toBeFalsy();
  });

test('이전 설정에서 K로 가방을 열면 기술창은 빈 키의 안내와 입력이 일치한다',
  /** 기존 K 배정을 보존하며 기술창 안내와 실제 단축키가 일치해야 한다. */
  async ({ page }) => {
    const keys = { KeyW: 'KeyW', KeyA: 'KeyA', KeyS: 'KeyS', KeyD: 'KeyD', KeyF: 'KeyF', KeyT: 'KeyT',
      KeyE: 'KeyE', KeyI: 'KeyK', KeyO: 'KeyO', KeyR: 'KeyR', KeyP: 'KeyP' };
    await page.addInitScript(
      /** 예전 버전의 키 설정을 앱이 읽도록 저장한다. */
      options => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options)),
      { ...defaults(true), keys });
    await page.goto('/?mode=adventure');
    await page.getByText('탐험 시작').waitFor();
    await page.keyboard.press('k');
    const bag = page.getByRole('dialog', { name: '가방' });
    const code = await bag.getByRole('button', { name: /^[A-Z] 기술$/ }).innerText();
    await page.keyboard.press(code.slice(0, 1).toLowerCase());
    await expect(page.getByRole('dialog', { name: '기술' })).toBeVisible();
    await page.getByRole('button', { name: 'K 가방' }).click();
    await expect(bag).toBeVisible();
    await page.keyboard.press('k');
    await expect(page.getByText('탐험 시작')).toBeFocused();
  });

test('영문 장비명과 전투 칸이 경고·조준선과 겹치지 않고 작은 창에서도 전진 키를 읽을 수 있다',
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_campaign&seed=audit-0&hero=ranger&lang=en');
    await page.locator('.pause').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 7; i++) await page.clock.fastForward(400);
    await expect(page.locator('.warning')).toBeVisible();
    await expect(page.locator('.loadout')).toContainText('Hunting Shortbow');
    for (const [width, height] of [[320, 568], [540, 320], [568, 320], [700, 390], [800, 540]] as const) {
      await page.setViewportSize({ width, height });
      await page.clock.fastForward(20);
      await expect(page.getByRole('button', { name: 'W Forward', exact: true })).toBeInViewport({ ratio: 1 });
      const [gear, bar, warning, goal] = await Promise.all(
        ['aside', '.quickbar', '.warning', 'footer p'].map(selector => page.locator(selector).boundingBox()));
      if (!gear || !bar || !warning || !goal) throw new Error('장비 또는 전투 안내 누락');
      expect(gear.y + gear.height).toBeLessThanOrEqual(bar.y);
      expect(warning.y).toBeGreaterThan(height / 2 + 10);
      expect(warning.y + warning.height).toBeLessThanOrEqual(goal.y);
      expect(goal.y + goal.height).toBeLessThanOrEqual(bar.y);
    }
  });

test('낮은 창과 세로 창에서 첫 이야기와 목표 사이에 조준할 공간이 남는다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&scenario=mist_march&hero=ranger&seed=survey-3&lang=en');
  await page.locator('.pause').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  for (const [width, height] of [[568, 320], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    await page.clock.fastForward(100);
    const [header, scene, goal] = await Promise.all(
      ['header', '.scene-cue', 'footer p:not(.scene-cue)'].map(selector => page.locator(selector).boundingBox()));
    if (!header || !scene || !goal) throw new Error('영지 도입 안내 누락');
    expect(header.y + header.height).toBeLessThanOrEqual(scene.y);
    expect(scene.y + scene.height).toBeLessThan(height / 2 - 10);
    expect(goal.y).toBeGreaterThan(height / 2 + 10);
  }
});
