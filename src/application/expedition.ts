import type { ContentPack } from '../content/schema.ts';
import { computeFov } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Coord, FloorState, GameState, Surface, TileKind } from '../engine/types.ts';

/** 전당 북쪽 단상. 서쪽은 네 턱, 동쪽은 연속 경사로 올라간다. */
function sanctuary(x: number, y: number) {
  const hall = x >= 2 && x <= 18 && y >= 2 && y <= 15;
  const passage = Math.abs(x - 10) <= 1 && y >= 16 && y <= 20;
  const pillar = (x === 7 || x === 13) && (y === 8 || y === 13);
  const west = x >= 4 && x <= 6;
  const east = x >= 14 && x <= 16;
  const level = y <= 6 ? 1 : west ? Math.max(0, 10 - y) / 4 : east && y === 7 ? .5 : 0;
  return {
    open: (hall || passage) && !pillar,
    surface: { level, riseX: 0, riseY: east && y === 7 ? -1 : 0, ceiling: hall ? 4.5 : 1.85 },
  };
}

/** 공통 생성에서 고른 적과 보상은 유지하고 최초 진입 때만 새 위치에 놓는다. */
function buildSanctuary(floor: FloorState): FloorState {
  const { width, height } = floor.map;
  const tiles: TileKind[][] = [];
  const ground: Surface[][] = [];
  const free: Coord[] = [];
  const startPos = { x: 10, y: 19 };
  const throne = { x: 10, y: 4 };
  for (let y = 0; y < height; y++) {
    const row: TileKind[] = [];
    const surfaces: Surface[] = [];
    for (let x = 0; x < width; x++) {
      const { open, surface } = sanctuary(x, y);
      row.push(open ? 'floor' : 'wall');
      surfaces.push(surface);
      if (open && y < 15 && (x !== throne.x || y !== throne.y)) free.push({ x, y });
    }
    tiles.push(row);
    ground.push(surfaces);
  }
  const put = (pos: Coord, tile: TileKind) => {
    const row = tiles[pos.y];
    if (!row || row[pos.x] !== 'floor') throw new Error('성소 배치 충돌');
    row[pos.x] = tile;
  };
  const portals = floor.portals?.map(portal => {
    const back = floor.map.tiles[portal.pos.y]?.[portal.pos.x] === 'stairs_up';
    const pos = back ? startPos : { x: 9, y: 18 };
    put(pos, back ? 'stairs_up' : 'stairs_down');
    return { ...portal, pos };
  });
  const place = (old: Coord) => {
    const index = (old.y * width + old.x) % free.length;
    const [pos] = free.splice(index, 1);
    if (!pos) throw new Error('성소 배치 공간 부족');
    return pos;
  };
  const enemies = floor.enemies.map(e => ({ ...e, pos: e.isBoss ? throne : place(e.pos) }));
  const groundItems = floor.groundItems.map(item => ({ ...item, pos: place(item.pos) }));
  const encounters = floor.encounters.map(enc => ({ ...enc, pos: place(enc.pos) }));
  floor.map.tiles.forEach((row, y) => row.forEach((tile, x) => {
    if (tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap') put(place({ x, y }), tile);
  }));
  return { ...floor, portals, enemies, groundItems, encounters, map: { width, height, startPos, tiles, ground } };
}

/** 그래프가 방문 순서를 확정한 뒤, 새 전장의 입구에서 시야를 다시 계산한다. */
export function enterExpedition(game: GameState, content: ContentPack): GameState {
  const floor = getCurrentFloorState(game);
  const node = content.scenarios.get(game.scenarioId)?.graph?.nodes.find(n => n.id === floor.nodeId);
  if (node?.adventureLayout !== 'sanctuary' || floor.map.ground) return game;
  const next = buildSanctuary(floor);
  const player = { ...game.player, pos: next.map.startPos };
  const visible = computeFov(next.map, player.pos, player.fovRadius);
  return { ...game, player, visible, floors: game.floors.map(f => f === floor ? { ...next, explored: visible } : f) };
}
