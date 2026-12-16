import { anchor } from './fieldPlan.ts';
import type { ContentPack } from '../content/schema.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import type { FloorState, TileKind } from '../engine/types.ts';
import { guard } from './court.ts';

type Hall = 'prison' | 'mine' | 'doors';
const gate = { x: 9, y: 2 };
const startPos = { x: 9, y: 19 };

/** 북문 앞 가로벽은 목표가 해결될 때까지 닫힌다. */
function tile(hall: Hall, x: number, y: number): TileKind {
  if (!x || !y || x === 18 || y === 21 || y === 4) return 'wall';
  if (x === 9 && y === 2) return 'stairs_exit';
  if (hall === 'prison') {
    if ((x === 6 || x === 12) && y >= 7 && y <= 15) return 'wall';
    if (y === 9 && x % 5 !== 4) return 'wall';
  } else if (hall === 'mine') {
    if (x === 6 && y >= 6 && y <= 15 || x === 13 && y >= 11 && y <= 18) return 'wall';
    if (x >= 10 && x <= 12 && y === 14) return 'fire_trap';
  } else {
    if ((x === 6 || x === 12) && ![7, 11, 15].includes(y)) return 'wall';
    if ((y === 9 || y === 13) && (x < 6 || x > 12)) return 'wall';
  }
  return 'floor';
}

/** 감옥의 세 빗장과 광산의 두 장치는 기존 조사 명령을 사용한다. */
export function buildHall(base: FloorState, pack: ContentPack, hall: Hall): FloorState {
  const width = 19, height = 22;
  const tiles = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => tile(hall, x, y)));
  const ground = tiles.map((row, y) => row.map((_, x) => ({
    level: hall === 'mine' && x > 6 && x < 13 ? -Math.max(0, Math.min(4, 17 - y, y - 5)) / 4 : 0,
    riseX: 0, riseY: 0, ceiling: 4,
  })));
  const map = { width, height, tiles, ground, startPos, exitPos: gate };
  const switches = hall === 'prison' ? [4, 9, 14] : hall === 'mine' ? [4, 9] : [];
  const encounters = switches.map(x => {
    const defId = hall === 'prison' ? 'cell_bolt' : x === 4 ? 'mine_winch' : 'mine_crystal';
    const def = pack.encounters.get(defId);
    if (!def) throw new Error('전장 장치 누락 ' + defId);
    return { defId, id: defId + '-' + x, name: def.name, description: def.description, pos: { x, y: 12 }, resolved: false };
  });
  const enemies = hall === 'prison' ? [guard(pack, 'goblin', { x: 16, y: 8 })]
    : hall === 'mine' ? [guard(pack, 'goblin', { x: 11, y: 8 })]
    : [guard(pack, 'goblin_archer', { x: 15, y: 11 })];
  const potion = pack.items.get('greater_healing_potion');
  if (!potion) throw new Error('곁방 회복약 누락');
  const groundItems = [{ pos: { x: 4, y: 15 }, item: createBaseItemInstance(potion, hall + '-supply') }];
  return { ...base, map, enemies, encounters, groundItems, relicPos: hall === 'doors' ? { x: 9, y: 11 } : undefined,
    explored: tiles.map(row => row.map(() => false)), shop: undefined, forge: undefined, respawnEnabled: false };
}

/** 열리는 지점은 이전에 벽이어서 점유자가 없다. 새 통로는 다시 보일 때 지도에 반영한다. */
export function openHall(floor: FloorState, change: 'gate' | 'crystal' | 'seal'): FloorState {
  const at = anchor(floor.map, startPos);
  const door = at(9, 4), breach = at(6, 8), start = floor.map.startPos;
  const tiles = floor.map.tiles.map((row, y) => row.map((t, x): TileKind =>
    y === door.y && x === door.x || change === 'crystal' && y === breach.y && x === breach.x ||
    change === 'seal' && y === start.y && Math.abs(x - start.x) === 3 ? 'floor' : t));
  const explored = floor.explored.map((row, y) => row.map((seen, x) => seen && tiles[y]?.[x] === floor.map.tiles[y]?.[x]));
  return { ...floor, explored, map: { ...floor.map, tiles } };
}
