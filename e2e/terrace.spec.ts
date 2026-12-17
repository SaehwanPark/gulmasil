import { allowShortScenarios } from './shortScenario.ts';
import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { terrace } from '../tests/fixtures/terrace.ts';

test.beforeEach(allowShortScenarios);

test('같은 층의 경사 아래에서 복원하고 단상으로 걷는다',
  /** 같은 층의 경사 아래에서 시작해 단상까지 걸은 지도 좌표를 확인한다. */
  async ({ page }) => {
    const raw = encodeAdventure(terrace(3), Math.PI / 2, 0);
    await page.addInitScript(
      /** 경사로 입구의 저장을 모험 시작 전에 넣는다. */
      save => localStorage.setItem('gulmasil:adventure:save:v1', save), raw);
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    for (let i = 0; i < 12; i++) await page.clock.fastForward(50);
    await page.keyboard.up('w');
    await expect(page.getByRole('img')).toHaveAccessibleName(/지도 6, 3/);
  });

test('경사 너머의 적을 보며 광역 조준을 취소한다',
  /** 경사 너머 적에게 광역 기술을 조준하고 취소해 마나 보존을 확인한다. */
  async ({ page }, info) => {
    const raw = encodeAdventure(terrace(3, true, 'pyromancer'), Math.PI / 2, -.11);
    await page.addInitScript(
      /** 표적이 있는 단상 시험장을 브라우저로 옮긴다. */
      save => localStorage.setItem('gulmasil:adventure:save:v1', save), raw);
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&resume=1');
    await page.getByText('저장된 모험 · 일시 정지').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('x');
    await expect(page.locator('.casting p')).toBeVisible();
    await info.attach('경사', { body: await page.screenshot(), contentType: 'image/png' });
    await page.keyboard.press('Escape');
    await expect(page.locator('.casting')).toHaveCount(0);
    await expect(page.locator('aside')).toContainText('MP 19');
  });
