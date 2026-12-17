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
  const tiles = Array.from({ length: height },
    /** 심층 전장의 각 가로줄을 독립적으로 구성한다. */
    (_, y) => Array.from({ length: width },
    /** 전장 종류별 배치 규칙으로 한 칸의 지형을 정한다. */
    (_, x) => tile(hall, x, y)));
  const ground = tiles.map(
    /** 타일과 같은 크기로 지면과 천장 정보를 구성한다. */
    (row, y) => row.map(
      /** 광산 중앙에 단계적으로 낮아지는 통로를 만들고 나머지는 평평하게 둔다. */
      (_, x) => ({
        level: hall === 'mine' && x > 6 && x < 13 ? -Math.max(0, Math.min(4, 17 - y, y - 5)) / 4 : 0,
        riseX: 0, riseY: 0, ceiling: 4,
      })));
  const map = { width, height, tiles, ground, startPos, exitPos: gate };
  const switches = hall === 'prison' ? [4, 9, 14] : hall === 'mine' ? [4, 9] : [];
  const encounters = switches.map(/** 장치의 열과 전장에 맞는 조우를 배치하며 필수 정의가 없으면 생성을 중단한다. */ x => {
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
    explored: tiles.map(
      /** 새 전장의 탐색 격자를 타일 행에 맞춘다. */
      row => row.map(
        /** 시야 계산 전 모든 칸을 미탐색으로 둔다. */
        () => false)), shop: undefined, forge: undefined, respawnEnabled: false };
}

/** 열리는 지점은 이전에 벽이어서 점유자가 없다. 새 통로는 다시 보일 때 지도에 반영한다. */
export function openHall(floor: FloorState, change: 'gate' | 'crystal' | 'seal'): FloorState {
  const at = anchor(floor.map, startPos);
  const door = at(9, 4), breach = at(6, 8), start = floor.map.startPos;
  const tiles = floor.map.tiles.map(
    /** 장치를 작동시킨 다음 지형을 기존 행과 분리해 만든다. */
    (row, y) => row.map(
      /** 문을 열고 수정이나 봉인에서만 해당하는 추가 통로를 연다. */
      (t, x): TileKind =>
        y === door.y && x === door.x || change === 'crystal' && y === breach.y && x === breach.x ||
        change === 'seal' && y === start.y && Math.abs(x - start.x) === 3 ? 'floor' : t));
  const explored = floor.explored.map(
    /** 통로 개방 후에도 유효한 탐색 기록을 다시 계산한다. */
    (row, y) => row.map(
    /** 타일이 바뀌면 다시 관찰할 때까지 해당 칸의 기억을 지운다. */
    (seen, x) => seen && tiles[y]?.[x] === floor.map.tiles[y]?.[x]));
  return { ...floor, explored, map: { ...floor.map, tiles } };
}
