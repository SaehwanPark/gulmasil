import { forms } from '../engine/stature.ts';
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

/** 직접 목격을 쓰는 전장에서는 명단과 반응 요약도 현재 채운 점과 같은 적만 표시한다. */
export function markedEnemies(view: Pick<View, 'visibleEnemies'>, marks: readonly Sighting[] | undefined) {
  return marks ? view.visibleEnemies.filter(
    /** 목격 표식으로 확인 가능한 적만 명단에 남긴다. */
    e => marks.some(
    /** 같은 ID의 과거 흔적은 현재 목격으로 세지 않는다. */
    mark => mark.current && mark.id === e.id)) : view.visibleEnemies;
}

/** 공개된 몸체 중앙과 양쪽 어깨에서 지형·앞줄에 가려지지 않은 표본을 찾는다. 원경 윤곽은 제외한다. */
export function identified(view: Pick<View, 'visibleEnemies' | 'position' | 'tiles' | 'ground' | 'foot'>,
  { yaw, pitch, fov, aspect }: Camera): Observation[] {
  const origin = view.position;
  const eye = (view.foot ?? groundHeight(view.ground, origin)) + eyeHeight;
  const limit = Math.tan(fov * Math.PI / 360);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const tilt = Math.sin(pitch), level = Math.cos(pitch);
  return view.visibleEnemies.filter(/** 시선 뒤편을 제외하고 신체 일부라도 화면에 드러난 적을 고른다. */ enemy => {
    const { pos } = enemy;
    const scale = enemyScale(enemy);
    const foot = groundHeight(view.ground, pos) + (enemy.lift ?? 0);
    const x = pos.x - origin.x, y = pos.y - origin.y;
    const length = Math.hypot(x, y);
    if (x * sin - y * cos <= 0) return false;
    const shoulder = .75 * (enemy.form ? forms[enemy.form].radius : bodyRadius * scale) / length;
    // 앞줄과 겹친 몸체는 중앙선으로 식별한다. 벽이 중앙을 가릴 때는 모서리로 드러난 양쪽도 확인한다.
    const offsets = clearPath(view.tiles, origin, pos) ? [0] : [shoulder, -shoulder];
    return offsets.some(/** 중앙 또는 어깨까지의 수평 경로별로 가림 여부를 판정한다. */ offset => {
      const p = { x: pos.x - y * offset, y: pos.y + x * offset };
      if (offset !== 0 && !clearPath(view.tiles, origin, p)) return false;
      const dx = p.x - origin.x, dy = p.y - origin.y;
      const front = dx * sin - dy * cos;
      const across = dx * cos + dy * sin;
      const distance = Math.hypot(dx, dy);
      // 가리는 몸체도 공개 정보만 쓴다. 목표의 일부가 위로 드러날 수 있어 표본 높이마다 검사한다.
      const blockers = view.visibleEnemies.flatMap(
        /** 눈과 표본 사이를 가로지르는 공개된 다른 몸체의 거리 비율과 높이 구간을 모은다. */
        other => {
          if (other.id === enemy.id) return [];
          const ox = other.pos.x - origin.x, oy = other.pos.y - origin.y;
          const t = (ox * dx + oy * dy) / (distance * distance);
          const size = enemyScale(other);
          if (t <= 0 || t >= 1 || Math.abs(ox * dy - oy * dx) >= (other.form ? forms[other.form].radius : bodyRadius * size) * distance) return [];
          return [{ t, base: groundHeight(view.ground, other.pos) + (other.lift ?? 0), height: other.form ? forms[other.form].height : 1.29 * size }];
        });
      return [.65, 1.29, .15].some(/** 발밑 기준 표본 높이를 원근 투영하고 다른 몸체와 지형에 가려지는지 검사한다. */ height => {
        const end = foot + height * (enemy.form ? forms[enemy.form].height / 1.3 : scale);
        const rise = end - eye;
        const depth = front * level + rise * tilt;
        return depth > .025 && Math.abs(across) <= depth * limit * aspect &&
          Math.abs(rise * level - front * tilt) <= depth * limit &&
          !blockers.some(/** 앞줄을 지나는 시선의 높이가 해당 몸체 안에 드는지 검사한다. */ blocker => {
            const h = eye + rise * blocker.t;
            return h >= blocker.base && h <= blocker.base + blocker.height;
          }) && (!view.ground || !surfaceHit(view.ground, origin, p, eye, end));
      });
    });
  });
}

/** 보이지 않는 동안에는 마지막 목격 좌표와 플레이어의 거리만 사용한다.
 * 4칸 밖에서 칸당 500ms 단축하고, 되돌아와도 흐려진 표식을 되살리지 않는다. */
export function remember(previous: readonly Sighting[], seen: readonly Observation[], player: Coord,
  now: number, deaths: readonly string[]): Sighting[] {
  const marks: Sighting[] = [];
  for (const old of previous) {
    if (seen.some(
      /** 다시 확인한 적은 이전 표식의 감쇠 계산에서 제외한다. */
      e => e.id === old.id) || old.current && deaths.includes(old.id)) continue;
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
