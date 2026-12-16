import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from '../tests/fixtures/expedition.ts';
import { corridor } from '../tests/fixtures/pass.ts';

declare const distanceProbe: typeof import('./drawDistance.ts');

async function installRenderer(page: Page) {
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
}

test('지옥 마실에서 지형을 전부 드러내도 중정과 감옥의 그리기 버퍼를 넘지 않는다', async ({ page }) => {
  await installRenderer(page);
  const pack = getNodeContentPack();
  for (const [id, seed] of [['practice_02', 'field-1'], ['practice_03', 'field-102']] as const) {
    const state = startAdventure(createNewRun(seed, pack, undefined, id, 'orc'), pack);
    const { map } = getCurrentFloorState(state.game);
    if (!map.ground) throw new Error(id + ' 전장 바닥 누락');
    const view = observeExperimentalClock(state, pack).observation;
    // 정상 게임에서 보이지 않을 벽 내부까지 넣는 상한 진단이다. 플레이어 관찰은 손대지 않는다.
    const result = await page.evaluate(input => distanceProbe.fullField(input),
      { ...view, tiles: map.tiles, ground: map.ground });
    expect(result, id).toBe(true);
  }
});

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
  await installRenderer(page);
  const report = await page.evaluate(({ closed, open, storm }) => distanceProbe.measure(closed, open, storm),
    { closed, open, storm });
  console.log('원경 프레임 ms', process.platform, browser.version(), JSON.stringify(report.timings));
  expect(report.lamps).toEqual(Array.from({ length: 2 }, () => [true, true, true, true]));
  expect(report.changed).toBe(true);
  expect(report.restored).toBe(true);
});
