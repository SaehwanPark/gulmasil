import { wyvernParts } from './wyvernBody.ts';
import type { Form } from '../engine/stature.ts';
import { exposed, eyeHeight, groundHeight } from '../engine/elevation.ts';
import { clearPath, contacts, inBlast } from './direct.ts';
import { cell } from './motion.ts';
import { hasLineOfSight } from '../engine/fov.ts';
import { resolveSkillAreaAndTargets, skillAllowsEmptyTile } from '../engine/tactics.ts';
import { chebyshevDistance, sameCoord, type Coord } from '../engine/types.ts';
import type { observeExperimentalClock } from './experimentalClock.ts';

type View = ReturnType<typeof observeExperimentalClock>['observation'];
export type Skill = View['skills'][number];
export interface Preview {
  skill: Skill;
  center: Coord | undefined;
  error: string;
  tiles: readonly Coord[];
  targets: readonly string[];
  uncertain: boolean;
}

/** 관찰과 효과 판정이 공유한다. 타일 표시는 해당 중심에 몸체가 있을 때의 영향이다. */
function spatialArea(view: View, skill: Skill, cursor?: Coord): Preview {
  const origin = view.position;
  const center = skill.target === 'self' ? origin : cursor;
  /** 공간 조준이 불가능하면 오류를 남기고 범위와 표적은 비운다. */
  const invalid = (error: string): Preview => ({ skill, center, error, tiles: [], targets: [], uncertain: false });
  if (!skill.usableNow) return invalid(skill.cooldownRemaining ? '재사용 대기 중' : '자원 부족');
  if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y)) return invalid('바닥을 조준하세요');
  const point = cell(center);
  const distance = Math.hypot(center.x - origin.x, center.y - origin.y);
  if (skill.target !== 'self' && (!distance || distance > skill.range)) return invalid('사거리 밖');
  if (!view.visible[point.y]?.[point.x]) return invalid('시야 밖');
  const foot = view.rules >= 18 ? view.foot : undefined;
  const eye = eyeHeight + (foot === undefined ? 0 : foot - groundHeight(view.ground, origin));
  if (!clearPath(view.tiles, origin, center) || !exposed(view.ground, origin, center, eye, 0)) {
    return invalid(view.tiles[point.y]?.[point.x] === 'wall' ? '막힌 타일' : '시야선 차단');
  }
  const shape = skill.aoe;
  if (!shape) return invalid('범위 기술이 아닙니다');
  /** 비룡의 일부만 폭발에 닿아도 대상 하나로 계산한다. */
  const within = (e: { pos: Coord; form?: Form | undefined; facing?: number | undefined }, radius: number) =>
    e.form === 'wyvern' ? wyvernParts(e.pos, e.facing ?? Math.PI).some(part =>
      inBlast(view.tiles, center, radius, part.pos, view.ground, part.radius)) :
      inBlast(view.tiles, center, radius, e.pos, view.ground);
  /** 범위 중심에서 가까운 순서로 연속 좌표를 비교한다. */
  const byDistance = (a: Coord, b: Coord) =>
    Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y);
  if (shape.shape === 'visible_multi') {
    const chosen = view.visibleEnemies.filter(
      /** 가시 적 중 사거리와 지형 차폐를 통과한 적을 고른다. */
      e => (e.form !== 'wyvern' || (e.lift ?? 0) <= 1.3) && within(e, skill.range))
      .sort(
        /** 다중 기술의 거리 동점은 개체 ID 순으로 푼다. */
        (a, b) => byDistance(a.pos, b.pos) || (a.id < b.id ? -1 : 1)).slice(0, shape.maxTargets);
    if (!chosen.length) return invalid('적이 필요합니다');
    return { skill, center, error: '', tiles: chosen.map(
      /** 표적이 있는 칸에 다중 기술의 예상 범위를 표시한다. */
      e => e.pos), targets: chosen.map(
      /** 실제 명중과 구분할 관찰 대상 ID를 남긴다. */
      e => e.id), uncertain: false };
  }
  const yaw = Math.atan2(center.x - origin.x, origin.y - center.y);
  const radius = shape.shape === 'around_self' || shape.shape === 'burst' ? shape.radius : undefined;
  const extent = Math.ceil(radius ?? skill.range) + 1;
  const cells = [];
  let uncertain = false;
  const anchor = cell(radius !== undefined ? center : origin);
  for (let y = anchor.y - extent; y <= anchor.y + extent; y++) {
    for (let x = anchor.x - extent; x <= anchor.x + extent; x++) {
      const tile = view.tiles[y]?.[x];
      const pos = { x, y };
      if (!tile || tile === 'wall' || shape.shape !== 'burst' && sameCoord(pos, view.player.pos)) continue;
      if (tile === 'unknown') { uncertain = true; continue; }
      cells.push({ pos, id: x + ',' + y });
    }
  }
  const sweep = { reach: shape.shape === 'cleave' ? skill.range + 0.2 : distance,
    halfAngle: shape.shape === 'cleave' && shape.width >= 3 ? Math.PI / 4 : 0 };
  /** 지형 칸과 보이는 몸체에 같은 폭발 또는 접촉 판정을 쓴다. */
  const affected = <T extends { pos: Coord; id: string }>(list: readonly T[]) =>
    radius !== undefined ? list.filter(
      /** 중심과 지형으로 가로막히지 않은 반경 내 후보를 고른다. */
      e => within(e, radius))
      .sort(
        /** 폭발 중심에서 같은 거리의 대상도 ID로 순서를 고정한다. */
        (a, b) => byDistance(a.pos, b.pos) || (a.id < b.id ? -1 : 1))
      : contacts(view.tiles, origin, yaw, sweep, list, view.ground, foot);
  const tiles = affected(cells).map(/** 영향받는 후보 칸에서 위치만 추린다. */ e => e.pos);
  const bodies = view.visibleEnemies.filter(
    /** 높이 뜬 특수 체형은 지상 기술의 예상 표적에서 뺀다. */
    e => !e.stature && e.form !== 'wyvern' || (e.lift ?? 0) <= 1.3);
  const targets = affected(bodies).slice(0, shape.shape === 'line_pierce' ? shape.maxTargets : undefined);
  if (skill.target !== 'self' && !skillAllowsEmptyTile(skill) && !targets.length) return invalid('적이 필요합니다');
  return { skill, center, error: '', tiles, targets: targets.map(
    /** 관통 수 제한을 거친 대상의 ID를 순서대로 알린다. */
    e => e.id), uncertain };
}

/** 알려지지 않은 지형은 차단하고 관찰 가능한 적만 세어 실제 명중과 구분한다. */
export function previewSkill(view: View, skill: Skill, cursor?: Coord): Preview {
  if (view.rules >= 5 && skill.aoe) return spatialArea(view, skill, cursor);
  const origin = view.player.pos;
  const center = skill.target === 'self' ? origin : cursor;
  /** 격자 조준이 거절되면 이유와 빈 결과를 함께 돌려준다. */
  const invalid = (error: string): Preview => ({ skill, center, error, tiles: [], targets: [], uncertain: false });
  if (!skill.usableNow) return invalid(skill.cooldownRemaining ? '재사용 대기 중' : '자원 부족');
  if (!center) return invalid('바닥을 조준하세요');
  const distance = chebyshevDistance(origin, center);
  if (skill.target !== 'self' && (!distance || distance > skill.range)) return invalid('사거리 밖');
  if (!view.visible[center.y]?.[center.x]) return invalid('시야 밖');
  const tile = view.tiles[center.y]?.[center.x];
  if (!tile || tile === 'wall' || tile === 'unknown') return invalid('막힌 타일');
  const map = {
    startPos: origin, width: view.tiles[0]?.length ?? 0, height: view.tiles.length,
    tiles: view.tiles.map(
      /** 공개 격자만으로 시선 검사에 쓸 별도 행을 만든다. */
      row => row.map(
        /** 미탐색 타일을 벽으로 취급해 숨은 사선을 드러내지 않는다. */
        t => t === 'unknown' ? 'wall' as const : t)),
  };
  if (skill.requiresLos && !hasLineOfSight(map, origin, center)) return invalid('시야선 차단');
  if (skill.target !== 'self' && !skillAllowsEmptyTile(skill) &&
    !view.visibleEnemies.some(
      /** 빈칸을 허용하지 않는 기술은 중심에 보이는 적이 필요하다. */
      e => sameCoord(e.pos, center))) return invalid('적이 필요합니다');
  const area = resolveSkillAreaAndTargets({ map, skill, targetPos: center, playerPos: origin, enemies: view.visibleEnemies });
  if (skill.aoe?.shape === 'visible_multi' && !area.targetEnemies.length) return invalid('적이 필요합니다');
  const radius = skill.aoe?.shape === 'burst' || skill.aoe?.shape === 'around_self' ? skill.aoe.radius : 0;
  const uncertain = view.tiles.some(
    /** 영향 반경과 시야가 겹치지 않는 칸이 있는 행을 찾는다. */
    (row, y) => row.some(
      /** 체비쇼프 반경 안의 보이지 않는 칸은 예측을 불확실하게 만든다. */
      (_, x) =>
        Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) <= radius && !view.visible[y]?.[x]));
  return { skill, center, error: '', tiles: area.areaTiles, targets: area.targetEnemies.map(
    /** 공개 정보로 판단한 예상 적의 ID만 전달한다. */
    e => e.id), uncertain };
}
