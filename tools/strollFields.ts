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
/** 경로·배치 표본을 JSON 원문에 대한 SHA-256 값으로 구별한다. */
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** 입구를 원점으로 맞춘다. 여백과 평행 이동만 다른 배치, 높이 차이만 있는 지형은 같은 길이다. */
function terrain(map: DungeonMap) {
  return hash(map.tiles.flatMap(
    /** 지형의 행 순서를 유지하며 벽 이외의 좌표를 펼친다. */
    (row, y) => row.flatMap(
      /** 이동 가능한 모양을 비교하도록 벽을 빼고 입구 상대 좌표로 옮긴다. */
      (tile, x) =>
        tile === 'wall' ? [] : [[x - map.startPos.x, y - map.startPos.y]])));
}

/** 내부 진단. 직행은 필수 목표 경유, 외곽은 걸어서 가장 먼 보급을 먼저 들른 직교 거리다. */
function survey(course: District) {
  const scene = practices.find(/** 전장 종류와 대응하는 연습 시나리오를 찾는다. */ p => p.course === course);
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
      const keeper = enemies.find(/** 출구 봉인을 지키는 개체를 초기 적 명단에서 찾는다. */ e => e.id === value.gateBossId);
      const targets = relicPos ? [relicPos] : keeper ? [keeper.pos] : value.encounters.map(
        /** 유물과 수호자가 없으면 조우 위치를 필수 목표 후보로 사용한다. */
        e => e.pos);
      if (!targets.length) throw new Error(course + ' 목표 누락');
      const goals = targets.map(/** 각 필수 목표에서 출발하는 도보 거리 함수를 미리 계산한다. */ pos => ({
        pos, from: walking(map, pos).distance,
      }));
      const source = opened.relicPos && !relicPos ? walking(opened.map, opened.relicPos) : undefined;
      // 감옥과 요새는 어느 쪽부터 작동해도 된다. 첫 장치에서 두 번째로 갈 때는 여전히 문이 닫혀 있다.
      /** 지정한 칸부터 필수 목표와 출구를 지나는 가장 짧은 도보 거리를 구한다. */
      const remaining = (p: Coord) => Math.min(...goals.map(
        /** 첫 목표를 바꾸며 전장에 필요한 후속 장치나 유물 경유 거리까지 합친다. */
        g => g.from(p) + (course === 'prison' || course === 'fort'
          ? Math.min(...goals.filter(
            /** 두 장치가 필요한 전장에서는 이미 들른 첫 장치를 제외한다. */
            other => other !== g).map(
            /** 두 장치 사이는 닫힌 지도, 마지막 장치 이후는 열린 지도의 거리를 쓴다. */
            other => g.from(other.pos) + fromExit.distance(other.pos)))
          : source ? source.distance(g.pos) + source.distance(exit) : fromExit.distance(g.pos))));
      const direct = remaining(map.startPos);
      const via = Math.max(...groundItems.filter(
        /** 출발 시점에 걸어서 도달할 수 있는 보급만 비교한다. */
        ({ pos }) => fromStart.distance(pos) >= 0)
        .map(
          /** 입구에서 보급까지와 보급에서 목표를 거쳐 출구까지의 거리를 합친다. */
          ({ pos }) => fromStart.distance(pos) + remaining(pos)));
      const signature = terrain(map);
      // 지형이 다르더라도 같은 적·보급 배치는 한 번만 센다. 입구의 이동과 개체 ID는 무시한다.
      /** 입구 위치 차이를 상쇄하도록 배치 좌표의 원점을 통일한다. */
      const relative = ({ x, y }: Coord) => [x - map.startPos.x, y - map.startPos.y];
      const placement = hash([
        enemies.map(
          /** 적 개체 ID를 제외하고 계급 또는 이름과 상대 위치를 비교한다. */
          e => [e.company?.rank ?? e.name, relative(e.pos)]),
        groundItems.map(/** 보급 배치는 물품 정의 ID와 입구 기준 좌표로 식별한다. */ e => [e.item.defId, relative(e.pos)]),
      ]);
      paths.add(signature);
      placements.add(placement);
      prizes.add(hash(groundItems.filter(
        /** 일반 보급을 제외해 희귀 보상이 놓인 위치만 집계한다. */
        g => g.item.rarity === 'rare').map(
        /** 희귀 보상을 입구 기준으로 옮겨 평행 이동으로 생기는 중복을 없앤다. */
        g => relative(g.pos))));
      layouts.add(hash([signature, placement]));
      rows.push({ seed, terrain: signature.slice(0, 10), area: map.width * map.height, walk: fromStart.count,
        opened: fromExit.count, direct, via, enemies: enemies.length });
    } catch (error) {
      failed.push({ seed, error: String(error) });
    }
  }
  /** 감사에 성공한 배치에서 지표별 최솟값과 최댓값을 구한다. */
  const ranges = (key: Measure) => {
    const values = rows.map(/** 모든 시드에서 같은 측정 항목을 뽑는다. */ r => r[key]);
    return [Math.min(...values), Math.max(...values)];
  };
  console.log(JSON.stringify({ version: ENGINE_VERSION, pack: pack.version, course, accepted: rows.length,
    paths: paths.size, layouts: layouts.size, placements: placements.size, prizes: prizes.size,
    rejected, failed, example: rows.slice(0, 2), area: ranges('area'),
    walk: ranges('walk'), opened: ranges('opened'), direct: ranges('direct'), via: ranges('via'), enemies: ranges('enemies') }));
  if (failed.length) process.exitCode = 1;
}

for (const { course } of practices) if (expanded(course, currentClockRules)) survey(course);
