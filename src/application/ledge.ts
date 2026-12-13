import { computeFov } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { GameState, TileKind } from '../engine/types.ts';

/** 북쪽으로 직진하면 가시, 한 칸 옆은 안전한 착지점이다. 동쪽 4단 계단으로 왕복한다. */
export function enterLedge(game: GameState, flat = false): GameState {
  const startPos = { x: 5, y: 8 };
  const floor = getCurrentFloorState(game);
  const width = 12, height = 11;
  const tiles = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x): TileKind => {
    if (!x || !y || x === width - 1 || y === height - 1) return 'wall';
    if (y === 8 && x === 5) return 'stairs_exit';
    if (!flat && y === 6 && x === 5) return 'spike_trap';
    return 'floor';
  }));
  const ground = tiles.map((row, y) => row.map((_, x) => ({
    level: flat ? 0 : y >= 7 ? 1 : x >= 8 ? Math.max(0, (y - 3) / 4) : 0,
    riseX: 0, riseY: 0, ceiling: 4,
  })));
  const map = { width, height, tiles, ground, startPos, exitPos: startPos };
  const visible = computeFov(map, startPos, game.player.fovRadius);
  const next = { ...floor, map, enemies: [], groundItems: [], encounters: [], explored: visible,
    relicPos: { x: 5, y: 2 }, respawnEnabled: false, shop: undefined, forge: undefined };
  return { ...game, visible, player: { ...game.player, pos: startPos }, floors: [next] };
}
