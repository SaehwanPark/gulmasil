import { allowShortScenarios, legacyGauntlet } from './shortScenario.ts';
import { expect, test } from '@playwright/test';

test.beforeEach(allowShortScenarios);

test.use({ reducedMotion: 'reduce' });
test('동작 감소에서도 네 정예 특성은 기호와 이름으로 구별한다',
  /** 움직임을 줄인 환경에서 정예 네 종류의 구분 기호와 이름을 확인한다. */
  async ({ page }) => {
    await page.goto('/?mode=adventure&signals=elite');
    const labels = page.locator('.elites');
    await expect(labels).toBeEmpty();
    await page.keyboard.press('p');
    for (const text of ['▲ 광폭', '✚ 재생', '● 맹독', '◇ 수호']) await expect(labels).toContainText(text);
  });

test('동작 감소 상태의 업화 폭발과 포자 예고 중첩, 실제 페이즈와 재생 억제',
  /** 업화와 포자 예고가 겹칠 때 단계 변화·재생 억제와 마나를 대조한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&signals=queen');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.clock.fastForward(400);
    await page.clock.fastForward(400);
    await expect(page.locator('.boss')).toContainText('2단계');
    await expect(page.locator('.warning')).toContainText('독성 포자 폭발 · 최단 1.2초');
    await page.keyboard.press('z');
    await expect(page.locator('.casting')).toContainText('21칸 · 보이는 적 1명');
    await page.clock.fastForward(200);
    await expect(page.locator('.casting')).toContainText('21칸 · 보이는 적 1명');
    await page.clock.fastForward(400);
    await expect(page.locator('.casting')).toContainText('21칸 · 보이는 적 2명');
    await page.keyboard.press('Tab');
    await expect(page.locator('.danger.covered')).toHaveCount(6);
    await page.keyboard.press('Enter');
    await page.clock.fastForward(300);
    await page.clock.fastForward(300);
    await expect(page.locator('.boss')).toContainText('재생 억제');
    // 규칙 88: 화염 술사 주문 적중 시 MP +1 환급 (19 - 8 + 1 = 12)
    await expect(page.locator('aside')).toContainText('MP 12');
  });

test('작은 창과 화면 변경 후에도 보스·자원과 전술 지도·경고가 겹치지 않는다',
  /** 작은 창과 크기 변경 뒤의 보스·자원·지도·경고 영역을 서로 비교한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&signals=queen');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.clock.fastForward(400);
    await page.clock.fastForward(400);
    await page.keyboard.press('z');
    await page.keyboard.press('Tab');
    for (const [width, height] of [[800, 540], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      await page.setViewportSize({ width, height });
      await page.clock.fastForward(20);
      /** 화면 요소의 사각형을 읽어 겹침 검사에 넘긴다. */
      const rect = (selector: string) => page.locator(selector).evaluate(
        /** 실제 배치된 요소의 네 변을 브라우저 좌표로 읽는다. */
        el => {
          const { left, top, right, bottom } = el.getBoundingClientRect();
          return { left, top, right, bottom };
        });
      const [stats, boss, map, alarm] = await Promise.all([rect('aside'), rect('.boss'), rect('.tactical'), rect('.warning')]);
      expect(stats.right).toBeLessThanOrEqual(boss.left);
      expect(boss.bottom).toBeLessThanOrEqual(map.top);
      expect(map.bottom).toBeLessThanOrEqual(alarm.top);
    }
  });

test('장비로 확장된 경계와 벽 차단, 다중 사격 취소와 확정',
  /** 장비의 추가 반경과 벽 차단을 보고 다중 사격의 취소·확정 비용을 대조한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&signals=range');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('k');
    await page.locator('.choices').getByRole('button', { name: '업화 폭발' }).click();
    await page.keyboard.press('v');
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    await page.keyboard.press('v');
    await page.keyboard.press('Tab');
    await expect(page.locator('.casting')).toContainText('35칸');
    await expect(page.locator('.covered')).toHaveCount(35);
    await page.getByRole('button', { name: '지도 3, 4', exact: true }).click();
    await expect(page.locator('.casting')).toContainText('막힌 타일');
    await expect(page.getByText('확정 Enter')).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.keyboard.press('c');
    await expect(page.locator('.casting')).toContainText('3칸 · 보이는 적 3명');
    await page.keyboard.press('Escape');
    await page.clock.fastForward(300);
    await expect(page.locator('aside')).toContainText('ST 8');
    await page.keyboard.press('c');
    await page.keyboard.press('Enter');
    await page.clock.fastForward(300);
    await expect(page.locator('aside')).toContainText('ST 3');
  });

test('작은 화면에서 파수꾼과 고블린의 동시 위험을 알리고 충돌 후 갱신한다',
  /** 작은 창에 겹친 두 위험이 판정 뒤 갱신돼야 한다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 540 });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&signals=guardian');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 11; i++) await page.clock.fastForward(300);
    const alarm = page.locator('.warning');
    await expect(alarm).toContainText('고블린 #2 · 근접 0.2초 · 추가 위험 1건');
    await expect(alarm).toBeInViewport({ ratio: 1 });
    await page.clock.fastForward(200);
    await expect(page.getByText(/추가 위험/)).toHaveCount(0);
  });

test('동작 감소에서도 일반 적이 한 걸음 안에서 계속 다가온다',
  /** 동작 감소 시에도 한 걸음 안의 접근 과정이 여러 화면에 걸쳐 보여야 한다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 540 });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto(await legacyGauntlet(page, 'crypt-370'));
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < 5; i++) await page.clock.fastForward(400);
    // HUD와 손을 제외한 복도 중앙. 고블린은 2000~2300ms에 정면으로 다가온다.
    /** 경비가 다가오는 통로만 잘라 연속 표본을 얻는다. */
    const corridor = () => page.screenshot({ clip: { x: 310, y: 140, width: 180, height: 210 } });
    let previous = await corridor();
    for (let i = 0; i < 3; i++) {
      await page.clock.fastForward(100);
      const current = await corridor();
      expect(current.equals(previous)).toBe(false);
      previous = current;
    }
  });
