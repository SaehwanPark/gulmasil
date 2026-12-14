import { journal } from './journal.ts';
import { placeRooms } from './rooms.ts';
import type { ContentPack } from '../content/schema.ts';
import { createRng, nextInt } from '../engine/rng.ts';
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

/** 남북으로 이어진 능선과 서쪽으로 굽는 골짜기. 두 길은 북쪽 전정에서 다시 만난다. */
function pass(x: number, y: number, bend: number) {
  const valley = x >= 3 && x <= 8;
  const join = (y >= 3 && y <= 7 || y >= 21 && y <= 25) && x >= 3 && x <= 17;
  const ridge = x >= 12 && x <= 17;
  const rock = x === 13 && y === 12 + bend || x === 16 && y === 17 - bend ||
    x >= 3 && x <= 5 && y === 14 + bend || x >= 7 && x <= 8 && y === 11 - bend;
  const open = y >= 3 && y <= 25 && (join || valley || ridge) && !rock;
  const north = y - 7, south = 21 - y;
  const depth = valley ? Math.max(0, Math.min(2, north - .5, south - .5)) : 0;
  const riseY = depth > 0 && depth < 2 ? (north < south ? -1 : 1) : 0;
  return { open, surface: { level: 2 - depth, riseX: 0, riseY, ceiling: null } };
}

/** 공통 생성에서 고른 적과 보상은 유지하고 최초 진입 때만 새 위치에 놓는다. */
function buildField(floor: FloorState, bend?: number, ledge = false): FloorState {
  const { width, height } = floor.map;
  const tiles: TileKind[][] = [];
  const ground: Surface[][] = [];
  const free: Coord[] = [];
  const outside = bend !== undefined;
  const startPos = outside ? { x: 14, y: 24 } : { x: 10, y: 19 };
  const gate = outside ? { x: 14, y: 4 } : { x: 9, y: 18 };
  const throne = { x: 10, y: 4 };
  for (let y = 0; y < height; y++) {
    const row: TileKind[] = [];
    const surfaces: Surface[] = [];
    for (let x = 0; x < width; x++) {
      const { open, surface } = outside ? pass(x, y, bend) : sanctuary(x, y);
      row.push(open ? 'floor' : 'wall');
      surfaces.push(ledge && y === 14 && x === 15 ? { ...surface, level: surface.level + .6 } : surface);
      const spawn = outside ? y < 18 && y > 5 && (x !== 14 || y !== 16)
        : y < 15 && (x !== throne.x || y !== throne.y);
      if (open && spawn) free.push({ x, y });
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
    const pos = back ? startPos : gate;
    put(pos, back ? 'stairs_up' : 'stairs_down');
    return { ...portal, pos, ...(outside && !back && { landmark: 'keep' as const }) };
  });
  const place = (old: Coord) => {
    const index = (old.y * width + old.x) % free.length;
    const [pos] = free.splice(index, 1);
    if (!pos) throw new Error('성소 배치 공간 부족');
    return pos;
  };
  const sentry = outside && floor.enemies.find(e => e.rangedRange);
  const enemies = floor.enemies.map(e => ({
    ...e, pos: e.isBoss ? throne : e === sentry ? { x: 14, y: 16 } : place(e.pos),
  }));
  const groundItems = floor.groundItems.map(item => ({ ...item, pos: place(item.pos) }));
  const encounters = floor.encounters.map(enc => ({ ...enc, pos: place(enc.pos) }));
  floor.map.tiles.forEach((row, y) => row.forEach((tile, x) => {
    if (tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap') put(place({ x, y }), tile);
  }));
  return { ...floor, portals, enemies, groundItems, encounters, map: { width, height, startPos, tiles, ground } };
}

/** 그래프가 방문 순서를 확정한 뒤, 새 전장의 입구에서 시야를 다시 계산한다. */
export function enterExpedition(game: GameState, content: ContentPack, rules: number, from?: string): GameState {
  const floor = getCurrentFloorState(game);
  const node = content.scenarios.get(game.scenarioId)?.graph?.nodes.find(n => n.id === floor.nodeId);
  const layout = node?.adventureLayout;
  if (floor.map.ground || layout === 'village' || layout === 'pass' && rules < 12) return game;
  if (node?.rooms) {
    // 규칙 21·22는 회피장·중정에만 영향을 준다. 기존 원정의 같은 시드에서 방 배치를 바꾸지 않는다.
    const layoutRules = rules === 21 || rules === 22 ? 20 : rules;
    const next = placeRooms(floor, node.rooms, JSON.stringify([game.seed, game.scenarioId, layoutRules, node.id]), node.crossing, Boolean(node.sideEntry));
    const clues = content.scenarios.get(game.scenarioId)?.graph?.clues;
    const side = node.sideEntry && clues && journal(game, clues).some(f => f.destination === node.sideEntry && f.status === 'solved');
    const approach = content.scenarios.get(game.scenarioId)?.graph?.edges.find(e =>
      e.fromNodeId === from && e.toNodeId === node.id)?.entrySide;
    const entry = approach ? { x: approach === 'east' ? 17 : 3, y: 19 } : next.map.startPos;
    const player = { ...game.player, pos: side ? { x: 4, y: 12 } : entry };
    const visible = computeFov(next.map, player.pos, player.fovRadius);
    return { ...game, player, visible, floors: game.floors.map(f => f === floor ? { ...next, explored: visible } : f) };
  }
  if (!layout) return game;
  const bend = layout === 'pass' ? nextInt(createRng(game.seed + '::pass'), -1, 1).value : undefined;
  const kind = rules >= 14 && node.adventureFlight;
  const field = buildField(floor, bend, Boolean(kind));
  const first = kind && field.enemies.find(e => e.kind === kind);
  const next = first ? { ...field, enemies: field.enemies.map(e => {
    if (e.kind !== kind) return e;
    const flight = e === first ? 'dive' as const : 'hover' as const;
    return { ...e, flight, name: (e === first ? '급강하 ' : '부유 ') + e.name };
  }) } : field;
  const player = { ...game.player, pos: next.map.startPos };
  const visible = computeFov(next.map, player.pos, player.fovRadius);
  return { ...game, player, visible, floors: game.floors.map(f => f === floor ? { ...next, explored: visible } : f) };
}
