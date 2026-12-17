import { eyeHeight } from '../application/projectile.ts';
import { groundHeight, surfaceHit } from '../engine/elevation.ts';
import { clearPath } from '../application/direct.ts';
import type { View } from './crypt.ts';

export { eyeHeight };

/** 타일 경계를 순서대로 검사한다. 두 축 경계가 겹치면 양쪽 벽 모두 검사한다. */
export function rayTile(view: View, dx: number, dy: number) {
  let { x, y } = view.player.pos;
  const tx = 1 / Math.abs(dx), ty = 1 / Math.abs(dy);
  let nx = tx / 2, ny = ty / 2;
  /** 지도 밖·미탐색·벽 중 어느 칸도 조준선이 통과하지 못하게 한다. */
  const blocked = (i: number, j: number) => {
    const tile = view.tiles[j]?.[i];
    return !tile || tile === 'unknown' || tile === 'wall';
  };
  while (Math.min(nx, ny) <= 1) {
    const crossX = nx <= ny + 1e-9, crossY = ny <= nx + 1e-9;
    if (crossX && crossY && (blocked(x + Math.sign(dx), y) || blocked(x, y + Math.sign(dy)))) return undefined;
    if (crossX) { x += Math.sign(dx); nx += tx; }
    if (crossY) { y += Math.sign(dy); ny += ty; }
    if (blocked(x, y)) return undefined;
  }
  return { x, y };
}

/** 바닥보다 벽에 먼저 닿거나 카메라 원경을 넘어가면 선택하지 않는다. */
export function aimFloor(view: View, yaw: number, pitch: number) {
  if (view.ground) {
    const from = view.position;
    const height = (view.rules >= 18 && view.foot !== undefined ? view.foot : groundHeight(view.ground, from)) + eyeHeight;
    const dx = Math.sin(yaw) * 16, dy = -Math.cos(yaw) * 16;
    const hit = surfaceHit(view.ground, from, { x: from.x + dx, y: from.y + dy }, height, height + Math.tan(pitch) * 16);
    if (!hit?.floor) return undefined;
    const point = { x: from.x + dx * hit.fraction, y: from.y + dy * hit.fraction };
    return clearPath(view.tiles, from, point) ? point : undefined;
  }
  if (pitch >= 0) return undefined;
  const range = eyeHeight / Math.tan(-pitch);
  if (range > 16) return undefined;
  if (view.rules >= 5) {
    const point = { x: view.position.x + Math.sin(yaw) * range, y: view.position.y - Math.cos(yaw) * range };
    return clearPath(view.tiles, view.position, point) ? point : undefined;
  }
  return rayTile(view, Math.sin(yaw) * range, -Math.cos(yaw) * range);
}
