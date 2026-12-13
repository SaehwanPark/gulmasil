import type { Coord, Surface } from '../engine/types.ts';

/** 미탐험 칸은 null이다. 높이와 기울기의 단위는 칸이다. */
export type Ground = readonly (readonly (Surface | null)[])[];
type Grid = readonly (readonly string[])[];

export function heightAt(surface: Surface, dx: number, dy: number) {
  return surface.level + surface.riseX * dx + surface.riseY * dy;
}

/** 논리 위치에서 발의 고도를 구한다. 기존 평면은 항상 0이다. */
export function groundHeight(ground: Ground | undefined, point: Coord) {
  const x = Math.round(point.x), y = Math.round(point.y);
  const surface = ground?.[y]?.[x];
  return surface ? heightAt(surface, point.x - x, point.y - y) : 0;
}

/** 가장 높은 끝에서도 지상 몸체 전체가 들어가야 한다. */
export function headroom(surface: Surface) {
  return surface.ceiling === null ||
    surface.ceiling - surface.level - (Math.abs(surface.riseX) + Math.abs(surface.riseY)) / 2 >= 1.3;
}

/** 공유 변 양끝에서 단차를 제한한다. 중심 높이만 비교하면 경사 끝을 절벽으로 잘못 판단한다. */
function edge(ground: Ground, from: Coord, to: Coord) {
  const a = ground[from.y]?.[from.x], b = ground[to.y]?.[to.x];
  if (!a || !b || !headroom(a) || !headroom(b)) return false;
  const x = (to.x - from.x) / 2, y = (to.y - from.y) / 2;
  for (const side of [-1, 1]) {
    const high = heightAt(a, x + side * y, y + side * x);
    const low = heightAt(b, -x + side * y, -y + side * x);
    if (Math.abs(high - low) > 0.25 || Math.max(high, low) + 1.3 >
      Math.min(a.ceiling ?? Infinity, b.ceiling ?? Infinity)) return false;
  }
  return true;
}

/** 인접 칸 사이의 실제 중간점. 대각선 양쪽 중 한 길만 열리면 그 칸 중심을 경유한다. */
export function groundWaypoint(tiles: Grid, ground: Ground | undefined, from: Coord, to: Coord): Coord | undefined {
  const open = ({ x, y }: Coord) => {
    const tile = tiles[y]?.[x];
    return tile && tile !== 'wall' && tile !== 'unknown';
  };
  if (!open(to)) return undefined;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  if (from.x === to.x || from.y === to.y) return !ground || edge(ground, from, to) ? middle : undefined;
  const via = (p: Coord) => open(p) && (!ground || edge(ground, from, p) && edge(ground, p, to));
  const a = { x: from.x, y: to.y }, b = { x: to.x, y: from.y };
  if (!via(a)) return via(b) ? b : undefined;
  if (!via(b)) return a;
  return middle;
}
