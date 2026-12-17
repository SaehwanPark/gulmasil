import { chromium, type Browser, type Page } from '@playwright/test';
import { build } from 'vite';
import { z } from 'zod';
import { decodeAdventure } from '../src/application/adventureSave.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';

const ports = z.array(z.coerce.number().int().min(1).max(65535)).parse(process.argv.slice(2));
const pack = getNodeContentPack();
const viewport = { width: 1280, height: 720 };
const seed = 'field-1';

/** 최근접 순위, 단위 ms. 브라우저 표시 정밀도에 맞춰 소수 첫째 자리까지 기록한다. */
function percentile(times: readonly number[], p: number) {
  const n = [...times].sort(
    /** 최근접 순위에 해당하는 프레임 간격을 찾도록 표본 사본을 오름차순으로 정렬한다. */
    (a, b) => a - b)[Math.ceil(times.length * p) - 1];
  if (n === undefined) throw new Error('프레임 표본 없음');
  return Math.round(n * 10) / 10;
}

/** 페이지 탐색 시작부터 키보드로 시작 가능한 정지 화면까지. 번들과 렌더러 초기화 시간을 포함한다. */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.locator('.pause').waitFor();
  const at = await page.evaluate(
    /** 페이지 탐색 이후 정지 화면을 처음 감지한 시각(ms)을 읽는다. */
    () => performance.getEntriesByName('stroll-ready')[0]?.startTime);
  if (at === undefined) throw new Error('시작 화면 미관찰');
  return at;
}

/** 실제 키를 누르는 동안의 RAF 간격만 모은다. 저장은 움직임이 끝난 다음 별도로 한다. */
async function move(page: Page, key: string, duration: number) {
  await page.evaluate(/** 브라우저에서 방향별 프레임 계측을 시작하고 키 입력을 받을 수 있게 즉시 반환한다. */ direction => {
    void (/** 정지 표시가 생길 때까지 연속 애니메이션 프레임 사이의 간격을 기록한다. */ async () => {
      let t: number | undefined;
      while (!performance.getEntriesByName('stop-' + direction).length) {
        const next = await new Promise<number>(
          /** 기준 시각을 별도로 추정하지 않고 다음 프레임의 타임스탬프를 받는다. */
          resolve => requestAnimationFrame(resolve));
        if (t !== undefined) performance.measure('frame-' + direction, { start: t, end: next });
        t = next;
      }
    })();
  }, key);
  await page.keyboard.down(key);
  await page.waitForTimeout(duration);
  await page.keyboard.up(key);
  return page.evaluate(/** 키 해제 후 해당 방향의 측정을 멈추고 모인 간격들을 반환한다. */ direction => {
    performance.mark('stop-' + direction);
    return performance.getEntriesByName('frame-' + direction).map(
      /** 판정 시간과 분리한 프레임 소요 밀리초만 추린다. */
      e => e.duration);
  }, key);
}

/** 동일한 브라우저와 시드에서 준비 실행 후 진입·이어하기·전진·후진을 다섯 번씩 측정한다. */
async function measure(browser: Browser, port: number, scenario: 'practice_02' | 'hell_stroll') {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(10_000);
  const practice = scenario === 'practice_02';
  const base = 'http://localhost:' + port + '/?mode=adventure&';
  const entry = base + 'scenario=' + scenario + '&hero=orc&seed=' + seed;
  const resume = base + 'resume=' + (practice ? 'practice' : '1');
  const key = 'gulmasil:adventure:save:v1' + (practice ? ':practice' : '');
  const label = practice ? '연습 저장' : '모험 저장';
  /**
   * 정지 화면에서 저장 버튼을 누른 후 슬롯을 검증하고 저장 크기와 이동·교전 상태를 수집한다.
   * @throws Error - 저장 복원이나 입구 확인에 실패했을 때.
   */
  async function save() {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByText(label + ' 완료', { exact: true }).waitFor();
    const raw = await page.evaluate(/** 연습과 전편 중 측정 중인 저장 슬롯 원문만 읽는다. */ k => localStorage.getItem(k), key);
    const decoded = raw && decodeAdventure(raw, pack);
    if (!raw || !decoded || decoded.state.game.scenarioId !== scenario) throw new Error('저장 복원 실패');
    const { game, timeMs, enemies, rules } = decoded.state;
    const start = game.floors[0]?.map.startPos;
    if (!start) throw new Error('입구 누락');
    const active = enemies.filter(
      /** 저장 시점에 공격을 준비하거나 최근 직접 목격한 적을 사후 진단에 포함한다. */
      e => e.windup || e.sighting && !e.sighting.impact && timeMs - e.sighting.at <= 600);
    return { rules, bytes: Buffer.byteLength(raw), timeMs, hp: game.player.hp,
      distance: Math.hypot(start.x - game.player.pos.x, start.y - game.player.pos.y), active: active.length };
  }
  await page.addInitScript(/** 페이지 스크립트 실행 전 정지 화면이 나타나는 순간을 감지하도록 등록한다. */ () => {
    const observer = new MutationObserver(/** 최초 정지 화면에서 성능 표식을 한 번 남기고 감시를 해제한다. */ () => {
      if (!document.querySelector('.pause')) return;
      performance.mark('stroll-ready');
      observer.disconnect();
    });
    observer.observe(document, { subtree: true, childList: true });
  });
  await open(page, entry);
  const starts = [], restores = [], forward = [], backward = [], trips = [];
  const ms = practice ? 2400 : 1200;
  for (let i = 0; i < 5; i++) {
    starts.push(await open(page, entry));
    const initial = await save();
    restores.push(await open(page, resume));
    await page.keyboard.press('p');
    forward.push(...await move(page, 'w', ms));
    await page.keyboard.press('p');
    const out = await save();
    await page.keyboard.press('p');
    backward.push(...await move(page, 's', ms));
    await page.keyboard.press('p');
    trips.push({ initial, out, back: await save() });
  }
  await page.close();
  /** 밀리초 표본을 개수·중앙값·95백분위수·최댓값으로 요약한다. */
  const frames = (a: number[]) => ({ n: a.length, median: percentile(a, .5), p95: percentile(a, .95), max: percentile(a, 1) });
  console.log(JSON.stringify({ port, chromium: browser.version(), viewport, scenario, seed, ms,
    start: frames(starts), restore: frames(restores), forward: frames(forward), backward: frames(backward), trips }));
}

// 포트를 생략하면 같은 소스의 엔진을 격리한다. 배포 파일이나 게임 내 진단 API를 만들지 않는다.
/**
 * 배포 파일을 만들지 않고 동기 초기화 측정 코드를 별도로 번들링해 빈 브라우저 페이지에서 실행한다.
 * @throws Error - 실행할 번들이나 측정 결과가 없는 경우.
 */
async function startup(browser: Browser) {
  const bundled = await build({ configFile: false, logLevel: 'error', build: { write: false,
    lib: { entry: 'tools/stroll/startup.ts', formats: ['iife'], name: 'Timing' } } });
  const output = Array.isArray(bundled) ? bundled[0] : bundled;
  const script = output && 'output' in output && output.output.find(
    /** 브라우저에 삽입할 실행 코드 청크를 산출물에서 찾는다. */
    chunk => chunk.type === 'chunk');
  if (!script) throw new Error('계측 번들 누락');
  const page = await browser.newPage({ viewport });
  await page.addScriptTag({ content: script.code });
  const result = await page.locator('body').textContent();
  if (!result) throw new Error('브라우저 측정 실패');
  console.log(result);
  await page.close();
}

const browser = await chromium.launch({ channel: 'chromium' });
try {
  if (!ports.length) await startup(browser);
  for (const port of ports) {
    for (const scene of ['practice_02', 'hell_stroll'] as const) await measure(browser, port, scene);
  }
} finally {
  await browser.close();
}
