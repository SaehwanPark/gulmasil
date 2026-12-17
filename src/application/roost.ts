import type { ContentPack } from '../content/schema.ts';
import { insideSquare, square } from './wyvernBody.ts';
import type { FloorState, Surface, TileKind } from '../engine/types.ts';
import { guard } from './court.ts';

/** 별도 전리품 추첨 없이 일반 처치 규칙으로 경험치·골드와 드롭을 한 번만 처리한다. */
export function addRoost(floor: FloorState, pack: ContentPack, kind: string): FloorState {
  const def = pack.enemies.get(kind);
  const { ground } = floor.map;
  if (!ground || def?.adventureForm !== 'wyvern') throw new Error('비룡 광장 지형 또는 체형 누락');
  const tiles = floor.map.tiles.map(row => [...row]);
  const levels = ground.map(row => [...row]);
  const air: Surface = { level: 2, riseX: 0, riseY: 0, ceiling: null };
  const passage: Surface = { ...air, ceiling: 4 };
  for (let y = square.north; y <= square.south; y++) {
    const row = tiles[y], surfaces = levels[y];
    if (!row || !surfaces) throw new Error('광장 남북 길이 부족');
    for (let x = 18; x <= square.right; x++) {
      const open = insideSquare({ x, y });
      if (!open && (y < 23 || y > 25)) continue;
      const pillar = (x === 27 || x === 35) && (y === 10 || y === 19);
      const tile: TileKind = pillar ? 'wall' : 'floor';
      row[x] = tile;
      surfaces[x] = open ? air : passage;
    }
  }
  const enemy = { ...guard(pack, kind, square.nest), id: 'roost-' + kind, form: def.adventureForm,
    xpValue: def.xpValue, fireResist: def.fireResist, poisonResist: def.poisonResist };
  return { ...floor, enemies: [...floor.enemies, enemy], map: { ...floor.map, tiles, ground: levels } };
}
