import { approach, firstRise } from '../tools/stroll/wyvern.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { expect, test as browserTest } from '@playwright/test';
import { build } from 'vite';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from '../tests/fixtures/expedition.ts';
import { makeEnemy } from '../tests/fixtures/openArena.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { corridor, corridorTarget } from '../tests/fixtures/pass.ts';

declare const distanceProbe: typeof import('./drawDistance.ts');

/**
 * 진단용 렌더러를 메모리에서 빌드한다.
 * @throws 실행 가능한 번들이 없으면 중단한다.
 */
async function buildRenderer() {
  // 진단 전용 진입점은 배포 번들과 파일 시스템에 남기지 않는다.
  const output = await build({ configFile: false, logLevel: 'error', build: {
    write: false, lib: { entry: 'e2e/drawDistance.ts', formats: ['iife'], name: 'distanceProbe' },
  } });
  const result = Array.isArray(output) ? output[0] : output;
  if (!result || !('output' in result)) throw new Error('검증 번들 없음');
  const chunk = result.output.find(/** 빌드 결과에서 페이지에 삽입할 코드 청크를 찾는다. */ file => file.type === 'chunk');
  if (!chunk) throw new Error('렌더러 없음');
  return chunk.code;
}

// 같은 진단 번들을 동시에 여러 번 빌드하지 않는다. 페이지와 WebGL 문맥은 검사마다 새로 만든다.
const test = browserTest.extend<{}, { rendererCode: string }>({
  rendererCode: [async ({}, use) => use(await buildRenderer()), { scope: 'worker' }],
});
test.describe.configure({ mode: 'default' });
test.beforeEach(async ({ page, rendererCode }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ content: rendererCode });
});

test('지옥 마실에서 전장별 벽면·장식을 전부 드러내도 그리기 버퍼를 넘지 않는다',
  /** 부조가 많은 전장 전체를 공개한 화면을 그려 WebGL 오류가 없는지 확인한다. */
  async ({ page }) => {
    const pack = getNodeContentPack();
    const fields = [
      ['practice_02', 'field-1'], ['practice_03', 'field-102'], ['practice_03', 'field-5'],
      ['practice_04', 'field-94'], ['practice_05', 'field-80'], ['practice_06', 'field-63'],
      ['practice_07', 'field-1'], ['practice_08', 'field-104'],
    ] as const;
    const views = fields.map(([id, seed]) => {
      const state = startAdventure(createNewRun(seed, pack, undefined, id, 'orc'), pack);
      const { map } = getCurrentFloorState(state.game);
      if (!map.ground) throw new Error(id + ' 전장 바닥 누락');
      const view = observeExperimentalClock(state, pack).observation;
      // 정상 게임에서 보이지 않을 벽 내부까지 넣는 상한 진단이다. 플레이어 관찰은 손대지 않는다.
      return { ...view, tiles: map.tiles, ground: map.ground };
    });
    const results = await page.evaluate(input => distanceProbe.fullFields(input), views);
    for (const [i, field] of fields.entries()) expect(results[i], field.join(' · ')).toBe(true);
  });

test('원경의 문 전환과 폭풍 고개 후퇴·회전을 같은 렌더러로 측정한다',
  /** 문 개폐와 고개 이동을 그려 표본 변화·복구와 조명, 프레임 간격을 측정한다. */
  async ({ page, browser }) => {
    test.setTimeout(120_000);
    const pack = getNodeContentPack();
    /** 관찰과 원경 진단용 실제 지도·기억을 분리해 전달한다. */
    const sample = (state: ExperimentalClockState) => {
      const { map, explored } = getCurrentFloorState(state.game);
      return { view: observeExperimentalClock(state, pack).observation, floor: { map, explored } };
    };
    const closed = sample(corridor(true)), open = sample(corridor());
    expect(closed.floor.explored).toEqual(open.floor.explored);
    expect(closed.view.tiles).toEqual(open.view.tiles);
    const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'ranger'), pack);
    const storm = sample(visit(start, 'sc_storm_1'));
    const entry = replayClock(start, approach, pack);
    if (!entry.ok) throw new Error(entry.reason);
    const battle = Array.from({ length: 44 }, (_, i) => {
      const frame = replayClock(entry.state, [{ command: 'advance', at: firstRise + i * 75 }], pack);
      if (!frame.ok) throw new Error(frame.reason);
      return sample(frame.state);
    });
    expect(battle.some(frame => frame.view.fire?.live)).toBe(true);
    const report = await page.evaluate(
      /** 같은 페이지 문맥에서 두 복도와 폭풍 고개의 측정값을 수집한다. */
      ({ closed, open, storm, battle }) => distanceProbe.measure(closed, open, storm, battle),
      { closed, open, storm, battle });
    console.log('원경 프레임 ms', process.platform, browser.version(), JSON.stringify(report.timings));
    expect(report.lamps).toEqual(Array.from({ length: 2 },
      /** 두 바이옴 각각 네 조건에서 등불이 보여야 한다. */
      () => [true, true, true, true]));
    expect(report.changed).toBe(true);
    expect(report.restored).toBe(true);
  });

test('문틀 양쪽의 등불은 각각 자기 쪽 벽과 바닥만 비춘다', async ({ page }) => {
  const state = corridor();
  const { map, explored } = getCurrentFloorState(state.game);
  const results = await page.evaluate(sample => distanceProbe.reflectedLamp(sample), {
    view: observeExperimentalClock(state, getNodeContentPack()).observation, floor: { map, explored },
  });
  console.log('벽·바닥 반사광', results);
  for (const { front, both } of results) {
    expect(both).toEqual(front);
    expect(front[0]).toBeGreaterThan(20);
    expect(front[1]).toBeGreaterThan(8);
  }
});

test('식별 경계를 왕복해도 조준선에 한 몸만 있고 어깨와 발이 이어진다', async ({ page }) => {
  const base = corridor(), pack = getNodeContentPack();
  const frames = [7.51, 7.49, 7.51].map(distance => {
    const state = corridorTarget(base, distance, [makeEnemy('guard', 3, 18)]);
    const { map, explored } = getCurrentFloorState(state.game);
    const view = observeExperimentalClock(state, pack).observation;
    const path = projectilePath(view, { kind: 'aim', attack: 'shoot', yaw: 0 });
    expect(path?.impacts).toHaveLength(1);
    expect(path?.distance).toBeCloseTo(distance - .37);
    expect(view.visibleEnemies).toHaveLength(distance > 7.5 ? 0 : 1);
    expect(view.outlines ?? []).toEqual(distance > 7.5 ? [{ pos: { x: 3, y: 18 }, foot: 0, scale: 1 }] : []);
    return { view, floor: { map, explored } };
  });
  const [far, near, back] = await page.evaluate(input => distanceProbe.bodyBounds(input), frames);
  if (!far || !near) throw new Error('몸체 표본 부족');
  expect(back).toEqual(far);
  expect(far.right - far.left).toBeGreaterThan(25);
  expect(far.foot - far.top).toBeGreaterThan(55);
  for (const key of ['left', 'right', 'top', 'foot'] as const) {
    expect(Math.abs(far[key] - near[key]), key).toBeLessThanOrEqual(2);
  }
});

test('먼 문틀과 돌출이 시작되는 문틀에 같은 단의 줄눈이 있다', async ({ page }) => {
  const state = corridor();
  const { map, explored } = getCurrentFloorState(state.game);
  const rows = await page.evaluate(sample => distanceProbe.joints(sample), {
    view: observeExperimentalClock(state, getNodeContentPack()).observation, floor: { map, explored },
  });
  for (const contrast of rows) expect(Math.min(...contrast)).toBeGreaterThan(2);
});

test('폭풍 고개의 높은 광장에 선 비룡은 식별 직전에도 날개를 접고 있다', async ({ page }) => {
  const pack = getNodeContentPack();
  const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'ranger'), pack);
  const frames = [10050, 10100].map(at => {
    const result = replayClock(start, [...approach.filter(i => i.at <= at), { at, command: 'advance' }], pack);
    if (!result.ok) throw new Error(result.reason);
    const view = observeExperimentalClock(result.state, pack).observation;
    const { map, explored } = getCurrentFloorState(result.state.game);
    if (at === 10050) {
      expect(view.outlines?.[0]).toMatchObject({ form: 'wyvern', foot: 2 });
      expect(view.ground?.[15]?.[31]).toBeNull();
    } else expect(view.visibleEnemies[0]).toMatchObject({ form: 'wyvern', lift: 0 });
    return { view, floor: { map, explored } };
  });
  const [far, near] = await page.evaluate(input => distanceProbe.bodyBounds(input), frames);
  if (!far || !near) throw new Error('비룡 표본 부족');
  expect(far.span).toBeGreaterThan(65);
  expect(Math.abs(far.span - near.span)).toBeLessThan(6);
  expect(Math.abs(far.foot - near.foot)).toBeLessThan(4);
});

test('시점만 돌려도 화면 밖 생략 전과 같은 지형·조명이 드러난다', async ({ page }) => {
  const pack = getNodeContentPack();
  const state = startAdventure(createNewRun('field-1', pack, undefined, 'practice_04', 'orc'), pack);
  const view = observeExperimentalClock(state, pack).observation;
  const { map, explored } = getCurrentFloorState(state.game);
  const mismatch = await page.evaluate(input => distanceProbe.cameraSweep(input), { view, floor: { map, explored } });
  expect(mismatch).toBeNull();
});
