import { allowShortScenarios } from './shortScenario.ts';
import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { createExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov, createNewRun, getCurrentFloorState, mergeExplored } from '../src/engine/index.ts';

test.beforeEach(allowShortScenarios);

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`모험 계단 왕복 중 시점과 도착층 시계 · ${reducedMotion}`,
    /** 동작 감소 여부별 계단 왕복에서 시점과 도착 층의 시간 진행을 비교한다. */
    async ({ page }) => {
      const game = createNewRun('travel-1', getNodeContentPack(), undefined, 'deep_gauntlet');
      const pos = getCurrentFloorState(game).map.stairsDownPos;
      if (!pos) throw new Error('하행 계단 누락');
      // 전투와 피격으로 인한 화면 변화를 제외하고 실제 E 전이를 비교한다.
      const visible = computeFov(getCurrentFloorState(game).map, pos, game.player.fovRadius);
      const clock = createExperimentalClock({ ...game, visible, player: { ...game.player, pos },
        floors: game.floors.map(/** 시작 층에서 적을 비우고 계단의 새 시야를 탐색 기억에 합친다. */ floor => floor.depth === 1
          ? { ...floor, enemies: [], explored: mergeExplored(floor.explored, visible) } : floor) });
      await page.addInitScript(
        /** 남쪽을 바라보며 아래로 기울인 계단 위의 저장을 준비한다. */
        raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(clock, Math.PI, -.11));
      await page.setViewportSize({ width: 800, height: 540 });
      await page.emulateMedia({ reducedMotion });
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?mode=adventure&resume=1');
      await page.getByText('저장된 모험 · 일시 정지').waitFor();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      // 300ms까지 표시되는 회복 문구와 손을 제외한 중앙 통로를 비교한다.
      /** 손과 회복 안내를 뺀 중앙 통로 200×125픽셀을 캡처한다. */
      const center = () => page.screenshot({ clip: { x: 300, y: 215, width: 200, height: 125 } });
      for (const floor of [2, 1]) {
        await page.keyboard.press('e');
        await page.clock.fastForward(200);
        await expect(page.locator('header')).toContainText(floor + '층');
        const early = await center();
        await page.clock.fastForward(400);
        await page.clock.fastForward(200);
        const middle = await center();
        expect(early.equals(middle)).toBe(reducedMotion === 'reduce');
        for (let i = 0; i < 3; i++) await page.clock.fastForward(400);
        const arrival = await center();
        await page.clock.fastForward(200);
        expect(arrival.equals(await center())).toBe(true);
        expect(middle.equals(arrival)).toBe(reducedMotion === 'reduce');
      }
      await expect(page.locator('header')).toContainText('4.4 s');
    });
}
