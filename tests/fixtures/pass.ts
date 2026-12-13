import { createExperimentalClock } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { computeFov } from '../../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../../src/engine/step.ts';
import type { TileKind } from '../../src/engine/types.ts';
import { makeEnemy } from './openArena.ts';

/** 북쪽 관문까지 21칸. 서쪽 골짜기에서만 능선이 탑을 가린다. */
export function pass(x: number, indoor = false) {
  const game = createNewRun('pass-1', getNodeContentPack(), undefined, 'deep_gauntlet', 'ranger');
  const floor = getCurrentFloorState(game);
  const pos = { x, y: 24 };
  const gate = { x: 10, y: 3 };
  const tiles = Array.from({ length: 28 }, (_, y) => Array.from({ length: 21 }, (_, i): TileKind => {
    if (!i || !y || y === 27 || i === 20) return 'wall';
    if (i === gate.x && y === gate.y) return 'stairs_down';
    return 'floor';
  }));
  const ground = tiles.map((row, y) => row.map((_, i) => ({
    level: i < 9 && y === 21 ? 3 : 0, riseX: 0, riseY: 0,
    ceiling: indoor || y > 25 ? 4.8 : null,
  })));
  const map = { width: 21, height: 28, startPos: pos, tiles, ground };
  const visible = computeFov(map, pos, game.player.fovRadius);
  const portal = { id: 'north', edgeId: 'gate', targetNodeId: 'keep', label: '성소',
    pos: gate, bidirectional: true, landmark: 'keep' as const };
  const outside = { ...floor, map, portals: [portal], enemies: [makeEnemy('guard', 10, 5)],
    explored: visible, groundItems: [], encounters: [] };
  return createExperimentalClock({ ...game, player: { ...game.player, pos }, visible,
    floors: [outside, ...game.floors.slice(1)] });
}

/** 30칸 북쪽 끝 벽, 15칸 앞의 문틀. 문 뒤 계단은 아직 발견하지 않았다. */
export function corridor(closed = false) {
  const { game } = pass(10, true);
  const floor = getCurrentFloorState(game);
  const pos = { x: 3, y: 30 };
  const tiles = Array.from({ length: 34 }, (_, y) => Array.from({ length: 7 }, (_, x): TileKind => {
    if (!y || y === 33 || !x || x === 6 || (y === 15 && (closed || x !== 3))) return 'wall';
    return y === 2 && x === 3 ? 'stairs_down' : 'floor';
  }));
  const map = { width: 7, height: 34, startPos: pos, tiles };
  const visible = computeFov(map, pos, game.player.fovRadius);
  const room = { ...floor, portals: [], enemies: [], explored: visible, map };
  return createExperimentalClock({ ...game, player: { ...game.player, pos }, visible,
    floors: [room, ...game.floors.slice(1)] });
}
