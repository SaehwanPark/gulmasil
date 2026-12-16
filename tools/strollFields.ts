import { createHash } from 'node:crypto';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION, getCurrentFloorState } from '../src/engine/step.ts';
import { ringBell } from '../src/application/court.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { expandCourt } from '../src/application/districts.ts';
import { walking } from '../src/application/fieldPlan.ts';

/** 고정 시드 집합의 내부 진단. 전투를 제외한 직교 거리와 실제 지형·배치 해시를 센다. */
const pack = getNodeContentPack();
const layouts = new Set<string>();
const paths = new Set<string>();
const rejected = [];
const failed = [];
type Measure = 'area' | 'walk' | 'opened' | 'direct' | 'via' | 'enemies';
const rows: Array<Record<Measure, number> & { seed: string; terrain: string }> = [];
for (let i = 0; i < 128; i++) {
  const seed = 'field-' + i;
  const game = createNewRun(seed, pack, undefined, 'practice_02', 'orc');
  const base = getCurrentFloorState(startAdventure(game, pack, 29).game);
  try {
    const { value, reasons } = expandCourt(base, pack, seed, game.classId);
    if (reasons.length) rejected.push({ seed, reasons });
    const { map, enemies, relicPos, groundItems } = value;
    const opened = ringBell(value, pack, true);
    const exit = opened.map.exitPos;
    if (!relicPos || !exit) throw new Error('중정 목표 누락');
    const fromStart = walking(map, map.startPos);
    const fromBell = walking(opened.map, relicPos);
    const fromExit = walking(opened.map, exit);
    const direct = fromStart.distance(relicPos) + fromBell.distance(exit);
    const via = Math.max(...groundItems.filter(({ pos }) => fromStart.distance(pos) >= 0).map(({ pos }) => fromStart.distance(pos) + fromBell.distance(pos))) + fromBell.distance(exit);
    const terrain = createHash('sha256').update(JSON.stringify(map.tiles)).digest('hex');
    paths.add(terrain);
    layouts.add(createHash('sha256').update(JSON.stringify([terrain, enemies, groundItems])).digest('hex'));
    rows.push({ seed, terrain: terrain.slice(0, 10), area: map.width * map.height, walk: fromStart.count,
      opened: fromExit.count, direct, via, enemies: enemies.length });
  } catch (error) {
    failed.push({ seed, error: String(error) });
  }
}
const ranges = (key: Measure) => {
  const values = rows.map(r => r[key]);
  return [Math.min(...values), Math.max(...values)];
};
console.log(JSON.stringify({ version: ENGINE_VERSION, pack: pack.version, course: 'court', accepted: rows.length,
  paths: paths.size, layouts: layouts.size, rejected, failed, example: rows.slice(0, 2), area: ranges('area'),
  walk: ranges('walk'), opened: ranges('opened'), direct: ranges('direct'), via: ranges('via'), enemies: ranges('enemies') }));
if (failed.length) process.exitCode = 1;
