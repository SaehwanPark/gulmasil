import { z } from 'zod';
import { currentClockRules } from '../src/application/clockRules.ts';
import { createHash } from 'node:crypto';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { createNewRun, ENGINE_VERSION, getCurrentFloorState } from '../src/engine/step.ts';
import type { Coord, DungeonMap } from '../src/engine/types.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { expandField, openedField } from '../src/application/districts.ts';
import { expanded, type District } from '../src/application/fieldShape.ts';
import { walking } from '../src/application/fieldPlan.ts';

const [count = 128] = z.tuple([z.coerce.number().int().min(1).max(4096).optional()]).parse(process.argv.slice(2));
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
  const placements = new Set<string>(), prizes = new Set<string>();
  const rejected = [], failed = [];
  const rows: Array<Record<Measure, number> & { seed: string; terrain: string }> = [];
  for (let i = 0; i < count; i++) {
    const seed = 'field-' + i;
    const game = createNewRun(seed, pack, undefined, scene.id, 'orc');
    const base = getCurrentFloorState(startAdventure(game, pack, 29).game);
    try {
      const { value, reasons } = expandField(base, pack, seed, course, game.classId);
      if (reasons.length) rejected.push({ seed, reasons });
      const { map, enemies, relicPos, groundItems } = value;
      const opened = openedField(value, pack, course);
      const exit = opened.map.exitPos;
      if (!exit) throw new Error(course + ' 출구 누락');
      const fromStart = walking(map, map.startPos);
      const fromExit = walking(opened.map, exit);
      const keeper = enemies.find(e => e.id === value.gateBossId);
      const targets = relicPos ? [relicPos] : keeper ? [keeper.pos] : value.encounters.map(e => e.pos);
      if (!targets.length) throw new Error(course + ' 목표 누락');
      const goals = targets.map(pos => ({
        pos, from: walking(map, pos).distance,
      }));
      const source = opened.relicPos && !relicPos ? walking(opened.map, opened.relicPos) : undefined;
      // 감옥과 요새는 어느 쪽부터 작동해도 된다. 첫 장치에서 두 번째로 갈 때는 여전히 문이 닫혀 있다.
      const remaining = (p: Coord) => Math.min(...goals.map(g => g.from(p) + (course === 'prison' || course === 'fort'
        ? Math.min(...goals.filter(other => other !== g).map(other => g.from(other.pos) + fromExit.distance(other.pos)))
        : source ? source.distance(g.pos) + source.distance(exit) : fromExit.distance(g.pos))));
      const direct = remaining(map.startPos);
      const via = Math.max(...groundItems.filter(({ pos }) => fromStart.distance(pos) >= 0)
        .map(({ pos }) => fromStart.distance(pos) + remaining(pos)));
      const signature = terrain(map);
      // 지형이 다르더라도 같은 적·보급 배치는 한 번만 센다. 입구의 이동과 개체 ID는 무시한다.
      const relative = ({ x, y }: Coord) => [x - map.startPos.x, y - map.startPos.y];
      const placement = hash([
        enemies.map(e => [e.company?.rank ?? e.name, relative(e.pos)]),
        groundItems.map(e => [e.item.defId, relative(e.pos)]),
      ]);
      paths.add(signature);
      placements.add(placement);
      prizes.add(hash(groundItems.filter(g => g.item.rarity === 'rare').map(g => relative(g.pos))));
      layouts.add(hash([signature, placement]));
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
    paths: paths.size, layouts: layouts.size, placements: placements.size, prizes: prizes.size,
    rejected, failed, example: rows.slice(0, 2), area: ranges('area'),
    walk: ranges('walk'), opened: ranges('opened'), direct: ranges('direct'), via: ranges('via'), enemies: ranges('enemies') }));
  if (failed.length) process.exitCode = 1;
}

for (const { course } of practices) if (expanded(course, currentClockRules)) survey(course);
