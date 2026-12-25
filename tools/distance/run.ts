import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { scenes } from './scenes.ts';
import type { setup } from './browser.ts';

declare const distance: { setup: typeof setup };
declare global {
  var probe: Awaited<ReturnType<typeof setup>>;
}

/** 진단 페이지에만 장면과 호출 통계를 노출한다. 빌드별 코드 경로를 분리한다. */
async function bundle(root: string) {
  const output = await build({ configFile: false, logLevel: 'error',
    resolve: { alias: [{ find: /^\.\.\/\.\.\/src\//, replacement: resolve(root, 'src') + '/' }] },
    plugins: [{ name: 'distance-stats', enforce: 'pre', transform(code, id) {
      if (!id.endsWith('/src/adventure/crypt.ts')) return;
      return code.replace('const scene = new THREE.Scene();',
        'const scene = new THREE.Scene(); globalThis.distanceScene = scene; globalThis.distanceRenderer = renderer;');
    } }],
    build: { write: false, lib: { entry: 'tools/distance/browser.ts', formats: ['iife'], name: 'distance' } },
  });
  const result = Array.isArray(output) ? output[0] : output;
  if (!result || !('output' in result)) throw new Error('검증 번들 없음');
  const chunk = result.output.find(file => file.type === 'chunk');
  if (!chunk) throw new Error('렌더러 없음');
  return chunk.code;
}

const [mode, out, names, ...roots] = process.argv.slice(2);
if (!mode || !out || !names || !roots.length || !['capture', 'bench', 'matrix', 'batch', 'shell'].includes(mode)) {
  throw new Error('capture|bench|matrix|batch|shell output scene,scene...|all worktree...');
}
const all = scenes();
const groups = Object.fromEntries(Object.entries(all).filter(([key]) => names === 'all' || names.split(',').includes(key)));
if (names !== 'all' && names.split(',').some(name => !Object.hasOwn(groups, name))) throw new Error(names);
const full = process.env.GULMASIL_DRAW_ALL === '1';
const builds = await Promise.all(roots.map(bundle));
// shell은 Playwright 회귀와 같은 실행 파일, 해상도와 동작 감소를 쓴다. GPU 종류는 결과에 따로 남긴다.
const shell = mode === 'shell';
const browser = await chromium.launch(shell ? {} : { channel: 'chromium' });
try {
  // 화면 읽기는 첫 회차에만, 해당 장면의 시간 표본을 모은 뒤에 수행한다.
  for (let run = 0; run < (mode === 'capture' ? 1 : 3); run++) {
    for (const [index, content] of builds.entries()) {
      const dir = resolve(out, String(index));
      mkdirSync(dir, { recursive: true });
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
      await page.setContent('<body style="margin:0"></body>');
      await page.addScriptTag({ content });
      const gpu = await page.evaluate(async input => {
        globalThis.probe = await distance.setup(input.groups, input.all);
        return probe.gpu;
      }, { groups, all: full });
      console.log(run, index, browser.version(), gpu);
      const results = [];
      for (const width of mode === 'matrix' ? [960, 1920] : [shell ? 960 : 1920]) {
        await page.setViewportSize({ width, height: width * 9 / 16 });
        await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        for (const fov of mode === 'matrix' ? [55, 72, 95] : [72]) {
          for (const low of mode === 'matrix' ? [false, true] : [shell]) {
            for (const [name, frames] of Object.entries(groups)) {
              const params = { name, width, fov, low };
              if (mode === 'batch') {
                // GPU 완료를 확인하는 타이머 한 번의 지연이 짧은 장면의 결과를 좌우하지 않도록 한다.
                const n = 600;
                const mean = await page.evaluate(p => probe.batch(p.name, p.n), { name, n });
                results.push({ ...params, n, mean });
                continue;
              }
              if (mode !== 'capture') {
                const times = await page.evaluate(p => probe.measure(p.name, p.fov, p.low, 60), params);
                results.push({ ...params, times });
                if (mode !== 'matrix' || run > 0) continue;
              }
              for (const i of frames.keys()) {
                const { image, ...stats } = await page.evaluate(p => probe.capture(p.name, p.i, p.fov, p.low, p.png),
                  { ...params, i, png: mode === 'capture' || [0, 1, 2, 3, 4, 7, 9, 10, 11, 14, 16, 21, 24, 31, 36, 45].includes(i) });
                if (stats.width !== width) throw new Error('캔버스 크기 오류');
                if (image) writeFileSync(resolve(dir, [name, width, fov, Number(low), i].join('-') + '.png'), Buffer.from(image, 'base64'));
                results.push({ ...params, i, ...stats });
              }
            }
          }
        }
      }
      writeFileSync(resolve(dir, mode + run + '.json'), JSON.stringify({ gpu, version: browser.version(), full, results }));
      await page.close();
    }
  }
} finally {
  await browser.close();
}
