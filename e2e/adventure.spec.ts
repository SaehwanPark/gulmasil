import { allowShortScenarios } from './shortScenario.ts';
import { readFileSync } from 'node:fs';
import { clockTrace } from '../src/application/clockReplay.ts';
import { expect, test } from '@playwright/test';

test.beforeEach(allowShortScenarios);

test('모험 시계 정지 및 시점 기준 이동과 안전 정지',
  /** 가상 시계에서 시점 회전과 이동, 초점 상실 정지 및 재개 위치를 비교한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1');
    const map = page.getByRole('img');
    await expect(map).toHaveAccessibleName('지도 20, 8 · 북서쪽');
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await expect(map.locator('rect, circle, text')).toHaveCount(1);
    await page.keyboard.press('w');
    await expect(page.locator('header')).toContainText('0.0 s');
    await page.getByText('탐험 시작').click();
    await page.getByText('W 전진').click();
    await page.clock.fastForward(100);
    await expect(map).toHaveAccessibleName('지도 19, 7 · 북서쪽');
    await expect(map.locator('rect')).toHaveCount(2);
    await page.keyboard.press('ArrowRight');
    await expect(map).toHaveAccessibleName('지도 19, 7 · 북쪽');
    await page.evaluate(/** 창이 초점을 잃은 상황을 페이지에 전달한다. */ () => window.dispatchEvent(new Event('blur')));
    await expect(page.getByText('포커스 이탈')).toBeVisible();
    await page.keyboard.press('w');
    await expect(map).toHaveAccessibleName('지도 19, 7 · 북쪽');
    await page.clock.fastForward(400);
    await expect(page.locator('header')).toContainText('0.1 s');
    await page.getByText('탐험 계속').click();
    await page.clock.fastForward(200);
    await page.keyboard.press('w');
    await page.clock.fastForward(100);
    await expect(map).toHaveAccessibleName('지도 19, 6 · 북쪽');
  });

for (const language of ['ko', 'en']) test('travel-1 ' + language + ' 키 입력으로 전투와 층 이동, 지연 정지, 유물 획득과 탈출',
  /** 한영 화면에서 travel-1 입력을 키로 재현해 층 전환·지연 후 재개와 25.4초 탈출을 확인한다. */
  async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 800, height: 540 });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1&lang=' + language);
    const en = language === 'en';
    await page.getByText(en ? 'Start Adventure' : '탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    const sequence = clockTrace.parse(JSON.parse(readFileSync('tests/fixtures/clock-travel.json', 'utf8')));
    const directions = 'n ne e se s sw w nw'.split(' ');
    let heading = 7;
    let time = 0;
    for (const input of sequence) {
      if (input.command !== 'submit') throw new Error('예상하지 못한 경로');
      while (time < input.at) {
        const elapsed = Math.min(300, input.at - time);
        await page.clock.fastForward(elapsed);
        time += elapsed;
      }
      if (input.intent.kind === 'aim') {
        expect(input.intent).toEqual({ kind: 'aim', attack: 'melee', yaw: heading * Math.PI / 4 });
        await page.keyboard.press('f');
      } else if (input.intent.kind === 'move') {
        const next = directions.indexOf(input.intent.dir);
        const turns = (next - heading + 12) % 8 - 4;
        for (let i = 0; i < Math.abs(turns); i++) await page.keyboard.press(turns > 0 ? 'ArrowRight' : 'ArrowLeft');
        heading = next;
        await page.keyboard.press('w');
      } else {
        if (input.intent.kind === 'descend') await expect(page.getByText(en ? 'E Use stairs' : 'E 계단 이용')).toBeVisible();
        await page.keyboard.press('e');
        if (input.at === 13500) {
          await page.clock.fastForward(160);
          time += 160;
          await expect(page.locator('header')).toContainText(en ? '2F' : '2층');
          await page.clock.fastForward(800);
          await expect(page.getByText(en ? 'Time lag detected' : '시간 지연 감지')).toBeVisible();
          await page.keyboard.press('p');
        }
      }
    }
    await page.clock.fastForward(100);
    await expect(page.getByText(en ? 'Escaped' : '탈출 성공')).toBeVisible();
    await expect(page.locator('header')).toContainText('25.4 s');
  });

test('클래식에서는 모험 번들을 요청하지 않는다',
  /** 클래식 시작이 모험 전용 자바스크립트를 요청하지 않아야 한다. */
  async ({ page }) => {
    const requests: string[] = [];
    page.on('request', /** 페이지가 요청한 리소스 주소를 수집한다. */ request => requests.push(request.url()));
    await page.goto('/?mode=classic');
    await expect(page.locator('canvas').first()).toBeVisible();
    expect(requests.filter(/** 빌드된 모험 진입 번들 요청만 골라낸다. */ url => url.includes('/assets/Adventure-'))).toEqual([]);
  });

for (const hero of ['ranger', 'pyromancer']) {
  test(`crypt-1728 ${hero} 시점과 준비·효과·회복`,
    /** 영웅별로 시점을 바꿔도 준비·효과·회복 시각에 맞게 HUD가 바뀌는지 본다. */
    async ({ page }) => {
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=' + hero);
      await page.getByText('탐험 시작').waitFor();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      await expect(page.locator('.aim')).toContainText('고블린 궁수');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.aim')).toHaveCount(0);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press(hero === 'ranger' ? 't' : 'z');
      await page.clock.fastForward(280);
      await expect(page.locator('.aim')).toHaveText('준비 중');
      await expect(page.locator('.combat-target')).toContainText('고블린 궁수');
      await expect(page.getByRole('progressbar', { name: '공격 진행' })).toBeVisible();
      await page.clock.fastForward(20);
      await expect(page.locator('.aim')).toHaveText('회복 중');
      await expect(page.locator('footer p')).toContainText('피해');
      if (hero === 'pyromancer') await expect(page.locator('aside')).toContainText('MP 15');
    });
}

test('Combat Feel Lab 효과를 끄고 다시 재생해도 같은 시점에 같은 피해가 발생한다',
  /** 전투 실험실을 효과 없이 다시 실행해 피해 시점과 양을 대조한다. */
  async ({ page }) => {
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1&lab=1');
    const capture = page.getByText('명중 +55ms');
    await capture.click();
    const lab = page.locator('.feel-lab');
    await expect(lab).toContainText('2855 ms');
    await expect(lab).toContainText('8 피해');
    await page.getByLabel('파편').uncheck();
    await page.getByLabel('강도').selectOption('0.35');
    await capture.click();
    await expect(lab).toContainText('2855 ms');
    await expect(lab).toContainText('8 피해');
  });

test('crypt-1728 무대응 화염술사의 사망 후에는 입력으로 시계를 재개할 수 없다',
  /** 무대응 사망 후 재개 입력을 차단하고 기록에 시드가 남는지 본다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=pyromancer');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 30; i++) await page.clock.fastForward(500);
    await expect(page.getByText('탐험 종료')).toBeVisible();
    await page.keyboard.press('p');
    await page.clock.fastForward(300);
    await expect(page.locator('header')).toContainText('14.6 s');
    await page.getByText('시작 화면').click();
    await page.getByText(/모험 기록 ·/).click();
    await expect(page.locator('.adventure-history li')).toContainText('14.6초');
    await expect(page.locator('.adventure-history li')).toContainText('crypt-1728');
  });

test('화염 작렬의 조준 취소, 지도 정지 예약 및 효과 시 비용',
  /** 화염 작렬을 취소한 뒤 지도에서 예약하고 실제 효과 시점에 비용과 피해를 확인한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=pyromancer');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('x');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.casting p')).toContainText('(8, 14)');
    await page.keyboard.press('Escape');
    await expect(page.locator('aside')).toContainText('MP 19');
    await page.keyboard.press('x');
    await page.keyboard.press('Tab');
    await page.keyboard.press('p');
    await page.getByRole('button', { name: '지도 8, 13', exact: true }).click();
    await expect(page.locator('.casting p')).toContainText('보이는 적 1명');
    await page.getByText('예약 Enter').click();
    await expect(page.getByText('한 행동 예약됨 · Esc 취소')).toBeVisible();
    await page.clock.fastForward(400);
    await expect(page.locator('aside')).toContainText('MP 19');
    await page.keyboard.press('p');
    await page.clock.fastForward(280);
    await expect(page.locator('aside')).toContainText('MP 19');
    await page.clock.fastForward(20);
    await expect(page.locator('aside')).toContainText('MP 13');
    await expect(page.locator('footer p')).toContainText('피해');
  });

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test('crypt-1728 궁수 피격 표시와 동작 감소 ' + reducedMotion,
    /** 동작 감소 환경별로 동일한 피격 정보와 일시적인 상처 표시의 차이를 검사한다. */
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=ranger');
      await page.getByText('탐험 시작').waitFor();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      for (let i = 0; i < 7; i++) await page.clock.fastForward(300);
      await expect(page.locator('aside')).toContainText('HP 23 / 24');
      await expect(page.locator('.incoming')).toContainText('↑ 고블린 궁수 #3 · −1 HP');
      await expect(page.locator('.wound')).toHaveCount(reducedMotion === 'reduce' ? 0 : 1);
      await page.clock.fastForward(400);
      await expect(page.locator('.wound')).toHaveCount(0);
    });
}

test('crypt-1728 사격 예고 뒤 횡이동으로 사선을 벗어난다',
  /** 궁수의 사격 예고를 보고 옆으로 이동한 뒤 체력이 온전해야 한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=ranger');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 6; i++) await page.clock.fastForward(300);
    await expect(page.locator('.warning')).toContainText('사격 0.2초');
    await page.keyboard.down('d');
    await page.clock.fastForward(140);
    await expect(page.locator('.warning')).toContainText('범위 밖');
    await page.clock.fastForward(60);
    await page.keyboard.up('d');
    await expect(page.locator('.warning')).toHaveCount(0);
    await expect(page.locator('aside')).toContainText('HP 24 / 24');
  });

test('철벽 방어가 확정되면 강화 이름과 잔여 틱을 표시한다',
  /** 철벽 방어 발동 후 강화 정보와 남은 횟수에 맞게 방어 수치가 바뀌는지 본다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('x');
    const stats = page.locator('aside dl');
    await expect(stats).toContainText(/수습생 검.*근접 공격8.*가죽 갑옷.*방어5/);
    const effects = page.getByRole('list', { name: '상태 효과' });
    await expect(effects).toHaveCount(0);
    await page.clock.fastForward(400);
    await expect(stats).toContainText('방어8');
    await expect(effects).toContainText(/강화 철벽 · [1-9]틱/);
    for (let i = 0; i < 10; i++) await page.clock.fastForward(400);
    await expect(effects).toHaveCount(0);
    await expect(stats).toContainText('방어5');
  });

for (const hero of ['ranger', 'pyromancer']) {
  test(`arrow-46 ${hero} 7칸 앞 조준과 발사 후 시점 변경`,
    /** 일곱 칸 앞에서 발사한 뒤 시점을 옮겨도 피해가 표시돼야 한다. */
    async ({ page }) => {
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=arrow-46&hero=' + hero);
      await page.getByText('탐험 시작').waitFor();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      await expect(page.locator('.aim')).toContainText('고블린 궁수');
      await expect(page.locator('.aim')).not.toContainText('거리 감쇠');
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('.aim')).toHaveCount(0);
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press(hero === 'ranger' ? 't' : 'z');
      await page.clock.fastForward(150);
      await page.keyboard.press('ArrowRight');
      await page.clock.fastForward(150);
      await expect(page.locator('footer p')).toContainText('피해 · 거리 감쇠');
    });
}
