import { computeFov } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { GameState, TileKind } from '../engine/types.ts';

/** 북쪽으로 직진하면 가시, 한 칸 옆은 안전한 착지점이다. 동쪽 4단 계단으로 왕복한다. */
export function enterLedge(game: GameState, flat = false): GameState {
  const startPos = { x: 5, y: 8 };
  const floor = getCurrentFloorState(game);
  const width = 12, height = 11;
  const tiles = Array.from({ length: height },
    /** 단차 연습장의 가로줄을 차례로 구성한다. */
    (_, y) => Array.from({ length: width },
      /** 외벽과 내부 장애물을 좌표에 맞춰 구획한다. */
      (_, x): TileKind => {
        if (!x || !y || x === width - 1 || y === height - 1) return 'wall';
        if (y === 8 && x === 5) return 'stairs_exit';
        if (!flat && y === 6 && x === 5) return 'spike_trap';
        return 'floor';
      }));
  const ground = tiles.map(
    /** 타일과 같은 크기로 단차 연습용 높이를 만든다. */
    (row, y) => row.map(
      /** 평면 비교 설정이면 높이를 없애고 일반 설정에서는 계단과 턱을 둔다. */
      (_, x) => ({
        level: flat ? 0 : y >= 7 ? 1 : x >= 8 ? Math.max(0, (y - 3) / 4) : 0,
        riseX: 0, riseY: 0, ceiling: 4,
      })));
  const map = { width, height, tiles, ground, startPos, exitPos: startPos };
  const visible = computeFov(map, startPos, game.player.fovRadius);
  const next = { ...floor, map, enemies: [], groundItems: [], encounters: [], explored: visible,
    relicPos: { x: 5, y: 2 }, respawnEnabled: false, shop: undefined, forge: undefined };
  return { ...game, visible, player: { ...game.player, pos: startPos }, floors: [next] };
}
