import { forms, type Form } from '../engine/stature.ts';
import { eyeHeight, groundHeight, surfaceHit } from '../engine/elevation.ts';
import type { Coord, DungeonMap, Surface } from '../engine/types.ts';
import { clearPath, obstruction } from './direct.ts';
import { bodyRadius } from './motion.ts';

export interface Outline {
  readonly pos: Coord;
  readonly foot: number;
  readonly scale: number;
  readonly form?: Form | undefined;
}

/** 원경은 고정된 논리 시야각을 사용한다. 근거리 격자 시야 안에서는 방향 제한 없이 같은 몸체 차폐를 검사한다. */
export function visibleSamples(map: DungeonMap, origin: Coord, gaze: { yaw: number; pitch: number } | null, body: Outline, foot = groundHeight(map.ground, origin)) {
  const dx = body.pos.x - origin.x, dy = body.pos.y - origin.y;
  const distance = Math.hypot(dx, dy);
  const points: Coord[] = [];
  const eye = foot + eyeHeight;
  if (!distance || gaze && dx * Math.sin(gaze.yaw) - dy * Math.cos(gaze.yaw) < distance * Math.cos(Math.PI / 3)) return points;
  const edge = (body.form ? forms[body.form].radius : bodyRadius * body.scale) / distance;
  for (const offset of [0, edge, -edge]) {
    const point = { x: body.pos.x - dy * offset, y: body.pos.y + dx * offset };
    if (!clearPath(map.tiles, origin, point)) continue;
    for (const height of [.65, 1.29, .05]) {
      const end = body.foot + height * (body.form ? forms[body.form].height / 1.3 : body.scale);
      if (gaze && Math.abs(Math.atan2(end - eye, distance) - gaze.pitch) > Math.PI / 4) continue;
      if (!map.ground || !surfaceHit(map.ground, origin, point, eye, end)) {
        points.push(point);
        break;
      }
    }
  }
  return points;
}

/** 공개 윤곽까지의 좁은 통로만 직선 미리보기에 제공한다. 지형 효과와 통행 속성은 제외한다. */
export function sightLane(map: DungeonMap, origin: Coord, bodies: readonly Outline[], foot = groundHeight(map.ground, origin),
  samples: readonly Coord[] = []) {
  // 눈높이보다 높은 표본으로 열린 선분은 바닥 중심이 능선 뒤에 숨더라도 실제 표면을 검사한다.
  const crossed = new Set<number>();
  for (const point of samples) obstruction(map.tiles, origin, point, undefined,
    /** 광선이 지난 격자점을 행 우선 번호로 한 번씩 수집한다. */
    (x, y) => crossed.add(y * map.width + x));
  const cells = new Set<number>();
  for (const { pos } of bodies) {
    const dx = pos.x - origin.x, dy = pos.y - origin.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 2));
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(origin.x + dx * i / steps), y = Math.round(origin.y + dy * i / steps);
      for (let row = y - 1; row <= y + 1; row++) {
        for (let col = x - 1; col <= x + 1; col++) {
          if (col >= 0 && col < map.width && row >= 0 && row < map.height) cells.add(row * map.width + col);
        }
      }
    }
  }
  for (const index of crossed) cells.add(index);
  return [...cells].flatMap<Coord & { surface: Surface | undefined }>(
    /** 벽이나 가려진 주변 칸을 빼고 사선에 필요한 표면 수치만 반환한다. */
    index => {
      const x = index % map.width, y = Math.floor(index / map.width);
      const point = { x, y };
      if (map.tiles[y]?.[x] === 'wall' || !crossed.has(index) && !clearPath(map.tiles, origin, point)) return [];
      const surface = map.ground?.[y]?.[x];
      if (!surface || !map.ground) return [{ x, y, surface: undefined }];
      const { level, riseX, riseY, ceiling } = surface;
      if (!crossed.has(index) && surfaceHit(map.ground, origin, point, foot + eyeHeight, level + eyeHeight)) return [];
      return [{ x, y, surface: { level, riseX, riseY, ceiling } }];
    });
}
