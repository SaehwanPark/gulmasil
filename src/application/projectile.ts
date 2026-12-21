import type { Coord } from '../engine/types.ts';
import { wyvernParts } from './wyvernBody.ts';
import { forms, core, size, type Stature } from '../engine/stature.ts';
import { obstruction, type Direct } from './direct.ts';
import type { observeExperimentalClock } from './experimentalClock.ts';
import { bodyRadius } from './motion.ts';

import { eyeHeight, groundHeight, surfaceHit } from '../engine/elevation.ts';
export { eyeHeight };

type View = ReturnType<typeof observeExperimentalClock>['observation'];

/** 평상시 모델 크기와 조준 몸체가 공유하는 배율이다. */
export function enemyScale(enemy: { stature?: Stature | undefined; isBoss?: boolean | undefined; eliteTrait?: string | undefined }) {
  return enemy.stature ? size[enemy.stature] : enemy.isBoss ? 1.29 : enemy.eliteTrait ? 1.1 : 1;
}

/** 이미 명중을 확인한 수평 광선과 몸체의 첫 접점. 높이 판정은 각 사선이 담당한다. */
export function contactDistance(from: Coord, to: Coord, yaw: number, radius: number) {
  const x = to.x - from.x, y = to.y - from.y;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const chord = (radius + .12) ** 2 - (x * cos + y * sin) ** 2;
  return Math.max(0, x * sin - y * cos - Math.sqrt(Math.max(0, chord)));
}

/** 수평 거리 단위로 공개 공간과 몸체 원기둥의 교차 구간을 구한다. 관통 한도에서 비행도 끝난다. */
export function projectilePath(view: View, intent: Direct) {
  if (view.rules < 9 || intent.attack === 'melee' || (intent.attack === 'shoot' && !view.shootRange)) return undefined;
  const skill = intent.attack === 'skill' ? view.skills.find(
    /** 지정 기술의 직선 판정 지원 여부와 관통 한도를 조회한다. */
    s => s.id === intent.skillId) : undefined;
  if (intent.attack === 'skill' && !skill?.straight) return undefined;
  const limit = skill?.aoe?.shape === 'line_pierce' ? skill.aoe.maxTargets ?? Infinity
    : skill ? 1 : 1 + (view.weapon?.shootPierceCount ?? 0);
  const origin = view.position;
  const dx = Math.sin(intent.yaw), dy = -Math.cos(intent.yaw);
  const slope = Math.tan(intent.pitch ?? 0);
  const plane = slope > 0 ? (1.79 - eyeHeight) / slope : slope < 0 ? -eyeHeight / slope : Infinity;
  const height = (view.foot ?? groundHeight(view.ground, origin)) + eyeHeight;
  const length = Math.min(view.ground ? Infinity : plane, view.tiles.length + (view.tiles[0]?.length ?? 0));
  const end = { x: origin.x + length * dx, y: origin.y + length * dy };
  const tiles = view.sight ? view.tiles.map(/** 추가 사선 정보를 합치기 전 원본 타일 행을 복사한다. */ row => [...row]) : undefined;
  const visible = view.sight ? view.visible.map(
    /** 공개 사선으로 기존 가시성 격자를 변경하지 않도록 복사한다. */
    row => [...row]) : undefined;
  const ground = view.sight && view.ground ? view.ground.map(
    /** 사선에 알려진 표면은 별도 높이 격자에 합친다. */
    row => [...row]) : undefined;
  for (const point of view.sight ?? []) {
    const row = tiles?.[point.y], mask = visible?.[point.y], surfaces = ground?.[point.y];
    if (row && mask) {
      row[point.x] = 'floor';
      mask[point.x] = true;
      if (surfaces && point.surface) surfaces[point.x] = point.surface;
    }
  }
  const terrain = ground ?? view.ground;
  const hit = terrain && surfaceHit(terrain, origin, end, height, height + slope * length);
  const baseReach = length * Math.min(hit?.fraction ?? 1, obstruction(tiles ?? view.tiles, origin, end, visible ?? view.visible) ?? 1);
  // 규칙 86부터 근접 기반 직선 관통 검기(대공 검기 등)는 명시된 사거리를 넘지 않는다.
  const reach = view.rules >= 86 && skill?.aoe?.shape === 'line_pierce' && skill.delivery === 'melee'
    ? Math.min(baseReach, skill.range) : baseReach;
  const bodies = [...view.visibleEnemies, ...(view.outlines ?? []).map(
    /** 먼 윤곽의 입력 순서를 개별 몸체와 함께 보존한다. */
    (body, index) => ({ ...body, index }))];
  const hits = bodies.flatMap(/** 광선과 겹치고 차폐보다 앞선 몸체의 충돌 거리와 핵 적중 여부를 구한다. */ enemy => {
    const scale = 'scale' in enemy ? enemy.scale : enemyScale(enemy);
    const body = enemy.form && forms[enemy.form];
    const level = 'foot' in enemy ? enemy.foot : groundHeight(view.ground, enemy.pos) + (enemy.lift ?? 0);
    const parts = enemy.form === 'wyvern' ? wyvernParts(enemy.pos, enemy.facing ?? Math.PI) : [{
      pos: enemy.pos, radius: body?.radius ?? bodyRadius * scale, base: 0, height: body?.height ?? 1.3 * scale,
    }];
    // 머리와 몸통을 모두 관통해도 한 개체에서 가장 이른 한 번만 소모한다.
    return parts.flatMap(({ pos, radius: extent, height: top, base }) => {
      const x = pos.x - origin.x, y = pos.y - origin.y;
      const radius = extent + .12;
      const along = dx * x + dy * y;
      const chord = radius ** 2 - (dy * x - dx * y) ** 2;
      if (chord < -1e-9 || along <= 0) return [];
      const half = Math.sqrt(Math.max(0, chord));
      let distance = Math.max(0, along - half);
      const foot = level + base;
      if ((view.ground || body) && slope) {
        // 수평 원 안에 먼저 들어간 뒤 머리나 발을 통과할 수도 있다.
        const entry = ((slope > 0 ? foot : foot + top) - height) / slope;
        distance = Math.max(distance, entry);
      }
      const above = height + slope * distance - foot;
      if (distance >= reach || distance > along + half || above < -1e-9 || above > top + 1e-9) return [];
      // 핵은 플레이어를 향한 흉갑 앞에 있다. 몸체 적중을 확인한 같은 광선으로만 검사한다.
      const d = Math.hypot(x, y);
      const front = Math.max(0, d - core.forward * scale);
      const coreDepth = along * front / d;
      const coreHit = 'id' in enemy && enemy.stature === 'heart' && enemy.phase === 3 && coreDepth < reach &&
        Math.hypot((dy * x - dx * y) * front / d, height + coreDepth * slope - foot - core.height * scale) <= core.radius * scale;
      return [{ enemy, distance, coreHit }];
    }).sort((a, b) => a.distance - b.distance).slice(0, 1);
  }).sort(
    /** 앞쪽 충돌부터 관통 한도를 적용하고 식별 가능한 동점은 ID로 정한다. */
    (a, b) => a.distance - b.distance || ('id' in a.enemy && 'id' in b.enemy ? (a.enemy.id < b.enemy.id ? -1 : 1) : 0)).slice(0, limit);
  return { origin, height, dx, dy, slope, distance: hits[limit - 1]?.distance ?? reach, impacts: hits,
    coreId: hits.flatMap(
      /** 식별 가능한 핵 적중 중 첫 개체를 고를 ID만 남긴다. */
      h => h.coreHit && 'id' in h.enemy ? [h.enemy.id] : [])[0],
    targets: hits.flatMap(/** 신원이 공개된 충돌 대상만 개체 목록에 남긴다. */ h => 'id' in h.enemy ? [h.enemy] : []) };
}
