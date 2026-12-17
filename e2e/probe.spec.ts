import { expect, test } from '@playwright/test';
import { defaults, rebind } from '../src/adventure/options.ts';

// 검증 팩의 여러 전장을 잇는 WebGL 경로는 타격 영상과 같은 Chromium 채널에서 재생한다.
if (process.env.VITE_GULMASIL_PROBE === '1') test.use({ channel: 'chromium' });

test('검증 장면은 별도 빌드의 모험에서만 시작하고 공개 저장을 덮지 않는다',
  /** 정식·검증 빌드의 장면 접근을 구분하고 기존 공개 저장을 보호하는지 확인한다. */
  async ({ page }) => {
    const probe = process.env.VITE_GULMASIL_PROBE === '1';
    await page.goto('/?mode=classic&scenario=adventure_probe');
    await expect(page.getByRole('alert')).toBeVisible();
    const scenes = page.getByLabel('시나리오');
    await expect(scenes.locator('option')).toHaveCount(probe ? 16 : 8);
    await page.getByText('클래식', { exact: true }).click();
    await expect(scenes.locator('option')).toHaveCount(6);
    if (!probe) {
      await page.goto('/?mode=adventure&scenario=adventure_probe');
      await expect(page.getByRole('alert')).toBeVisible();
      return;
    }
    await page.evaluate(
      /** 검증 장면 진입 전에 공개 슬롯에 비교할 값을 쓴다. */
      () => localStorage.setItem('gulmasil:adventure:save:v1', 'public'));
    await page.getByText('모험', { exact: true }).click();
    await scenes.selectOption('adventure_probe');
    await page.getByLabel('시드').fill('probe-1');
    await page.getByText('모험 시작').click();
    await expect(page.locator('section')).toContainText('검증용 유물 회수 · 1/1층 · 시드 probe-1');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.getByText('시작 화면').click();
    await page.getByText('모험 이어하기').click();
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    expect(await page.evaluate(
      /** 장면 저장 뒤 일반 모험 슬롯을 다시 읽는다. */
      () => localStorage.getItem('gulmasil:adventure:save:v1'))).toBe('public');
  });

test('낙하 마당에서 Space 재개와 점프를 구분하고 공중 정지 후 재지정한 키로 도약한다',
  /** 정지 해제와 점프가 같은 키일 때의 동작 및 공중 정지 후 재배정을 확인한다. */
  async ({ page }) => {
    test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=ledge_probe&seed=ledge-1');
    await expect(page.getByRole('button', { name: '탐험 시작' })).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    const header = page.locator('header');
    await page.getByRole('button', { name: '탐험 시작' }).press('Space');
    await page.clock.runFor(100);
    await expect(header).not.toContainText('상승');
    await page.keyboard.down('Space');
    await page.clock.runFor(180);
    await expect(header).toContainText('상승');
    await page.keyboard.press('p');
    await page.keyboard.up('Space');
    await page.getByRole('button', { name: '도움말·설정' }).click();
    await page.getByLabel('점프', { exact: true }).selectOption('KeyJ');
    await page.getByRole('button', { name: '적용' }).click();
    await page.getByRole('button', { name: '탐험 계속' }).press('Space');
    await page.clock.runFor(650);
    await expect(header).not.toContainText(/상승|낙하/);
    await page.keyboard.press('j');
    await page.clock.runFor(100);
    await expect(header).toContainText('상승');
  });

test('낙하 마당에서 정면으로 도약하면 턱 잡기와 등반을 소리 없이 구별한다',
  /** 무음으로 낙하 마당에서 뛰어 턱을 잡고 오르는 상태를 구분한다. */
  async ({ page }) => {
    test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=ledge_probe&seed=ledge-1');
    await expect(page.getByRole('button', { name: '탐험 시작' })).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.getByRole('button', { name: '탐험 시작' }).click();
    await page.keyboard.down('d');
    await page.clock.fastForward(300);
    await page.keyboard.up('d');
    await page.keyboard.down('w');
    for (let i = 0; i < 3; i++) await page.clock.fastForward(300);
    await page.keyboard.up('w');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.down('w');
    await page.keyboard.down('Space');
    await page.clock.fastForward(460);
    const header = page.locator('header');
    await expect(header).toContainText('턱 잡음');
    await page.clock.fastForward(150);
    await expect(header).toContainText('올라가는 중');
    await page.clock.fastForward(250);
    await page.keyboard.up('Space');
    await page.keyboard.up('w');
    await expect(page.getByRole('img')).toHaveAccessibleName(/지도 6, 7/);
  });

test('중정 입구에서 잠긴 북문과 두 길을 안내하고 저장을 복원한다',
  /** 중정 입구의 경로 안내와 잠긴 문, 저장 복원을 확인한다. */
  async ({ page }, info) => {
    test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
    await page.goto('/?mode=adventure&scenario=bell_court&hero=ranger&seed=court-1');
    await expect(page.getByText(/동쪽 계단 또는 서쪽 회랑/).first()).toBeVisible();
    await page.keyboard.press('p');
    await expect(page.getByRole('img')).toHaveAccessibleName(/지도 12, 24/);
    await info.attach('중정 입구', { body: await page.screenshot(), contentType: 'image/png' });
    await page.keyboard.press('p');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.getByText('시작 화면').click();
    await page.getByText('모험 이어하기').click();
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
  });

test('무음·동작 감소에서도 충격파와 마력구를 구분한다',
  /** 동작과 소리를 줄여도 투사체별 높이와 회피 방향을 읽을 수 있어야 한다. */
  async ({ page }) => {
    test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=pulse_probe&seed=pulse-1');
    const start = page.getByRole('button', { name: '탐험 시작' });
    await expect(start).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await start.click();
    const header = page.locator('header');
    await expect(header).toContainText('지면 충격파 · 점프 · 현재 줄까지 1.9 s');
    for (let i = 0; i < 4; i++) await page.clock.fastForward(400);
    await page.keyboard.press('Space');
    await page.clock.fastForward(300);
    await expect(header).toContainText(/상승|낙하/);
    await page.clock.fastForward(400);
    await page.clock.fastForward(400);
    await expect(header).toContainText('마력구 · 옆으로');
    for (let i = 0; i < 8; i++) await page.clock.fastForward(400);
    await expect(header).toContainText('높은 불기둥 · 옆으로');
  });

test('수비대를 지나 종을 울리고 열린 북문에 서서 탈출한다',
  /** 수비대를 피하는 지상 이동으로 종을 울리고 북문에서 탈출해야 한다. */
  async ({ page }, info) => {
    test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=bell_court&hero=ranger&seed=court-1');
    const start = page.getByRole('button', { name: '탐험 시작' });
    await expect(start).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await start.click();
    /** 키를 누른 상태에서 칸당 300ms씩 진행하고 손을 뗀다. */
    async function walk(key: string, cells: number) {
      await page.keyboard.down(key);
      for (let i = 0; i < cells; i++) await page.clock.fastForward(300);
      await page.keyboard.up(key);
    }
    await walk('w', 2);
    await walk('d', 5);
    await walk('w', 18);
    await walk('d', 1);
    await expect(page.getByRole('img')).toHaveAccessibleName(/지도 18, 4/);
    await page.keyboard.press('e');
    await page.clock.fastForward(100);
    await expect(page.getByText(/북문 개방 · 중앙 계단/).first()).toBeVisible();
    await info.attach('종 발동', { body: await page.screenshot(), contentType: 'image/png' });
    await walk('w', 2);
    await walk('a', 6);
    await expect(page.getByRole('img')).toHaveAccessibleName(/지도 12, 2/);
    await page.keyboard.press('e');
    await page.clock.fastForward(100);
    await expect(page.getByRole('heading', { name: '탈출 성공' })).toBeVisible();
  });

test('중정 전용 종족을 다른 모드와 분리하고 정령으로 저장을 재개한다',
  /** 중정 종족의 선택 범위와 화염 정령 저장의 이어하기를 대조한다. */
  async ({ page }) => {
    test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
    await page.goto('/?mode=adventure&hero=fire_elemental&scenario=deep_campaign');
    await expect(page.getByRole('alert')).toBeVisible();
    const scenario = page.getByLabel('시나리오');
    await scenario.selectOption('bell_court');
    await page.getByText('고블린 궁수', { exact: true }).click();
    await page.getByText('클래식', { exact: true }).click();
    await expect(page.getByRole('radio', { name: '고블린 궁수' })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: '방패 전사' })).toBeChecked();
    await page.getByText('모험', { exact: true }).click();
    await scenario.selectOption('bell_court');
    await page.getByText('화염 정령', { exact: true }).click();
    await page.getByText('모험 시작').click();
    await expect(page.getByText('화염 정령 Lv.1')).toBeVisible();
    await page.getByText('모험 저장', { exact: true }).click();
    await page.getByText('시작 화면').click();
    await page.getByText('모험 이어하기').click();
    await expect(page.getByText('화염 정령 Lv.1')).toBeVisible();
  });

for (const [scenario, hero, goal] of [
  ['broken_gate', 'goblin_archer', '도개교 손잡이'],
  ['ash_market', 'orc', '북쪽 인장'],
  ['stroll_route', 'fire_elemental', '도개교 손잡이'],
  ['stroll_depths', 'orc', '도개교 손잡이'],
] as const) {
  test(scenario + '의 목표를 읽고 지상 경로로 탈출한다',
    /** 검증 전장별 키 경로로 목표와 출구를 거쳐 탈출하고 중간 화면을 첨부한다. */
    async ({ page }, info) => {
      test.skip(process.env.VITE_GULMASIL_PROBE !== '1', '검증 팩 전용');
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&scenario=' + scenario + '&hero=' + hero + '&seed=street-1');
      const start = page.getByRole('button', { name: '탐험 시작' });
      await expect(start).toBeVisible();
      await expect(page.getByText(goal, { exact: false }).first()).toBeVisible();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await start.click();
      const gate = ['aaaa' + 'w'.repeat(7) + 'a' + 'w'.repeat(6) + 'ddddd', 'wwwww'];
      const court = ['wwddddd' + 'w'.repeat(18) + 'd', 'wwaaaaaa'];
      const market = ['aaaaa' + 'w'.repeat(17) + 'ddddd', 'aaaaa' + 's'.repeat(17) + 'ddddd'];
      const prison = ['wwwwwww', 'ssssaaaaawwww', 'wwwwwwdddddwwww'];
      const mine = ['aaaaawwwwwww', 'wwwwwwwdddddwww'];
      const doors = ['wwwwwwww', 'wwwwwwwww'];
      const routes = scenario === 'stroll_depths' ? [...gate, ...court, ...prison, ...market, ...mine, ...doors]
        : scenario === 'stroll_route' ? [...gate, ...court, ...market] : scenario === 'broken_gate' ? gate : market;
      for (const [index, route] of routes.entries()) {
        for (const key of route) {
          await page.keyboard.down(key);
          await page.clock.fastForward(300);
          await page.keyboard.up(key);
        }
        await info.attach((index % 2 ? '출구 ' : '목표 ') + index, { body: await page.screenshot(), contentType: 'image/png' });
        await page.keyboard.press('e');
        await page.clock.fastForward(100);
        if (scenario === 'stroll_depths' && (index === 4 || index === 5 || index === 9)) {
          await expect(page.getByRole('dialog')).toHaveCount(0);
          await page.clock.fastForward(350);
          await page.clock.fastForward(300);
        }
        if (scenario === 'stroll_route' && (index === 1 || index === 3)) {
          await expect(page.locator('header')).toContainText(index === 1 ? '종탑의 중정' : '잿빛 시장');
          await expect(page.getByText('화염 정령 Lv.2')).toBeVisible();
        }
      }
      await expect(page.getByRole('heading', { name: '탈출 성공' })).toBeVisible();
    });
}

test('전편 저장과 전장 연습의 재개·승리·재도전을 분리한다',
  /** 연습의 승리와 재도전 뒤에도 전편을 별도로 이어갈 수 있어야 한다. */
  async ({ page }) => {
    // 여러 번의 페이지 전환과 WebGL 초기화를 포함한다. 게임의 논리 시간은 고정한다.
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 960, height: 540 });
    const prefix = process.env.VITE_GULMASIL_PROBE === '1' ? 'gulmasil:probe' : 'gulmasil';
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=hell_stroll&hero=orc&seed=full-1');
    await page.getByText('모험 저장', { exact: true }).click();
    await page.getByText('시작 화면').click();
    /** 연습 전후의 전편 원문을 같은 슬롯에서 비교한다. */
    const full = () => page.evaluate(
      /** 페이지에서 전편 저장 키의 값을 읽는다. */
      key => localStorage.getItem(key), prefix + ':adventure:save:v1');
    const saved = await full();
    expect(saved).toContain('full-1');
    await page.getByLabel('시나리오').selectOption('hell_stroll');
    await page.getByLabel('전편 또는 전장 연습').selectOption('practice_04');
    await page.getByText('화염 정령', { exact: true }).click();
    await page.getByText('연습 시작', { exact: true }).click();
    await page.getByText('연습 저장', { exact: true }).click();
    await page.getByText('시작 화면').click();
    await page.getByText('전장 연습 이어하기').click();
    await expect(page.getByText('화염 정령 Lv.1')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    // 500ms 이상 프레임이 비면 자동 정지하므로 긴 이동만 나눠 진행한다.
    for (const direction of ['w', 's']) {
      for (const [key, duration] of [['a', 1500], [direction, 5100], ['d', 1500]] as const) {
        await page.keyboard.down(key);
        for (let left = duration; left > 0; left -= 450) await page.clock.fastForward(Math.min(left, 450));
        await page.keyboard.up(key);
      }
      await page.keyboard.press('e');
      await page.clock.fastForward(300);
    }
    await expect(page.getByRole('heading', { name: '연습 · 탈출 성공' })).toBeVisible();
    expect(await full()).toBe(saved);
    await page.clock.resume();
    await page.getByText('다시 연습').click();
    await expect(page.getByText('화염 정령 Lv.1')).toBeVisible();
    await page.getByText('시작 화면').click();
    await expect(page.getByText('전장 연습 기록')).toBeVisible();
    await page.getByText('모험 이어하기', { exact: true }).click();
    await expect(page.getByText('오크 전사 Lv.1')).toBeVisible();
    expect(await full()).toBe(saved);
  });

test('전장 연습에서 사망해도 전편 저장으로 돌아온다',
  /** 연습 중 사망해도 이전에 저장한 전편을 보존해야 한다. */
  async ({ page }) => {
    // 전편과 연습을 오갈 때 좁은 화면에서도 저장을 구별하고 복귀할 수 있어야 한다.
    await page.setViewportSize({ width: 800, height: 540 });
    const prefix = process.env.VITE_GULMASIL_PROBE === '1' ? 'gulmasil:probe' : 'gulmasil';
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=hell_stroll&hero=orc&seed=full-2');
    await page.getByText('모험 저장', { exact: true }).click();
    /** 연습 사망 전후에 전편 저장을 다시 가져온다. */
    const full = () => page.evaluate(
      /** 연습 슬롯과 분리된 전편 원문을 조회한다. */
      key => localStorage.getItem(key), prefix + ':adventure:save:v1');
    const saved = await full();
    expect(saved).toContain('full-2');
    await page.goto('/?mode=adventure&scenario=practice_10&hero=goblin_archer&seed=heart-1');
    await expect(page.getByText('고블린 궁수 Lv.1')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    for (let step = 0; step < 4; step++) await page.clock.fastForward(450);
    await page.keyboard.up('w');
    const defeat = page.getByRole('heading', { name: '연습 · 탐험 종료' });
    for (let step = 0; step < 50 && !await defeat.isVisible(); step++) await page.clock.fastForward(480);
    await expect(defeat).toBeVisible();
    expect(await full()).toBe(saved);
    await page.clock.resume();
    await page.getByText('시작 화면').click();
    await page.getByText('모험 이어하기', { exact: true }).click();
    await expect(page.getByText('오크 전사 Lv.1')).toBeVisible();
    expect(await full()).toBe(saved);
  });

test('정식 목록의 지옥 마실 한 항목에서 세 종족으로 전편 또는 연습에 입장한다',
  /** 정식 목록 한 항목에서 지옥 마실의 종족과 전편·연습 경로를 선택해야 한다. */
  async ({ page }) => {
    test.skip(process.env.VITE_GULMASIL_PROBE === '1', '정식 팩 전용');
    await page.goto('/');
    await page.getByLabel('시나리오').selectOption('hell_stroll');
    await expect(page.locator('input[name=hero]')).toHaveCount(3);
    await expect(page.getByLabel('전편 또는 전장 연습').locator('option')).toHaveCount(11);
    await page.getByText('오크 전사', { exact: true }).click();
    await page.getByLabel('시드').fill('release-1');
    await page.getByText('모험 시작', { exact: true }).click();
    await expect(page.getByText('오크 전사 Lv.1')).toBeVisible();
    await expect(page.locator('section')).toContainText('지옥 마실 · 1/10층 · 시드 release-1');
    await page.goto('/?mode=adventure&scenario=hell_stroll&hero=warrior');
    await expect(page.getByRole('alert')).toBeVisible();
  });

for (const [stage, label, result] of [
  ['03', '감방 빗장 · 빗장 풀기', '빗장 풀기 · 1/2'],
  ['05', '마력 결정 · 결정 터뜨리기 · HP −2', '중앙문 열림'],
] as const) {
  test('연습 중 재지정한 조사 키 한 번으로 ' + label,
    /** 감옥과 광산에서 바꾼 조사 키의 안내와 단일 입력 결과를 비교한다. */
    async ({ page }) => {
      await page.addInitScript(
        /** E에 배정된 조사를 G로 바꾼 조작 환경을 준비한다. */
        settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
        rebind(defaults(true), 'KeyE', 'KeyG'));
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&scenario=practice_' + stage + '&hero=orc&seed=street-1');
      await expect(page.getByText('오크 전사 Lv.1')).toBeVisible();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      await page.keyboard.down('w');
      for (let i = 0; i < 7; i++) await page.clock.fastForward(300);
      await expect(page.locator('footer')).toContainText('G ' + label);
      await page.keyboard.press('g');
      await page.keyboard.up('w');
      await page.clock.fastForward(150);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('footer')).toContainText(result);
      if (stage === '05') await expect(page.locator('aside')).toContainText('HP 30 / 32');
    });
}
