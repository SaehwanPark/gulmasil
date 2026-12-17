import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { visit } from '../tests/fixtures/expedition.ts';

test('서쪽 숲 재방문 네 번의 빛과 날씨, 회전 및 저장 복원',
  /** 서쪽 숲을 네 번 다시 찾아 같은 좌표의 날씨·시점 회전·저장 복원을 비교한다. */
  async ({ page }, info) => {
    test.slow();
    const pack = getNodeContentPack();
    const seen = new Set<string>();
    let state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript(
      /** 날씨 측정을 위해 음량을 끈 상태로 시작한다. */
      settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
      { ...defaults(true), volume: 0 });
    await page.goto('/');
    for (let i = 0; i < 4; i++) {
      state = visit(state, 'forest', pack);
      const start = state.playerReadyAt;
      const from = state.game.player.pos;
      const steps = [...Array.from({ length: from.x - 10 }, /** 10열까지의 서쪽 이동을 칸마다 추가한다. */ () => 'w' as const),
        ...Array.from({ length: from.y - 7 }, /** 7행까지의 북쪽 이동을 칸마다 추가한다. */ () => 'n' as const)];
      const result = replayClock(state, [...steps.map(/** 행동 가능 시각부터 350ms 간격으로 걸음을 제출한다. */ (dir, n) => ({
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
      await page.evaluate(
        /** 해당 날씨에 도달한 모험 상태를 브라우저에 저장한다. */
        data => localStorage.setItem('gulmasil:adventure:save:v1', data), raw);
      await page.goto('/?mode=adventure&resume=1');
      await expect(page.locator('header')).toContainText(weather);
      await page.keyboard.press('p');
      await info.attach(weather, { body: await page.screenshot(), contentType: 'image/png' });
      const sorted = await page.evaluate(/** 오른쪽 회전 중 화면 갱신 간격 60개를 밀리초로 모아 정렬한다. */ async () => {
        const times: number[] = [];
        for (let i = 0; i < 65; i++) {
          times.push(await new Promise<number>(
            /** 다음 애니메이션 프레임의 시각을 받아 측정을 이어간다. */
            resolve => requestAnimationFrame(resolve)));
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
        }
        return times.slice(5).map(
          /** 초기 표본을 제외하고 직전 갱신과의 시간 차를 구한다. */
          (t, index) => t - (times[index + 4] ?? t)).sort(
          /** 중앙·상위·최대 지연을 읽도록 오름차순으로 정렬한다. */
          (a, b) => a - b);
      });
      console.log(weather, sorted[29], sorted[56], sorted[59]);
      state = visit(result.state, 'border', pack);
    }
    expect(seen.size).toBe(4);
  });
