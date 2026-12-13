import type { Coord, Direction } from './types.ts';
import { DIRECTION_DELTAS, DIRECTIONS, sameCoord } from './types.ts';

interface PathNode {
  readonly pos: Coord;
  readonly g: number;
  readonly f: number;
}

function coordKey(c: Coord): string {
  return `${c.x},${c.y}`;
}

function heuristic(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/**
 * 8방향 격자에서 결정적 A* 최단 경로를 탐색합니다.
 * 반환값은 시작 위치를 제외하고 목표 위치를 포함하는 좌표 배열입니다.
 * 경로가 없으면 null을 반환합니다.
 */
export function findPath(
  start: Coord,
  goal: Coord,
  width: number,
  height: number,
  isPassable: (c: Coord) => boolean,
  canCross?: (from: Coord, to: Coord) => boolean,
): Coord[] | null {
  if (sameCoord(start, goal)) {
    return [];
  }
  if (
    goal.x < 0 ||
    goal.x >= width ||
    goal.y < 0 ||
    goal.y >= height ||
    !isPassable(goal)
  ) {
    return null;
  }

  const open: PathNode[] = [{ pos: start, g: 0, f: heuristic(start, goal) }];
  const gScore = new Map<string, number>([[coordKey(start), 0]]);
  const cameFrom = new Map<string, Coord>();
  const closed = new Set<string>();

  while (open.length > 0) {
    // f가 최소인 노드 선택 (동률 시 좌표 사전순 y, x로 결정적 선택)
    open.sort((a, b) => {
      if (a.f !== b.f) return a.f - b.f;
      if (a.pos.y !== b.pos.y) return a.pos.y - b.pos.y;
      return a.pos.x - b.pos.x;
    });
    const current = open.shift();
    if (!current) break;

    const currentKey = coordKey(current.pos);
    if (sameCoord(current.pos, goal)) {
      const path: Coord[] = [];
      let cursor: Coord | undefined = goal;
      while (cursor && !sameCoord(cursor, start)) {
        path.push(cursor);
        cursor = cameFrom.get(coordKey(cursor));
      }
      path.reverse();
      return path;
    }

    if (closed.has(currentKey)) continue;
    closed.add(currentKey);

    for (const dir of DIRECTIONS) {
      const delta = DIRECTION_DELTAS[dir];
      const neighbor: Coord = {
        x: current.pos.x + delta.x,
        y: current.pos.y + delta.y,
      };
      if (
        neighbor.x < 0 ||
        neighbor.x >= width ||
        neighbor.y < 0 ||
        neighbor.y >= height
      ) {
        continue;
      }
      const nKey = coordKey(neighbor);
      if (closed.has(nKey)) continue;
      if (!isPassable(neighbor) || canCross && !canCross(current.pos, neighbor)) continue;

      const tentativeG = current.g + 1;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nKey, current.pos);
        gScore.set(nKey, tentativeG);
        open.push({
          pos: neighbor,
          g: tentativeG,
          f: tentativeG + heuristic(neighbor, goal),
        });
      }
    }
  }

  return null;
}

/** 두 인접 좌표 사이의 방향을 반환합니다. 인접하지 않으면 null입니다. */
export function directionBetween(from: Coord, to: Coord): Direction | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  for (const dir of DIRECTIONS) {
    const d = DIRECTION_DELTAS[dir];
    if (d.x === dx && d.y === dy) {
      return dir;
    }
  }
  return null;
}
