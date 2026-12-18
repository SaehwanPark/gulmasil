import { surfaceHit } from '../engine/elevation.ts';
import type { Coord, DungeonMap } from '../engine/types.ts';
import { clearPath } from './direct.ts';

export const boltRadius = .1;
export const boltSteps = 140;
type Ray = { readonly pos: Coord; readonly height: number; readonly yaw: number; readonly slope: number };

/** 예고와 발사 모두 한 보폭(칸)의 끝점까지 벽과 지면을 먼저 검사한다. 차폐된 보폭은 버린다. */
export function nextPoint(map: DungeonMap, ray: Ray, step: number) {
  const { pos, height, yaw, slope } = ray;
  const next = { x: pos.x + step * Math.sin(yaw), y: pos.y - step * Math.cos(yaw) };
  const z = height + slope * step;
  if (!clearPath(map.tiles, pos, next) || map.ground && surfaceHit(map.ground, pos, next, height, z)) return;
  return { pos: next, height: z };
}

/** 한 보폭 안에서 수평 원과 수직 높이 구간을 모두 처음 만족하는 수평 거리(칸). */
export function entry(bolt: Ray, pos: Coord, foot: number, height: number, radius: number, step: number) {
  const dx = pos.x - bolt.pos.x, dy = pos.y - bolt.pos.y;
  const sin = Math.sin(bolt.yaw), cos = Math.cos(bolt.yaw);
  const along = dx * sin - dy * cos;
  const chord = (radius + boltRadius) ** 2 - (dx * cos + dy * sin) ** 2;
  if (chord < -1e-9) return Infinity;
  const half = Math.sqrt(Math.max(0, chord));
  let from = Math.max(0, along - half), to = Math.min(step, along + half);
  const bottom = foot - boltRadius - bolt.height;
  const top = foot + height + boltRadius - bolt.height;
  if (bolt.slope === 0) {
    if (bottom > 0 || top < 0) return Infinity;
  } else {
    const a = bottom / bolt.slope, b = top / bolt.slope;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to + 1e-9 ? from : Infinity;
}
