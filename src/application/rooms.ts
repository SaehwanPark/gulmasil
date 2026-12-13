import type { ScenarioNodeDefinition } from '../content/schema.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import type { Coord, DungeonMap, FloorState, Surface, TileKind } from '../engine/types.ts';
import { groundWaypoint, headroom } from './ground.ts';

type Pair = NonNullable<ScenarioNodeDefinition['rooms']>;
const width = 21, height = 22;

/** 남북 3칸 폭, 높이 1인 접합부를 공유한다. 각 조각은 180도 회전과 좌우 반전만 허용한다. */
function sample(piece: Pair[number], x: number, y: number) {
  const seam = y === 0 || y === 9;
  const hall = piece === 'hall';
  const column = piece === 'camp' ? (x === 5 || x === 15) && y >= 3 && y <= 5 : hall ? (x === 6 || x === 13) && (y === 4 || y === 6)
    : x >= 7 && x <= 11 && y === 5;
  const side = x < 6 || x > 14;
  const open = seam ? Math.abs(x - 10) <= 1 : x >= 2 && x <= 18 && !column;
  const steps = Math.min(y - 1, 8 - y);
  const level = seam || piece === 'camp' ? 1
    : 1 + (hall ? -1 : 1) * (side ? Math.min(steps, 3) * .25 : steps > 0 ? .75 : 0);
  const surface: Surface = { level, riseX: 0, riseY: 0, ceiling: piece === 'camp' ? null : 4 };
  return { open, surface };
}

/** 적을 처치한 뒤에도 회수할 수 없는 지점이 있으면 조합을 거부한다. */
export function unreachable(map: DungeonMap) {
  const seen = new Set<number>();
  const queue = [map.startPos];
  for (const point of queue) {
    const { x, y } = point;
    const key = y * map.width + x;
    if (seen.has(key)) continue;
    const surface = map.ground?.[y]?.[x];
    if (!surface || !headroom(surface) || map.tiles[y]?.[x] === 'wall') return point;
    seen.add(key);
    for (const next of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
      if (groundWaypoint(map.tiles, map.ground, point, next)) queue.push(next);
    }
  }
  for (const [y, row] of map.tiles.entries()) {
    const x = row.findIndex((tile, x) => tile !== 'wall' && !seen.has(y * map.width + x));
    if (x >= 0) return { x, y };
  }
  return undefined;
}

function layout(pair: Pair, variant: number): DungeonMap {
  const tiles: TileKind[][] = [];
  const ground: Surface[][] = [];
  for (let y = 0; y < height; y++) {
    const row: TileKind[] = [], surfaces: Surface[] = [];
    const upper = y <= 10;
    const piece = upper ? pair[0] : pair[1];
    const turn = Boolean(variant & (upper ? 1 : 2));
    const mirror = Boolean(variant & (upper ? 4 : 8));
    const local = (y - 1) % 10;
    for (let x = 0; x < width; x++) {
      const { open, surface } = sample(piece, turn !== mirror ? 20 - x : x, turn ? 9 - local : local);
      row.push(y > 0 && y < height - 1 && open ? 'floor' : 'wall');
      // 작업장의 북쪽은 낮은 차양이 있어 야외 쪽에만 놓을 수 있다.
      const awning = piece === 'workshop' && (turn ? 9 - local : local) === 0;
      const roof = y === 10 || y === 11;
      surfaces.push(awning && roof && open ? { ...surface, ceiling: 2 } : surface);
    }
    tiles.push(row);
    ground.push(surfaces);
  }
  return { width, height, tiles, ground, startPos: { x: 10, y: 19 } };
}

/** 임의 배치 세 번 뒤 표준 방향을 검사한다. 실패 지점은 콘텐츠 진단용이다. */
export function assemble(pair: Pair, seed: string) {
  let rng = createRng(seed);
  for (let i = 0; i < 3; i++) {
    const roll = nextInt(rng, 0, 15);
    rng = roll.next;
    const map = layout(pair, roll.value ^ 2);
    if (!unreachable(map)) return map;
  }
  const standard = layout(pair, 2);
  const bad = unreachable(standard);
  if (bad) throw new Error(`${pair.join('/')} 보행 불가 (${bad.x},${bad.y})`);
  return standard;
}

/** 공통 생성기가 정한 물량과 ID를 유지하고 입구, 상호작용, 전투 위치를 분리한다. */
export function placeRooms(floor: FloorState, pair: Pair, seed: string, crossing = false, courtyard = false): FloorState {
  const map = assemble(pair, seed);
  const tiles = map.tiles.map(row => [...row]);
  const taken = new Set<number>();
  function reserve(pos: Coord, tile: TileKind = 'floor') {
    const key = pos.y * width + pos.x;
    const row = tiles[pos.y];
    if (!row || row[pos.x] !== 'floor' || taken.has(key)) throw new Error('배치 충돌: ' + floor.nodeId);
    taken.add(key);
    row[pos.x] = tile;
    return pos;
  }
  reserve(map.startPos);
  if (courtyard) reserve({ x: 4, y: 12 });
  const sentry = courtyard && floor.enemies.find(e => !e.isBoss && e.rangedRange);
  const post = sentry && reserve({ x: 8, y: 19 });
  const gates = [{ x: 10, y: 2 }, { x: 3, y: 2 }, { x: 17, y: 2 }, { x: 3, y: 19 }, { x: 17, y: 19 }];
  if (floor.portals?.length === 6) gates.splice(3, 0, { x: 10, y: 18 });
  const portals = floor.portals?.map(portal => {
    const back = floor.map.tiles[portal.pos.y]?.[portal.pos.x] === 'stairs_up';
    const pos = back ? gates.pop() : gates.shift();
    if (!pos) throw new Error('관문 수 초과: ' + floor.nodeId);
    return { ...portal, pos: reserve(pos, back ? 'stairs_up' : 'stairs_down') };
  });
  const exitPos = floor.map.exitPos && reserve({ x: 10, y: 1 }, 'stairs_exit');
  const shop = floor.shop && { ...floor.shop, pos: reserve({ x: 6, y: 18 }) };
  const forge = floor.forge && { ...floor.forge, pos: reserve({ x: 14, y: 18 }) };
  // 첫 지역 사건은 남쪽 진입로에서 보고 지나칠 수 있게 둔다.
  const first = floor.encounters.length ? reserve({ x: 9, y: 19 }) : undefined;
  if (crossing) reserve({ x: 10, y: 17 }, 'spike_trap');
  const ground = crossing ? map.ground?.map((row, y) => row.map((s, x) =>
    (y === 17 || y === 18) && x === 10 ? { ...s, crossing: true as const } : s)) : map.ground;
  const second = floor.encounters.length > 1 ? reserve({ x: 11, y: 19 }) : undefined;
  const guard = floor.enemies.some(e => e.isBoss) && reserve({ x: 10, y: pair[1] === 'camp' ? 13 : 9 });
  const free = tiles.flatMap((row, y) => row.flatMap((tile, x) =>
    tile === 'floor' && y >= 3 && y <= 17 && y !== 10 && y !== 11 && !taken.has(y * width + x) ? [{ x, y }] : []));
  let rng = createRng(seed + '/contents');
  function place(tile: TileKind = 'floor') {
    const roll = nextInt(rng, 0, free.length - 1);
    rng = roll.next;
    const [pos] = free.splice(roll.value, 1);
    if (!pos) throw new Error('지역 배치 공간 부족: ' + floor.nodeId);
    return reserve(pos, tile);
  }
  const encounters = floor.encounters.map((entry, i) => ({ ...entry, pos: i === 0 && first ? first : i === 1 && second ? second : place() }));
  const enemies = floor.enemies.map(enemy => ({ ...enemy, pos: enemy.isBoss && guard ? guard : enemy === sentry && post ? post : place() }));
  const groundItems = floor.groundItems.map(item => ({ ...item, pos: place() }));
  for (const row of floor.map.tiles) for (const tile of row) {
    if (tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap') place(tile);
  }
  return { ...floor, map: { ...map, tiles, ground, exitPos }, portals, encounters, enemies, groundItems, shop, forge,
    relicPos: floor.relicPos && place() };
}

/** 도르래를 수리한 뒤 작업대 중앙에 양방향 계단을 단다. 기존 물품과 조우는 이동하지 않는다. */
export function lowerStairs(floor: FloorState): FloorState {
  const { ground, tiles } = floor.map;
  if (!ground) throw new Error('작업장 보행면 누락');
  const steps = ground.map((row, y) => row.map((s, x) => x === 10 && y >= 3 && y <= 8
    ? { ...s, level: 1 + Math.min(y - 2, 9 - y) / 4 } : s));
  const open = tiles.map((row, y) => row.map((tile, x) => x === 10 && y >= 3 && y <= 8 && tile === 'wall' ? 'floor' : tile));
  return { ...floor, map: { ...floor.map, ground: steps, tiles: open } };
}
