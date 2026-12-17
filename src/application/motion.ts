import { forms, type Form, size, type Stature } from '../engine/stature.ts';
import type { ClockRules } from './clockRules.ts';
import { groundHeight } from '../engine/elevation.ts';
import { groundWaypoint, headroom } from './ground.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { applyTerrainEffectDetailed } from '../engine/tactics.ts';
import { sameCoord, type Coord, type GameEvent, type GameState } from '../engine/types.ts';

/** 타일 중심 간격 1, 초당 10/3칸. 한 번에 반지름보다 짧게 전진한다. */
export const motionMs = 10;
export const bodyRadius = 0.25;

/** 체형 배율을 반영한 접촉 반경을 칸 단위로 구한다. */
export function reachRadius(stature?: Stature, form?: Form) {
  if (form) return forms[form].radius;
  return bodyRadius * (stature ? size[stature] : 1);
}

/** 거인의 발과 어깨 안으로 카메라가 파고들지 않게 한다. 단검도 정면에서 몸체에 닿는다. */
export function separation(stature?: Stature, form?: Form) {
  const margin = stature === 'heart' ? .6 : stature === 'shrine' ? .25 : 0;
  return bodyRadius + reachRadius(stature, form) + margin;
}

/** 규칙 45까지는 착지한 망령이 추격할 때 일반 크기로 접근했다. 당시 저장도 같은 간격까지 유효하다. */
export function pursuitGap(actor: GameState['player'], rules: ClockRules) {
  return separation(rules < 46 && actor.flight === 'dive' ? undefined : actor.stature, actor.form);
}

/** 연속 위치를 가장 가까운 칸 중심의 정수 좌표로 바꾼다. */
export function cell(point: Coord): Coord {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

/** 벽은 중심 ±0.5의 사각형, 액터는 원이다. 저장 복원에서만 과거 추격 간격을 허용한다. */
export function fits(game: GameState, point: Coord, foot?: number, restoring?: ClockRules): boolean {
  const floor = getCurrentFloorState(game);
  const center = cell(point);
  const { tiles, ground } = floor.map;
  const surface = ground?.[center.y]?.[center.x];
  if (surface && (!headroom(surface) || foot !== undefined &&
    (groundHeight(ground, point) > foot + .25 || surface.ceiling !== null && foot + 1.3 > surface.ceiling))) return false;
  for (let y = center.y - 1; y <= center.y + 1; y++) {
    for (let x = center.x - 1; x <= center.x + 1; x++) {
      const tile = floor.map.tiles[y]?.[x];
      if (tile && tile !== 'wall' && (!ground || foot !== undefined || x === center.x && y === center.y ||
        groundWaypoint(tiles, ground, center, { x, y }, 0, game.player.equippedArmor?.buoyant))) continue;
      const dx = Math.max(0, Math.abs(point.x - x) - 0.5);
      const dy = Math.max(0, Math.abs(point.y - y) - 0.5);
      if (dx * dx + dy * dy < bodyRadius ** 2) return false;
    }
  }
  // 공중 망령은 바닥 칸을 예약하지 않는다. 강하 중 몸체는 applyMotion이, 착지 점유는 landingSite가 검사한다.
  return !floor.enemies.some(
    /** 사망자와 공중 급강하 대기 개체를 빼고 몸체 간격을 검사한다. */
    e => e.hp > 0 && e.form !== 'wyvern' && !(e.stature && e.flight === 'dive' && !e.cooldowns.telegraph) &&
    (sameCoord(e.pos, center) ||
    Math.hypot(point.x - e.pos.x, point.y - e.pos.y) < (restoring ? pursuitGap(e, restoring) : separation(e.stature, e.form))));
}

/** 축별로 벽을 따라 미끄러진다. 대각선 속도는 직선과 동일하다. */
export function stride(game: GameState, from: Coord, yaw: number, foot?: number, scale = 1): Coord {
  const dx = Math.sin(yaw) * motionMs / 300 * scale;
  const dy = -Math.cos(yaw) * motionMs / 300 * scale;
  const next = { x: from.x + dx, y: from.y + dy };
  if (fits(game, next, foot)) return next;
  const horizontal = { x: next.x, y: from.y };
  const vertical = { x: from.x, y: next.y };
  const axes = Math.abs(dx) > Math.abs(dy) ? [horizontal, vertical] : [vertical, horizontal];
  return axes.find(/** 보폭 후보 중 현재 발 높이로 들어갈 수 있는 첫 위치를 택한다. */ point => fits(game, point, foot)) ?? from;
}

/** 공중 진입은 구름만, 같은 칸에 착지하면 이동 사건 없이 지면 효과만 적용한다. */
export function crossCell(game: GameState, to: Coord, airborne = false): GameState {
  const floor = getCurrentFloorState(game);
  const tile = floor.map.tiles[to.y]?.[to.x];
  if (!tile || tile === 'wall') throw new Error('이동 가능한 지형이 필요합니다');
  const landing = sameCoord(game.player.pos, to);
  const events: GameEvent[] = landing ? [] : [{ type: 'moved', actorId: game.player.id, from: game.player.pos, to }];
  const floats = game.player.equippedArmor?.buoyant && floor.map.ground?.[to.y]?.[to.x]?.crossing;
  const skip = floats || (tile === 'poison_cloud' ? landing : airborne);
  const { actor, lethalCause } = applyTerrainEffectDetailed({ ...game.player, pos: to }, skip ? 'floor' : tile, events);
  const visible = computeFov(floor.map, to, actor.fovRadius);
  const turn = landing ? game.turn : game.turn + 1;
  if (lethalCause) events.push(
    { type: 'actor_died', actorId: actor.id, actorName: actor.name, byActorId: 'terrain' },
    { type: 'defeat_slain', turn },
  );
  return {
    ...game, player: actor, turn, visible, eventLog: [...game.eventLog, ...events],
    floors: game.floors.map(
      /** 넘어간 칸의 새 시야는 현재 층의 탐색 기억에만 더한다. */
      f => f === floor ? { ...f, explored: mergeExplored(f.explored, visible) } : f),
    ...(lethalCause ? { status: 'defeat', deathCause: lethalCause } : {}),
  };
}

/** 한 걸음도 직선이 벽 모서리를 스치면 열린 옆 칸을 경유한다. 양쪽이 막히면 거부한다. */
export function waypoint(game: GameState, start: Coord, end: Coord, lift?: number): Coord | undefined {
  const { tiles, ground } = getCurrentFloorState(game).map;
  return groundWaypoint(tiles, ground, start, end, lift, lift === undefined && game.player.equippedArmor?.buoyant);
}

/** 논리 시간 비율만 사용한다. 표시와 충돌·명중에서 동일한 경로를 평가한다. */
export function follow(game: GameState, from: Coord, to: Coord, fraction: number, lift?: number): Coord {
  const middle = waypoint(game, cell(from), to, lift);
  if (!middle || fraction <= 0) return from;
  if (fraction >= 1) return to;
  const a = fraction < 0.5 ? from : middle;
  const b = fraction < 0.5 ? middle : to;
  const t = fraction * 2 % 1;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
