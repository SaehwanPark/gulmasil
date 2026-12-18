import { currentClockRules } from '../src/application/clockRules.ts';
import { defaults } from '../src/adventure/options.ts';
import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { dive } from '../tests/fixtures/dive.ts';

for (const { mixed, rules } of [
  { mixed: false, rules: currentClockRules }, { mixed: true, rules: 59 }, { mixed: true, rules: currentClockRules },
] as const) {
  test(`급강하 예고 복원 후 옆걸음으로 피하면 근접 반격 안내가 보인다 · ${mixed ? '궁수 혼전' : '단독'} · 규칙 ${rules}`,
    /** 단독 또는 사수와 함께 예고된 급강하를 복원해 회피한 뒤 근접 반격 안내를 캡처한다. */
    async ({ page }, info) => {
      if (mixed) {
        await page.addInitScript(
          /** 혼전 검사에 쓸 조작과 표시 설정을 시작 전에 저장한다. */
          settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
          { ...defaults(true), volume: 0 });
      }
      const result = replayClock(dive('warrior', mixed, rules), [{ command: 'advance', at: 800 }], getNodeContentPack());
      if (!result.ok) throw new Error(result.reason);
      if (mixed) expect(result.state.enemies.some(/** 사수의 원거리 준비도 겹쳤는지 확인한다. */ e => e.windup?.ranged)).toBe(true);
      const save = encodeAdventure(result.state, 0, .15);
      await page.addInitScript(
        /** 예고 도중 직렬화한 상태를 모험 슬롯에 설치한다. */
        raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), save);
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&resume=1');
      await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      if (mixed) {
        // 새 활은 1,450ms에 발사되므로 1,400ms의 착지를 먼저 경고한다.
        const first = rules === 59 ? '사격 0.1초' : '급강하 · 옆으로 회피 후 반격 · 최단 0.6초';
        await expect(page.getByRole('status')).toContainText(first + ' · 추가 위험 1건');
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
