import type { Coord, Surface } from './types.ts';

/** 미탐험 칸은 null이다. 높이와 기울기의 단위는 칸이다. */
export type Ground = readonly (readonly (Surface | null)[])[];

/** 칸 중심에서 dx, dy만큼 떨어진 지점의 발판 높이를 두 축의 기울기로 보간한다. 단위는 칸이다. */
export function heightAt(surface: Surface, dx: number, dy: number) {
  return surface.level + surface.riseX * dx + surface.riseY * dy;
}

/** 논리 위치에서 발의 고도를 구한다. 기존 평면은 항상 0이다. */
export function groundHeight(ground: Ground | undefined, point: Coord) {
  const x = Math.round(point.x), y = Math.round(point.y);
  const surface = ground?.[y]?.[x];
  return surface ? heightAt(surface, point.x - x, point.y - y) : 0;
}

export const eyeHeight = 0.86;

/** 선분을 칸 경계에서 나눠 각 평면과 처음 만나는 위치를 0~1 비율로 반환한다.
 * 벽과 가시성 경계는 별도의 수평 검사에서 제한한다. */
export function surfaceHit(ground: Ground, from: Coord, to: Coord, start: number, end: number) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = end - start;
  let x = Math.round(from.x), y = Math.round(from.y);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  let tx = dx ? (x + sx / 2 - from.x) / dx : Infinity;
  let ty = dy ? (y + sy / 2 - from.y) / dy : Infinity;
  let t = 0;
  while (t < 1) {
    const s = ground[y]?.[x];
    if (!s) return { fraction: t, floor: false };
    const next = Math.min(tx, ty, 1);
    const gap = start + dz * t - heightAt(s, from.x + dx * t - x, from.y + dy * t - y);
    const rate = dz - s.riseX * dx - s.riseY * dy;
    if (gap < -1e-8 || s.ceiling !== null && start + dz * t >= s.ceiling) return { fraction: t, floor: false };
    const bottom = rate < 0 ? t - gap / rate : Infinity;
    const top = dz > 0 && s.ceiling !== null ? (s.ceiling - start) / dz : Infinity;
    if (Math.min(bottom, top) <= next) return { fraction: Math.min(bottom, top), floor: bottom <= top };
    if (next === tx) { x += sx; tx += 1 / Math.abs(dx); }
    if (next === ty) { y += sy; ty += 1 / Math.abs(dy); }
    t = next;
  }
  return undefined;
}

/** 시작·끝 높이는 각 위치의 발밑 기준이다. 끝점 자체가 지면에 닿는 것은 허용한다. */
export function exposed(ground: Ground | undefined, from: Coord, to: Coord, low = eyeHeight, high = 1.29) {
  if (!ground) return true;
  const hit = surfaceHit(ground, from, to, groundHeight(ground, from) + low, groundHeight(ground, to) + high);
  return !hit || hit.fraction >= 1 - 1e-8;
}
