import { expect, test } from '@playwright/test';
import { build } from 'vite';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from '../tests/fixtures/expedition.ts';
import { corridor } from '../tests/fixtures/pass.ts';

declare const distanceProbe: typeof import('./drawDistance.ts');

test('원경의 문 전환과 폭풍 고개 후퇴·회전을 같은 렌더러로 측정한다', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const pack = getNodeContentPack();
  const sample = (state: ExperimentalClockState) => {
    const { map, explored } = getCurrentFloorState(state.game);
    return { view: observeExperimentalClock(state, pack).observation, floor: { map, explored } };
  };
  const closed = sample(corridor(true)), open = sample(corridor());
  expect(closed.floor.explored).toEqual(open.floor.explored);
  expect(closed.view.tiles).toEqual(open.view.tiles);
  const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'ranger'), pack);
  const storm = sample(visit(start, 'sc_storm_1'));
  // 진단 전용 진입점은 배포 번들과 파일 시스템에 남기지 않는다.
  const output = await build({ configFile: false, logLevel: 'error', build: {
    write: false, lib: { entry: 'e2e/drawDistance.ts', formats: ['iife'], name: 'distanceProbe' },
  } });
  const result = Array.isArray(output) ? output[0] : output;
  if (!result || !('output' in result)) throw new Error('검증 번들 없음');
  const chunk = result.output.find(file => file.type === 'chunk');
  if (!chunk) throw new Error('렌더러 없음');
  await page.setViewportSize({ width: 960, height: 540 });
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ content: chunk.code });
  const report = await page.evaluate(({ closed, open, storm }) => distanceProbe.measure(closed, open, storm),
    { closed, open, storm });
  console.log('원경 프레임 ms', process.platform, browser.version(), JSON.stringify(report.timings));
  expect(report.lamps).toEqual(Array.from({ length: 2 }, () => [true, true, true, true]));
  expect(report.changed).toBe(true);
  expect(report.restored).toBe(true);
});
