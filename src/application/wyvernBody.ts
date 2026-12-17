import type { Coord, DungeonMap } from '../engine/types.ts';
import { bodyRadius, cell } from './motion.ts';

/** 능선과 골짜기를 건드리지 않고 기존 벽 안에 동쪽 길과 지붕 없는 광장을 연다. */
export const square = { left: 22, right: 39, north: 4, south: 26, nest: { x: 31, y: 15 } };

export function insideSquare(p: Coord) {
  return p.x >= square.left && p.x <= square.right && p.y >= square.north && p.y <= square.south;
}

/** 칸 단위. 모델의 흉곽, 목, 머리, 두 꼬리 마디에 대응한다. 날개막은 통과한다. */
export const segments = [
  { offset: 0, radius: .86, base: 0, height: 1.7 },
  { offset: .77, radius: .49, base: .67, height: 1.28 },
  { offset: 1.42, radius: .48, base: 1.18, height: .92 },
  { offset: -.87, radius: .44, base: .35, height: .93 },
  { offset: -1.58, radius: .32, base: .24, height: .64 },
] as const;

/** 북쪽을 0으로 두는 조준각(rad)에서 앞뒤로 이동한다. */
export function along(pos: Coord, yaw: number, distance: number): Coord {
  return { x: pos.x + Math.sin(yaw) * distance, y: pos.y - Math.cos(yaw) * distance };
}

/** 조준, 접촉, 광역 효과에서 몸체 부분을 개체 하나로 합산한다. */
export function wyvernParts(pos: Coord, yaw: number) {
  return segments.map(part => ({ ...part, pos: along(pos, yaw, part.offset) }));
}

export const peak = 2.3;

/** 회전하는 머리·꼬리까지 반경 1.9칸. 0.2칸 간격 표본 사이의 0.1칸도 여백으로 잡는다. */
export function roomToFly(map: DungeonMap, from: Coord, to: Coord) {
  if (!insideSquare(from) || !insideSquare(to)) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 5));
  for (let i = 0; i <= n; i++) {
    const p = { x: from.x + (to.x - from.x) * i / n, y: from.y + (to.y - from.y) * i / n };
    const c = cell(p);
    for (let y = c.y - 2; y <= c.y + 2; y++) {
      for (let x = c.x - 2; x <= c.x + 2; x++) {
        if (Math.hypot(Math.max(0, Math.abs(p.x - x) - .5), Math.max(0, Math.abs(p.y - y) - .5)) >= 2) continue;
        const g = map.ground?.[y]?.[x];
        if (!g || g.level !== 2 || g.riseX || g.riseY || map.tiles[y]?.[x] !== 'floor' ||
          g.ceiling !== null && g.ceiling < g.level + peak + 2.1) return false;
      }
    }
  }
  return true;
}

/** 방향 전환으로 이미 겹쳤다면 멀어지는 이동이 항상 가능하다. */
export function bodyBlocks(pos: Coord, yaw: number, from: Coord, to: Coord) {
  const parts = wyvernParts(pos, yaw);
  const clearance = (p: Coord) => Math.min(...parts.map(part =>
    Math.hypot(p.x - part.pos.x, p.y - part.pos.y) - part.radius - bodyRadius));
  const gap = clearance(to);
  return gap < 0 && gap < clearance(from);
}
