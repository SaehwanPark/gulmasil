import { defaults } from '../src/adventure/options.ts';
import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { dive } from '../tests/fixtures/dive.ts';

for (const mixed of [false, true]) {
  test(`급강하 예고 복원 후 옆걸음으로 피하면 근접 반격 안내가 보인다 · ${mixed ? '궁수 혼전' : '단독'}`, async ({ page }, info) => {
    if (mixed) {
      await page.addInitScript(settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
        { ...defaults(true), volume: 0 });
    }
    const result = replayClock(dive('warrior', mixed), [{ command: 'advance', at: 800 }], getNodeContentPack());
    if (!result.ok) throw new Error(result.reason);
    if (mixed) expect(result.state.enemies.some(e => e.windup?.ranged)).toBe(true);
    const save = encodeAdventure(result.state, 0, .15);
    await page.addInitScript(raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), save);
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    if (mixed) {
      await expect(page.getByRole('status')).toContainText('사격 0.1초 · 추가 위험 1건');
      await page.clock.fastForward(100);
    }
    await expect(page.getByRole('status')).toContainText('옆으로 회피');
    await info.attach('예고', { body: await page.screenshot(), contentType: 'image/png' });
    await page.getByRole('button', { name: 'D 우', exact: true }).click();
    await page.clock.fastForward(300);
    await page.clock.fastForward(350);
    await expect(page.getByText(/착지 회복 · 근접 가능/)).toBeVisible();
    await info.attach('착지', { body: await page.screenshot(), contentType: 'image/png' });
  });
}
