import { patrols, type Patrol } from '../content/patrol.ts';
import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Actor, type Coord, type FloorState } from '../engine/types.ts';
import { computeFov } from '../engine/fov.ts';
import { guard } from './court.ts';
import { clearPath } from './direct.ts';
import { transformEnemy } from './encounterForms.ts';
import { groundWaypoint } from './ground.ts';

/** 생성과 복원이 같은 전장·층에만 명단을 허용한다. */
export function patrolAt(scenario: ScenarioDefinition | undefined, floor: FloorState, course?: string) {
  if (course === 'court' || course === 'gallery') return course;
  if (floor.nodeId) return scenario?.graph?.nodes.find(n => n.id === floor.nodeId)?.adventurePatrol;
  return floor.depth === 2 ? scenario?.adventurePatrol : undefined;
}

function distance(a: Coord, b: Coord) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** 입구·보상·함정·문은 예약할 수 없다. */
function available(floor: FloorState, p: Coord) {
  return floor.map.tiles[p.y]?.[p.x] === 'floor' && !sameCoord(floor.map.startPos, p) &&
    ![floor.relicPos, floor.shop?.pos, floor.forge?.pos].some(q => q && sameCoord(q, p)) &&
    ![...floor.enemies, ...floor.groundItems, ...floor.encounters].some(e => sameCoord(e.pos, p));
}

/** 좁은 출발점은 두 적으로 막지 않는다. 사수의 위치는 입구 옆으로 한두 걸음 물러나면 숨을 수 있는 곳을 우선한다. */
function entrance(floor: FloorState, paired: boolean) {
  const { tiles, ground, startPos: start } = floor.map;
  const exits = DIRECTIONS.map(dir => offsetCoord(start, dir)).filter(p =>
    available(floor, p) && groundWaypoint(tiles, ground, start, p));
  if (paired && exits.length < 5) return [];
  const spots: Coord[] = [];
  for (let y = start.y - 6; y <= start.y + 6; y++) {
    for (let x = start.x - 6; x <= start.x + 6; x++) {
      const p = { x, y };
      if (distance(p, start) >= 2 && distance(p, start) <= 6 && available(floor, p) &&
        clearPath(tiles, start, p)) spots.push(p);
    }
  }
  const cost = (p: Coord, ideal: number) => Math.abs(distance(start, p) - ideal);
  const front = spots.sort((a, b) => cost(a, 3) - cost(b, 3))[0];
  if (!front || !paired) return front ? [front] : [];
  const score = (p: Coord) => cost(p, 4.5) + (exits.some(q => !clearPath(tiles, p, q)) ? 0 : 3);
  const back = spots.filter(p => distance(front, p) >= 1.5 && distance(start, p) >= 3.5)
    .sort((a, b) => score(a) - score(b))[0];
  return back ? [front, back] : [];
}

function positions(floor: FloorState, post: Patrol) {
  const { x, y } = floor.map.startPos;
  switch (post) {
    case 'den': case 'hive': return entrance(floor, post === 'den');
    case 'summit': return [{ x: 10, y: 6 }];
    case 'valley': return [{ x: 4, y: 18 }, { x: 7, y: 18 }];
    case 'court': return [{ x: x - 1, y: y - 15 }, { x: x + 1, y: y - 15 }];
    case 'gallery': return [{ x: x + 14, y: y + 8 }, { x: x + 16, y: y + 8 }];
  }
}

/** 고개 사수와 첫 망령은 보존한다. 혼합전 바로 뒤에 있던 병력은 골짜기 북단으로 물린다. */
function clearValley(floor: FloorState): FloorState {
  const north: Coord[] = [];
  for (let y = 6; y <= 10; y++) {
    for (let x = 3; x <= 8; x++) {
      if (available(floor, { x, y })) north.push({ x, y });
    }
  }
  return { ...floor, enemies: floor.enemies.map(e =>
    !e.form && e.pos.x <= 8 && e.pos.y >= 12 ? { ...e, pos: north.shift() ?? e.pos } : e) };
}

/** 무작위 방에서 소개할 적 외에 입구 사선에 남은 순찰병은 가장 가까운 시야 밖으로 물린다. */
function clearEntry(floor: FloorState, keep: readonly Actor[], radius: number) {
  const { map } = floor;
  const visible = computeFov(map, map.startPos, radius);
  const taken: Coord[] = [];
  const enemies = floor.enemies.map(e => {
    if (keep.includes(e) || !visible[e.pos.y]?.[e.pos.x] || e.isBoss) return e;
    let best: Coord | undefined;
    for (let y = 1; y < map.height - 1; y++) {
      for (let x = 1; x < map.width - 1; x++) {
        const p = { x, y };
        if (visible[y]?.[x] || distance(p, map.startPos) <= e.fovRadius + 1 ||
          best && distance(best, e.pos) <= distance(p, e.pos) || !available(floor, p) || taken.some(q => sameCoord(p, q))) continue;
        best = p;
      }
    }
    if (!best) return e;
    taken.push(best);
    return { ...e, pos: best };
  });
  return { ...floor, enemies };
}

/** 전장 최초 생성 중에만 호출한다. 두 자리 중 하나라도 없으면 무리 전체를 생략한다. */
export function placePatrol(floor: FloorState, pack: ContentPack, post: Patrol | undefined, entrySight?: number): FloorState {
  if (!post) return floor;
  const group = patrols[post];
  const spots = positions(floor, post);
  if (spots.length !== group.length || !spots.every(p => available(floor, p))) return floor;
  const slots = floor.enemies.filter(e => !e.isBoss && !e.eliteTrait && !e.stature && e.tier === 'minion' &&
    (post === 'court' || post === 'gallery' ? e.company?.rank === 'soldier'
      : post !== 'valley' || e.flight !== 'dive' && !(e.pos.x === 14 && e.pos.y === 16)));
  // 골짜기의 전투를 바꿀 때 능선 병력은 가능한 한 그대로 남긴다.
  const gap = (e: Actor) => (post === 'valley' && e.pos.x >= 12 ? 20 : 0) + Math.min(...spots.map(p => distance(p, e.pos)));
  slots.sort((a, b) => gap(a) - gap(b));
  const enemies = [...floor.enemies];
  const groupActors: Actor[] = [];
  for (const [i, [id]] of group.entries()) {
    const pos = spots[i], def = pack.enemies.get(id);
    if (!pos || !def) return floor;
    if (post === 'summit') {
      const actor = guard(pack, id, pos);
      enemies.push({ ...actor, id: 'summit-' + id, form: def.adventureForm });
    } else {
      const slot = slots[i];
      if (!slot) return floor;
      const member = transformEnemy({ ...slot, company: undefined, flight: undefined }, def, pos);
      enemies[enemies.indexOf(slot)] = member;
      groupActors.push(member);
    }
  }
  const arranged = { ...floor, enemies };
  if (entrySight !== undefined) return clearEntry(arranged, groupActors, entrySight);
  return post === 'valley' ? clearValley(arranged) : arranged;
}
