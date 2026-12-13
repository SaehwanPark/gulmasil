import type { ContentPack } from '../content/schema.ts';
import { computeFov } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { GameState, TileKind } from '../engine/types.ts';

export const plaza = { shop: 7, forge: 13, doorway: 9, start: { x: 10, y: 14 } };

/** 새 원정 시작 때만 광장을 배치한다. 재방문은 그래프가 보관한 같은 층을 쓴다. */
export function startVillage(game: GameState, pack: ContentPack): GameState {
  const floor = getCurrentFloorState(game);
  const node = pack.scenarios.get(game.scenarioId)?.graph?.nodes.find(n => n.id === floor.nodeId);
  if (node?.adventureLayout !== 'village' || floor.map.ground) return game;
  const { width, height } = floor.map;
  const tiles = floor.map.tiles.map((row, y) => row.map((_, x): TileKind => {
    if (y < 5 || y > 17 || x < 3 || x > 17) return 'wall';
    if (x === 10 && y === 9) return 'wall';
    const side = Math.min(Math.abs(x - plaza.shop), Math.abs(x - plaza.forge));
    if (y <= plaza.doorway && side <= 2 &&
      (y === 5 || side === 2 || y === plaza.doorway && side !== 0)) return 'wall';
    return 'floor';
  }));
  const ground = tiles.map((row, y) => row.map((_, x) => ({
    level: 0, riseX: 0, riseY: 0, ceiling: y <= plaza.doorway && x >= 5 && x <= 15 && x !== 10 ? 2.4 : null,
  })));
  const map = { width, height, tiles, ground, startPos: plaza.start };
  const player = { ...game.player, pos: plaza.start };
  const visible = computeFov(map, player.pos, player.fovRadius);
  const village = {
    ...floor, map, explored: visible,
    shop: floor.shop && { ...floor.shop, pos: { x: plaza.shop, y: 8 } },
    forge: floor.forge && { ...floor.forge, pos: { x: plaza.forge, y: 8 } },
    portals: floor.portals?.map((portal, i) => ({ ...portal, pos: { x: 6 + i, y: 13 } })),
    groundItems: floor.groundItems.map((entry, i) => ({ ...entry, pos: { x: 4 + i, y: 16 } })),
    encounters: floor.encounters.map((entry, i) => ({ ...entry, pos: { x: 16 - i, y: 15 } })),
  };
  return { ...game, player, visible, floors: game.floors.map(f => f === floor ? village : f) };
}
