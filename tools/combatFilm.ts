import { chromium, type Browser } from '@playwright/test';
import { ok } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { approach } from './stroll/wyvern.ts';

const pack = getNodeContentPack();
const port = 4179;
type Key = readonly [frame: number, key: string, action?: 'down' | 'up'];

/** 같은 프레임에서는 배열에 적은 순서대로 키를 처리한다. 모든 시각은 재개 후 50ms 단위다. */
function scenes(reduced: boolean) {
  const side = reduced ? 'a' : 'd';
  const turn = reduced ? 'ArrowRight' : 'ArrowLeft';
  const wyvern = replayClock(startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'warrior'), pack),
    [...approach.slice(0, -1), { command: 'advance', at: 10450 }], pack);
  if (!wyvern.ok) throw new Error(wyvern.reason);
  const start = (seed: string, scenario: string, hero = 'warrior') =>
    startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack);
  return [
    { name: 'hound', check: [66, '야생견 · 8 피해'], frames: 80, save: encodeAdventure(start('hound-1', 'deep_campaign'), Math.PI / 2, -.32),
      keys: [[44, 'a', 'down'], [50, 'a', 'up'], [57, 'ArrowRight'], [61, 'f']] },
    { name: 'melee', check: [45, '경직 중'], frames: 60, practice: true, save: encodeAdventure(start('court-1', 'practice_01'), 0, -.25),
      keys: [[0, 'w', 'down'], [34, 'w', 'up'], [34, 'f'], [49, 'f']] },
    { name: 'archery', check: [12, '거리 감쇠'], frames: 60, practice: true, save: encodeAdventure(start('court-1', 'practice_01', 'ranger'), 0, -.03),
      keys: [[5, 't'], [21, 't'], [37, 't']] },
    { name: 'dive', check: [57, '거대 까마귀 · 11 피해'], frames: 80, practice: true,
      save: encodeAdventure(start('wing-1', 'practice_09'), reduced ? Math.PI : 0, reduced ? -.18 : .31),
      keys: [[29, side, 'down'], [37, side, 'up'], [38, turn], [41, turn], [46, 'f'],
        ...[38, 39, 40, 41].flatMap(i => reduced ? [] : [[i, 'ArrowDown'] as const])] },
    { name: 'court', check: [117, '날개 가고일 · 11 피해'], frames: 138, practice: true, save: encodeAdventure(start('court-1', 'practice_02'), 0, -.2),
      keys: [[0, 'w', 'down'], [60, 'w', 'up'], [68, 'd', 'down'], [77, 'd', 'up'],
        [87, 'ArrowLeft'], [93, 'ArrowLeft'], [108, 'f']] },
    { name: 'spell', check: [78, '화상 외 1명'], frames: 108, practice: true, save: encodeAdventure(start('court-1', 'practice_02', 'pyromancer'), 0, -.24),
      keys: [[0, 'w', 'down'], [60, 'w', 'up'], [61, 'x'], [67, 'Enter'], [68, 'd', 'down'], [77, 'd', 'up']] },
    { name: 'wyvern', check: [111, '37/58'], frames: 160, save: encodeAdventure(wyvern.state, 0, -.02),
      keys: [[15, 'ArrowUp'], [20, 'ArrowUp'], [26, 'ArrowUp'], [29, 'd', 'down'], [38, 'd', 'up'],
        [39, 'ArrowUp'], [41, 'ArrowLeft'], [51, 'ArrowDown'], [54, 'ArrowDown'], [57, 'ArrowDown'],
        [59, 'w', 'down'], [59, 'd', 'down'], [60, 'ArrowDown'], [74, 'w', 'up'], [74, 'd', 'up'],
        [75, 'ArrowLeft'], [78, 'f'], [91, 'f'], [104, 'f'], [126, 'd', 'down'], [140, 'd', 'up'], [140, 'ArrowLeft']] },
  ] satisfies { name: string; check: [number, string]; frames: number; practice?: boolean; save: string; keys: Key[] }[];
}

/** 실제 키와 브라우저 저장만 사용한다. 고정 시계 캡처에는 오디오와 실시간 성능 측정이 없다. */
async function film(browser: Browser, reduced: boolean, output: string) {
  const frames = mkdtempSync(join(output, 'frames-'));
  const name = reduced ? 'reduced' : 'standard';
  let index = 0;
  try {
    for (const scene of scenes(reduced)) {
      const viewport = reduced ? { width: 800, height: 480 } : { width: 1152, height: 648 };
      const page = await browser.newPage({ viewport });
      const key = 'gulmasil:adventure:save:v1' + (scene.practice ? ':practice' : '');
      await page.addInitScript(({ key, save, options }) => {
        localStorage.setItem(key, save);
        localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(options));
      }, { key, save: scene.save, options: { ...defaults(reduced), volume: reduced ? 0 : .7 } });
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      const resume = scene.practice ? 'practice' : '1';
      await page.goto('http://127.0.0.1:' + port + '/?mode=adventure&resume=' + resume + '&lang=ko');
      await page.getByText('저장된 모험 · 일시 정지').waitFor();
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
      await page.keyboard.press('p');
      for (let i = 0; i < scene.frames; i++) {
        for (const [at, key, action] of scene.keys) {
          if (i === at) await page.keyboard[action ?? 'press'](key);
        }
        await page.clock.fastForward(50);
        const [frame, cue] = scene.check;
        if (i === frame) ok((await page.locator('body').innerText()).includes(cue), scene.name + ' ' + cue);
        await page.screenshot({ path: join(frames, index++ + '.jpg'), quality: 92 });
      }
      console.log(name, scene.name, index, scene.check);
      await page.close();
    }
    execFileSync('ffmpeg', ['-loglevel', 'error', '-framerate', '20', '-i', join(frames, '%d.jpg'),
      '-vf', 'scale=800:-2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27',
      '-movflags', '+faststart', join(output, name + '.mp4')]);
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
}

const output = mkdtempSync(join(tmpdir(), 'gulmasil-film-'));
console.log(output);
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
try {
  const browser = await chromium.launch();
  try {
    for (const reduced of [false, true]) await film(browser, reduced, output);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
