import { exposed } from './elevation.ts';
import type { Coord, DungeonMap } from './types.ts';
import { inBounds } from './types.ts';

/** 지도 경계 밖과 벽은 광선을 가로막는다. */
function isOpaque(map: DungeonMap, pos: Coord): boolean {
  if (!inBounds(map, pos)) {
    return true;
  }
  return map.tiles[pos.y]?.[pos.x] === 'wall';
}

/**
 * 두 좌표 사이의 Bresenham 직선 경로 좌표를 반환합니다 (시작점 제외, 목표점 포함).
 */
export function getLineCoords(origin: Coord, target: Coord): readonly Coord[] {
  const coords: Coord[] = [];
  let x0 = origin.x;
  let y0 = origin.y;
  const x1 = target.x;
  const y1 = target.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (x0 !== x1 || y0 !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
    coords.push({ x: x0, y: y0 });
  }
  return coords;
}

/** 목표 벽 자체는 보이도록 끝 칸을 빼고 한 방향으로만 차폐를 검사한다. */
function isRayClear(map: DungeonMap, origin: Coord, target: Coord): boolean {
  const line = getLineCoords(origin, target);
  for (let i = 0; i < line.length - 1; i += 1) {
    if (isOpaque(map, line[i]!)) {
      return false;
    }
  }
  return true;
}

/**
 * 두 좌표 사이의 시선(Line of Sight)이 열려 있는지 대칭 Bresenham 검사로 판정합니다.
 * 단방향 Bresenham의 비대칭 사각지대(포착된 적이 접근 중 일시적으로 사라지는 현상)를 방지하기 위해
 * origin→target 또는 target→origin 중 한쪽이라도 장애물이 없으면 시선이 열린 것으로 봅니다.
 */
export function hasLineOfSight(map: DungeonMap, origin: Coord, target: Coord): boolean {
  if (!exposed(map.ground, origin, target)) return false;
  return isRayClear(map, origin, target) || isRayClear(map, target, origin);
}

/**
 * 주어진 원점과 반경에 대한 시야(FOV) 2차원 배열을 계산합니다.
 * 유클리드 거리 <= radius + 0.5 및 LOS 조건을 사용합니다.
 */
export function computeFov(
  map: DungeonMap,
  origin: Coord,
  radius: number,
): boolean[][] {
  const visible: boolean[][] = Array.from({ length: map.height },
    /** 각 행에 독립 배열을 할당해 발견 표시가 다른 행으로 번지지 않게 한다. */
    () =>
      Array<boolean>(map.width).fill(false),
  );

  const minX = Math.max(0, origin.x - radius);
  const maxX = Math.min(map.width - 1, origin.x + radius);
  const minY = Math.max(0, origin.y - radius);
  const maxY = Math.min(map.height - 1, origin.y + radius);
  const rSq = (radius + 0.5) * (radius + 0.5);

  for (let y = minY; y <= maxY; y += 1) {
    const row = visible[y];
    if (!row) continue;
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - origin.x;
      const dy = y - origin.y;
      if (dx * dx + dy * dy <= rSq && hasLineOfSight(map, origin, { x, y })) {
        row[x] = true;
      }
    }
  }

  return visible;
}

/** 기존 탐색 상태와 현재 시야를 병합하여 새로운 탐색 배열을 반환합니다. */
export function mergeExplored(
  explored: readonly (readonly boolean[])[],
  visible: readonly (readonly boolean[])[],
): boolean[][] {
  return explored.map(/** 새로 보이는 칸이 없는 행도 원본과 배열을 공유하지 않는다. */ (row, y) => {
    const seen = visible[y];
    if (!seen?.includes(true)) return row.slice();
    return row.map(/** 시야에서 사라진 칸도 탐색 기억에서 지우지 않는다. */ (wasExplored, x) => wasExplored || Boolean(seen[x]));
  });
}
