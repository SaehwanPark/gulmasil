import { allowShortScenarios } from './shortScenario.ts';
import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { awardXp, createNewRun } from '../src/engine/step.ts';

test.beforeEach(allowShortScenarios);

test('작은 화면에서 긴 장비명과 상태 효과가 있어도 승급 전후 경험치가 보인다',
  /** 좁은 창에서 긴 장비명과 효과가 겹쳐도 승급 전후 경험치가 화면 안에 남아야 한다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 540 });
    const content = getNodeContentPack();
    const game = createNewRun('travel-1', content, undefined, 'deep_gauntlet');
    const weapon = game.player.equippedWeapon;
    if (!weapon) throw new Error('시작 무기 누락');
    await page.goto('/');
    for (const [xp, earned, required] of [[0, 0, 30], [45, 15, 60]] as const) {
      const player = {
        ...awardXp(game.player, xp, [], content, game.classId),
        equippedWeapon: { ...weapon, name: '붉은 불꽃을 두른 파수꾼의 강철 장검' },
        statuses: [{ statusId: 'poisoned', remainingTurns: 2 }],
      };
      const raw = encodeAdventure(startAdventure({ ...game, player }, content));
      await page.evaluate(
        /** 승급을 앞둔 상태를 모험 슬롯에 넣는다. */
        save => localStorage.setItem('gulmasil:adventure:save:v1', save), raw);
      await page.goto('/?mode=adventure&resume=1');
      const bar = page.getByRole('progressbar', { name: '현재 레벨 경험치' });
      await expect(bar).toBeInViewport({ ratio: 1 });
      await expect(bar).toHaveAttribute('max', String(required));
      await expect(bar).toHaveAttribute('value', String(earned));
      await expect(page.locator('.experience')).toHaveText(`XP ${earned}/${required} · ${required - earned} XP 남음`);
      await expect(page.getByText(player.equippedWeapon.name)).toBeInViewport({ ratio: 1 });
      await expect(page.getByLabel('상태 효과')).toBeInViewport({ ratio: 1 });
    }
  });
