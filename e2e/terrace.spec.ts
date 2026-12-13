import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { terrace } from '../tests/fixtures/terrace.ts';

test('같은 층의 경사 아래에서 복원하고 단상으로 걷는다', async ({ page }) => {
  const raw = encodeAdventure(terrace(3), Math.PI / 2, 0);
  await page.addInitScript(save => localStorage.setItem('gulmasil:adventure:save:v1', save), raw);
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
