import { createHash } from 'node:crypto';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { createNewRun, ENGINE_VERSION, getCurrentFloorState } from '../src/engine/step.ts';
import type { DungeonMap } from '../src/engine/types.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { expandField, openedField } from '../src/application/districts.ts';
import type { District } from '../src/application/fieldShape.ts';
import { walking } from '../src/application/fieldPlan.ts';

const pack = getNodeContentPack();
type Measure = 'area' | 'walk' | 'opened' | 'direct' | 'via' | 'enemies';
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** 입구를 원점으로 맞춘다. 여백과 평행 이동만 다른 배치, 높이 차이만 있는 지형은 같은 길이다. */
function terrain(map: DungeonMap) {
  return hash(map.tiles.flatMap((row, y) => row.flatMap((tile, x) =>
    tile === 'wall' ? [] : [[x - map.startPos.x, y - map.startPos.y]])));
}

/** 내부 진단. 직행은 필수 목표 경유, 외곽은 걸어서 가장 먼 보급을 먼저 들른 직교 거리다. */
function survey(course: District) {
  const scene = practices.find(p => p.course === course);
  if (!scene) throw new Error(course);
  const layouts = new Set<string>(), paths = new Set<string>();
  const rejected = [], failed = [];
  const rows: Array<Record<Measure, number> & { seed: string; terrain: string }> = [];
  for (let i = 0; i < 128; i++) {
    const seed = 'field-' + i;
    const game = createNewRun(seed, pack, undefined, scene.id, 'orc');
    const base = getCurrentFloorState(startAdventure(game, pack, 29).game);
    try {
      const { value, reasons } = expandField(base, pack, seed, course, game.classId);
      if (reasons.length) rejected.push({ seed, reasons });
      const { map, enemies, relicPos, groundItems } = value;
      const opened = openedField(value, pack, course);
      const exit = opened.map.exitPos;
      if (!relicPos || !exit) throw new Error(course + ' 목표 누락');
      const fromStart = walking(map, map.startPos);
      const fromGoal = walking(map, relicPos);
      const fromExit = walking(opened.map, exit);
      const direct = fromStart.distance(relicPos) + fromExit.distance(relicPos);
      const via = Math.max(...groundItems.filter(({ pos }) => fromStart.distance(pos) >= 0)
        .map(({ pos }) => fromStart.distance(pos) + fromGoal.distance(pos))) + fromExit.distance(relicPos);
      const signature = terrain(map);
      paths.add(signature);
      layouts.add(hash([signature, enemies, groundItems]));
      rows.push({ seed, terrain: signature.slice(0, 10), area: map.width * map.height, walk: fromStart.count,
        opened: fromExit.count, direct, via, enemies: enemies.length });
    } catch (error) {
      failed.push({ seed, error: String(error) });
    }
  }
  const ranges = (key: Measure) => {
    const values = rows.map(r => r[key]);
    return [Math.min(...values), Math.max(...values)];
  };
  console.log(JSON.stringify({ version: ENGINE_VERSION, pack: pack.version, course, accepted: rows.length,
    paths: paths.size, layouts: layouts.size, rejected, failed, example: rows.slice(0, 2), area: ranges('area'),
    walk: ranges('walk'), opened: ranges('opened'), direct: ranges('direct'), via: ranges('via'), enemies: ranges('enemies') }));
  if (failed.length) process.exitCode = 1;
}

for (const course of ['bridge', 'court', 'market'] as const) survey(course);
