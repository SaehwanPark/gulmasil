import { clearPath } from '../application/direct.ts';
import { bodyRadius } from '../application/motion.ts';
import { enemyScale } from '../application/projectile.ts';
import { eyeHeight, groundHeight, surfaceHit } from '../engine/elevation.ts';
import type { Coord } from '../engine/types.ts';
import type { View } from './crypt.ts';

type Enemy = View['visibleEnemies'][number];
type Reaction = Enemy['reaction'];
type Observation = Pick<Enemy, 'id' | 'pos' | 'reaction'>
interface Mark { id: string; pos: Coord; at: number }
export type Sighting = Mark & (
  | { current: true; reaction: Reaction }
  | { current: false; penalty: number; opacity: number }
);
interface Camera { yaw: number; pitch: number; fov: number; aspect: number }

/** 공개된 상세 몸체의 중앙선이 화면 안에 들어왔는지 검사한다. 원경 윤곽에는 식별자를 붙이지 않는다. */
export function identified(view: Pick<View, 'visibleEnemies' | 'position' | 'tiles' | 'ground' | 'foot'>,
  { yaw, pitch, fov, aspect }: Camera): Observation[] {
  const origin = view.position;
  const eye = (view.foot ?? groundHeight(view.ground, origin)) + eyeHeight;
  const limit = Math.tan(fov * Math.PI / 360);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const tilt = Math.sin(pitch), level = Math.cos(pitch);
  return view.visibleEnemies.filter(enemy => {
    const { pos } = enemy;
    const dx = pos.x - origin.x, dy = pos.y - origin.y;
    const front = dx * sin - dy * cos;
    const across = dx * cos + dy * sin;
    if (front <= 0 || !clearPath(view.tiles, origin, pos)) return false;
    const length = Math.hypot(dx, dy);
    // 노출 표본까지의 선분이 더 가까운 공개 몸체의 원기둥 안을 지나는 경우만 가린다.
    const blockers = view.visibleEnemies.flatMap(other => {
      if (other.id === enemy.id) return [];
      const x = other.pos.x - origin.x, y = other.pos.y - origin.y;
      const t = (x * dx + y * dy) / (length * length);
      const scale = enemyScale(other);
      if (t <= 0 || t >= 1 || Math.abs(x * dy - y * dx) >= bodyRadius * scale * length) return [];
      return [{ t, base: groundHeight(view.ground, other.pos) + (other.lift ?? 0), height: 1.29 * scale }];
    });
    const foot = groundHeight(view.ground, pos) + (enemy.lift ?? 0);
    return [.65, 1.29, .15].some(height => {
      const end = foot + height * enemyScale(enemy);
      const rise = end - eye;
      const depth = front * level + rise * tilt;
      return depth > .025 && Math.abs(across) <= depth * limit * aspect &&
        Math.abs(rise * level - front * tilt) <= depth * limit &&
        !blockers.some(({ t, base, height }) => eye + rise * t >= base && eye + rise * t <= base + height) &&
        (!view.ground || !surfaceHit(view.ground, origin, pos, eye, end));
    });
  });
}

/** 보이지 않는 동안에는 마지막 목격 좌표와 플레이어의 거리만 사용한다.
 * 4칸 밖에서 칸당 500ms 단축하고, 되돌아와도 흐려진 표식을 되살리지 않는다. */
export function remember(previous: readonly Sighting[], seen: readonly Observation[], player: Coord,
  now: number, deaths: readonly string[]): Sighting[] {
  const marks: Sighting[] = [];
  for (const old of previous) {
    if (seen.some(e => e.id === old.id) || old.current && deaths.includes(old.id)) continue;
    const { id, pos, at } = old;
    const distance = Math.hypot(pos.x - player.x, pos.y - player.y);
    const penalty = Math.max(old.current ? 0 : old.penalty, (distance - 4) * 500);
    const age = now - at + penalty;
    if (distance >= 8 || age >= 5000) continue;
    const opacity = .9 - Math.max(0, age - 2000) / 4000;
    marks.push({ id, pos, at, current: false, penalty, opacity });
  }
  for (const { id, pos, reaction } of seen) marks.push({ id, pos, reaction, current: true, at: now });
  return marks;
}
