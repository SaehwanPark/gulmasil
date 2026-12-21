import { wyvernParts } from './wyvernBody.ts';
import { forms, type Form } from '../engine/stature.ts';
import { exposed, groundHeight, type Ground } from '../engine/elevation.ts';
import type { Coord } from '../engine/types.ts';
import type { Stature } from '../engine/stature.ts';
import { bodyRadius, cell, reachRadius } from './motion.ts';

export type Direct =
  | { readonly kind: 'aim'; readonly attack: 'melee' | 'shoot'; readonly yaw: number; readonly pitch?: number | undefined }
  | { readonly kind: 'aim'; readonly attack: 'skill'; readonly skillId: string; readonly yaw: number; readonly pitch?: number | undefined };

export const arcs = {
  dagger: { reach: 0.9, halfAngle: Math.PI / 8 },
  katana: { reach: 1.35, halfAngle: Math.PI * 32 / 180 },
  sword: { reach: 1.2, halfAngle: Math.PI * 40 / 180 },
  heavy: { reach: 1.45, halfAngle: Math.PI / 3 },
};

type Tiles = readonly (readonly string[])[];
/** 선분이 모서리에 닿으면 두 벽 모두 검사한다. 공개되지 않은 지형 너머로 조준하지 않는다. */
export function clearPath(tiles: Tiles, from: Coord, to: Coord) {
  return obstruction(tiles, from, to) === undefined;
}

/** 선분에서 첫 차단 경계까지의 비율. 비공개 칸은 투사체의 시야 끝이다. visit은 통과한 칸과 정확히 스친 두 모서리 칸을 받는다. */
export function obstruction(tiles: Tiles, from: Coord, to: Coord, visible?: readonly (readonly boolean[])[], visit?: (x: number, y: number) => void) {
  let { x, y } = cell(from);
  const dx = to.x - from.x, dy = to.y - from.y;
  const sx = Math.sign(dx), sy = Math.sign(dy);
  let tx = dx ? (x + sx / 2 - from.x) / dx : Infinity;
  let ty = dy ? (y + sy / 2 - from.y) / dy : Infinity;
  /** 통과한 칸을 방문자에게 알리고 지도 밖·미확인·벽·시야 밖을 차단한다. */
  const blocked = (i: number, j: number) => {
    visit?.(i, j);
    const tile = tiles[j]?.[i];
    return (visible && !visible[j]?.[i]) || !tile || tile === 'unknown' || tile === 'wall';
  };
  while (Math.min(tx, ty) <= 1) {
    const fraction = Math.min(tx, ty);
    const horizontal = tx <= ty + 1e-9;
    const vertical = ty <= tx + 1e-9;
    if (horizontal && vertical && (blocked(x + sx, y) || blocked(x, y + sy))) return fraction;
    if (horizontal) { x += sx; tx += 1 / Math.abs(dx); }
    if (vertical) { y += sy; ty += 1 / Math.abs(dy); }
    if (blocked(x, y)) return fraction;
  }
  return undefined;
}

interface Target { readonly facing?: number | undefined; readonly form?: Form | undefined; readonly stature?: Stature | undefined; readonly lift?: number; readonly pos: Coord; readonly id: string }

/** 근접 부채꼴과 원거리 선분에 몸체가 닿는 후보를 가까운 순으로 돌려준다. */
export function contacts<T extends Target>(
  tiles: Tiles, origin: Coord, yaw: number, shape: { reach: number; halfAngle: number },
  candidates: readonly T[], ground?: Ground, foot = groundHeight(ground, origin),
) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return candidates.flatMap(/** 공격 방향·도달 거리와 차폐를 통과한 대상에만 판정용 거리와 각도를 붙인다. */ target => {
    const parts = target.form === 'wyvern' ? wyvernParts(target.pos, target.facing ?? Math.PI) : [{
      pos: target.pos, radius: reachRadius(target.stature, target.form), base: 0,
      height: target.form ? forms[target.form].height : 1.29,
    }];
    return parts.flatMap(({ pos, radius, base, height }) => {
      const dx = pos.x - origin.x, dy = pos.y - origin.y;
      const distance = Math.hypot(dx, dy);
      if (distance > shape.reach + radius + 1e-9) return [];
      if (ground) {
        const rise = (target.lift ?? 0) + groundHeight(ground, pos) - foot;
        const vertical = target.form === 'wyvern' ? Math.max(0, rise + base - .86, .86 - rise - base - height) : rise;
        if (shape.halfAngle && Math.hypot(distance, vertical) > shape.reach + radius) return [];
        if (!exposed(ground, origin, pos, 0.86 + (foot - groundHeight(ground, origin)), base + height + (target.lift ?? 0))) return [];
      }
      const along = dx * sin - dy * cos;
      const lateral = dx * cos + dy * sin;
      const across = Math.abs(lateral);
      const angle = Math.atan2(across, along);
      const outside = Math.max(0, angle - shape.halfAngle);
      const nearest = Math.min(shape.reach, Math.max(0, distance * Math.cos(outside)));
      const gap = Math.hypot(distance * Math.cos(outside) - nearest, distance * Math.sin(outside));
      if (gap > radius + (shape.halfAngle ? 0 : 0.12)) return [];
      // 부채꼴의 가장 가까운 점이 몸체에 닿으면 그 접점까지의 벽을 검사한다.
      const bearing = yaw + Math.sign(lateral) * Math.min(angle, shape.halfAngle);
      const point = { x: origin.x + nearest * Math.sin(bearing), y: origin.y - nearest * Math.cos(bearing) };
      if (!clearPath(tiles, origin, point)) return [];
      return [{ target, distance, angle }];
    }).sort((a, b) => a.distance - b.distance).slice(0, 1);
  }).sort(/** 가까운 대상부터 정렬하고 동점이면 각도와 ID로 확정한다. */ (a, b) => a.distance - b.distance || a.angle - b.angle ||
    (a.target.id < b.target.id ? -1 : a.target.id > b.target.id ? 1 : 0)).map(
      /** 공간 판정 순서를 유지하되 계산 중간값은 제거한다. */
      entry => entry.target);
}

/** 원형 효과는 몸체 가장자리까지 포함하고, 중심과 몸체 사이의 벽을 검사한다. */
export function inBlast(tiles: Tiles, center: Coord, radius: number, target: Coord, ground?: Ground, extent = bodyRadius) {
  return Math.hypot(target.x - center.x, target.y - center.y) <= radius + extent &&
    clearPath(tiles, center, target) && exposed(ground, center, target, 0.1, 0.65);
}
