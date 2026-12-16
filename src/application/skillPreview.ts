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
  const byDistance = (a: Coord, b: Coord) =>
    Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y);
  if (shape.shape === 'visible_multi') {
    const chosen = view.visibleEnemies.filter(e => inBlast(view.tiles, origin, skill.range, e.pos, view.ground))
      .sort((a, b) => byDistance(a.pos, b.pos) || (a.id < b.id ? -1 : 1)).slice(0, shape.maxTargets);
    if (!chosen.length) return invalid('적이 필요합니다');
    return { skill, center, error: '', tiles: chosen.map(e => e.pos), targets: chosen.map(e => e.id), uncertain: false };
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
  const affected = <T extends { pos: Coord; id: string }>(list: readonly T[]) =>
    radius !== undefined ? list.filter(e => inBlast(view.tiles, center, radius, e.pos, view.ground))
      .sort((a, b) => byDistance(a.pos, b.pos) || (a.id < b.id ? -1 : 1))
      : contacts(view.tiles, origin, yaw, sweep, list, view.ground, foot);
  const tiles = affected(cells).map(e => e.pos);
  const bodies = view.visibleEnemies.filter(e => !e.stature || (e.lift ?? 0) <= 1.3);
  const targets = affected(bodies).slice(0, shape.shape === 'line_pierce' ? shape.maxTargets : undefined);
  if (skill.target !== 'self' && !skillAllowsEmptyTile(skill) && !targets.length) return invalid('적이 필요합니다');
  return { skill, center, error: '', tiles, targets: targets.map(e => e.id), uncertain };
}

/** 알려지지 않은 지형은 차단하고 관찰 가능한 적만 세어 실제 명중과 구분한다. */
export function previewSkill(view: View, skill: Skill, cursor?: Coord): Preview {
  if (view.rules >= 5 && skill.aoe) return spatialArea(view, skill, cursor);
  const origin = view.player.pos;
  const center = skill.target === 'self' ? origin : cursor;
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
    tiles: view.tiles.map(row => row.map(t => t === 'unknown' ? 'wall' as const : t)),
  };
  if (skill.requiresLos && !hasLineOfSight(map, origin, center)) return invalid('시야선 차단');
  if (skill.target !== 'self' && !skillAllowsEmptyTile(skill) &&
    !view.visibleEnemies.some(e => sameCoord(e.pos, center))) return invalid('적이 필요합니다');
  const area = resolveSkillAreaAndTargets({ map, skill, targetPos: center, playerPos: origin, enemies: view.visibleEnemies });
  if (skill.aoe?.shape === 'visible_multi' && !area.targetEnemies.length) return invalid('적이 필요합니다');
  const radius = skill.aoe?.shape === 'burst' || skill.aoe?.shape === 'around_self' ? skill.aoe.radius : 0;
  const uncertain = view.tiles.some((row, y) => row.some((_, x) =>
    Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) <= radius && !view.visible[y]?.[x]));
  return { skill, center, error: '', tiles: area.areaTiles, targets: area.targetEnemies.map(e => e.id), uncertain };
}
