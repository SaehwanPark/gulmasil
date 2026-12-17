import type { Coord, Surface } from '../engine/types.ts';

import { heightAt, type Ground } from '../engine/elevation.ts';
type Grid = readonly (readonly string[])[];

/** 가장 높은 끝에서도 지상 몸체 전체가 들어가야 한다. */
export function headroom(surface: Surface, lift = 0) {
  return surface.ceiling === null ||
    surface.ceiling - surface.level - (Math.abs(surface.riseX) + Math.abs(surface.riseY)) / 2 >= 1.3 + lift;
}

/** 공유 변 양끝에서 단차를 제한한다. 중심 높이만 비교하면 경사 끝을 절벽으로 잘못 판단한다. */
function edge(ground: Ground, from: Coord, to: Coord, lift: number, buoyant: boolean) {
  const a = ground[from.y]?.[from.x], b = ground[to.y]?.[to.x];
  if (!a || !b || !headroom(a, lift) || !headroom(b, lift)) return false;
  const limit = lift ? 1 : buoyant && (a.crossing || b.crossing) ? .75 : .25;
  const x = (to.x - from.x) / 2, y = (to.y - from.y) / 2;
  for (const side of [-1, 1]) {
    const high = heightAt(a, x + side * y, y + side * x);
    const low = heightAt(b, -x + side * y, -y + side * x);
    if (Math.abs(high - low) > limit || Math.max(high, low) + 1.3 + lift >
      Math.min(a.ceiling ?? Infinity, b.ceiling ?? Infinity)) return false;
  }
  return true;
}

/** 인접 칸 사이의 실제 중간점. 대각선 양쪽 중 한 길만 열리면 그 칸 중심을 경유한다. */
export function groundWaypoint(tiles: Grid, ground: Ground | undefined, from: Coord, to: Coord, lift = 0, buoyant = false): Coord | undefined {
  /** 미확인 칸이나 벽을 대각선의 통과 지점으로 쓰지 않는다. */
  const open = ({ x, y }: Coord) => {
    const tile = tiles[y]?.[x];
    return tile && tile !== 'wall' && tile !== 'unknown';
  };
  if (!open(to)) return undefined;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  if (from.x === to.x || from.y === to.y) return !ground || edge(ground, from, to, lift, buoyant) ? middle : undefined;
  /** 직교하는 두 구간 모두 높이와 부력 조건을 만족해야 우회가 가능하다. */
  const via = (p: Coord) => open(p) && (!ground || edge(ground, from, p, lift, buoyant) && edge(ground, p, to, lift, buoyant));
  const a = { x: from.x, y: to.y }, b = { x: to.x, y: from.y };
  if (!via(a)) return via(b) ? b : undefined;
  if (!via(b)) return a;
  return middle;
}
