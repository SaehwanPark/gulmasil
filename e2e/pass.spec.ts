import { expect, test } from '@playwright/test';
import { decodeAdventure } from '../src/application/adventureSave.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';

test('storm-1 능선에서 공개 입력 기록과 같은 위치·시각에 궁수를 맞힌다',
  /** 폭풍 고개에서 이동과 사격을 직접 입력해 장면과 저장된 위치·시각·피해를 확인한다. */
  async ({ page }, info) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=seven_citadels&seed=storm-1&hero=ranger');
    await expect(page.locator('header')).toContainText('인장 0/4');
    await page.keyboard.press('e');
    await page.getByRole('article').filter({ hasText: '폭풍의 성채로' }).getByRole('button').click();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.clock.fastForward(350);
    await expect(page.locator('header')).toContainText('폭풍의 성채 외곽');
    await info.attach('고개', { body: await page.screenshot(), contentType: 'image/png' });
    await page.getByRole('button', { name: /W 전진/ }).click();
    await page.clock.fastForward(300);
    await page.keyboard.press('t');
    await page.clock.fastForward(300);
    await page.keyboard.press('p');
    await page.getByText('모험 저장', { exact: true }).click();
    const raw = await page.evaluate(
      /** 사격 직후 저장한 모험 원문을 읽는다. */
      () => localStorage.getItem('gulmasil:adventure:save:v1'));
    const saved = decodeAdventure(raw ?? '', getNodeContentPack());
    expect(saved?.state.game.player.pos).toEqual({ x: 14, y: 23 });
    expect(saved?.state.lastRangedOutcome).toEqual({ outcome: 'hit', timeMs: 950 });
    expect(saved?.state.publicEvents.at(-1)).toMatchObject({ type: 'attacked', targetId: 'f2-goblin_archer-1', damage: 8, attenuated: true });
  });
