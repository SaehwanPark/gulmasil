import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { visit } from '../tests/fixtures/expedition.ts';

if (process.env.VITE_MARCH_PREVIEW === '1') {
  test('서쪽 숲 재방문 네 번의 빛과 날씨, 회전 및 저장 복원', async ({ page }, info) => {
    test.slow();
    const pack = getNodeContentPack();
    const seen = new Set<string>();
    let state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript(settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
      { ...defaults(true), volume: 0 });
    await page.goto('/');
    for (let i = 0; i < 4; i++) {
      state = visit(state, 'forest', pack);
      const start = state.playerReadyAt;
      const from = state.game.player.pos;
      const steps = [...Array.from({ length: from.x - 10 }, () => 'w' as const),
        ...Array.from({ length: from.y - 7 }, () => 'n' as const)];
      const result = replayClock(state, [...steps.map((dir, n) => ({
        command: 'submit' as const, at: start + n * 350, intent: { kind: 'move' as const, dir },
      })), { command: 'advance', at: start + steps.length * 350 }], pack);
      if (!result.ok) throw new Error(result.reason);
      const raw = encodeAdventure(result.state, 0, .1);
      const saved = decodeAdventure(raw, pack);
      if (!saved) throw new Error('복원 실패');
      const weather = observeExperimentalClock(result.state, pack).observation.campaign?.weather;
      if (!weather) throw new Error('야외 연출 누락');
      seen.add(weather);
      expect(saved.state.game.player.pos).toEqual({ x: 10, y: 7 });
      await page.evaluate(data => localStorage.setItem('gulmasil:adventure:save:v1', data), raw);
      await page.goto('/?mode=adventure&resume=1');
      await expect(page.locator('header')).toContainText(weather);
      await page.keyboard.press('p');
      await info.attach(weather, { body: await page.screenshot(), contentType: 'image/png' });
      const sorted = await page.evaluate(async () => {
        const times: number[] = [];
        for (let i = 0; i < 65; i++) {
          times.push(await new Promise<number>(resolve => requestAnimationFrame(resolve)));
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
        }
        return times.slice(5).map((t, index) => t - (times[index + 4] ?? t)).sort((a, b) => a - b);
      });
      console.log(weather, sorted[29], sorted[56], sorted[59]);
      state = visit(result.state, 'border', pack);
    }
    expect(seen.size).toBe(4);
  });
}
