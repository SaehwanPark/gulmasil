import { decodeAdventure, encodeAdventure } from '../../src/application/adventureSave.ts';
import { observeExperimentalClock, startAdventure } from '../../src/application/experimentalClock.ts';
import { distantScenery } from '../../src/application/scenery.ts';
import { getBrowserContentPack } from '../../src/content/browserPack.ts';
import { createNewRun, ENGINE_VERSION } from '../../src/engine/step.ts';

const pack = getBrowserContentPack();

/** 별도 Vite 번들에서 동기 작업 경계만 측정한다. 팩 로딩과 DOM, WebGL 초기화는 제외한다. */
function sample(scene: 'practice_02' | 'hell_stroll', i: number) {
  const start = performance.now();
  const state = startAdventure(createNewRun('field-' + i, pack, undefined, scene, 'orc'), pack);
  const generated = performance.now();
  const save = encodeAdventure(state);
  const encoded = performance.now();
  if (!decodeAdventure(save, pack)) throw new Error('복원 실패');
  const decoded = performance.now();
  let count = 0;
  for (let j = 0; j < 30; j++) count += observeExperimentalClock(state, pack).observation.visibleEnemies.length;
  const observed = performance.now();
  const floor = state.game.floors[0];
  if (!floor) throw new Error('입구 층 누락');
  const { map, explored } = floor;
  for (let j = 0; j < 10; j++) {
    const pos = { x: map.startPos.x, y: map.startPos.y - j / 10 };
    count += distantScenery(map, pos, explored).length;
  }
  return { generate: generated - start, save: encoded - generated, restore: decoded - encoded,
    observe: (observed - decoded) / 30, scenery: (performance.now() - observed) / 10, count };
}

const results = (['practice_02', 'hell_stroll'] as const).map(scene => {
  const rows = Array.from({ length: 18 }, (_, i) => sample(scene, i)).slice(3);
  const times = ['generate', 'save', 'restore', 'observe', 'scenery'] as const;
  const medianMs = Object.fromEntries(times.map(key => {
    const middle = rows.map(row => row[key]).sort((a, b) => a - b)[7];
    if (middle === undefined) throw new Error('측정 표본 누락');
    return [key, Math.round(middle * 1000) / 1000];
  }));
  return { scene, version: ENGINE_VERSION, medianMs, count: rows.reduce((sum, r) => sum + r.count, 0) };
});
document.body.textContent = JSON.stringify(results);
