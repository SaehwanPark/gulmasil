import { groundWaypoint, headroom } from './ground.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { applyTerrainEffectDetailed } from '../engine/tactics.ts';
import { sameCoord, type Coord, type GameEvent, type GameState } from '../engine/types.ts';

/** 타일 중심 간격 1, 초당 10/3칸. 한 번에 반지름보다 짧게 전진한다. */
export const motionMs = 10;
export const bodyRadius = 0.25;

export function cell(point: Coord): Coord {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

/** 벽은 중심 ±0.5의 사각형, 액터는 원이다. 적이 차지한 칸은 상호작용용으로도 비워 둔다. */
export function fits(game: GameState, point: Coord) {
  const floor = getCurrentFloorState(game);
  const center = cell(point);
  const { tiles, ground } = floor.map;
  const surface = ground?.[center.y]?.[center.x];
  if (surface && !headroom(surface)) return false;
  for (let y = center.y - 1; y <= center.y + 1; y++) {
    for (let x = center.x - 1; x <= center.x + 1; x++) {
      const tile = floor.map.tiles[y]?.[x];
      if (tile && tile !== 'wall' && (!ground || x === center.x && y === center.y ||
        groundWaypoint(tiles, ground, center, { x, y }, 0, game.player.equippedArmor?.buoyant))) continue;
      const dx = Math.max(0, Math.abs(point.x - x) - 0.5);
      const dy = Math.max(0, Math.abs(point.y - y) - 0.5);
      if (dx * dx + dy * dy < bodyRadius ** 2) return false;
    }
  }
  return !floor.enemies.some(e => e.hp > 0 && (sameCoord(e.pos, center) ||
    Math.hypot(point.x - e.pos.x, point.y - e.pos.y) < 2 * bodyRadius));
}

/** 축별로 벽을 따라 미끄러진다. 대각선 속도는 직선과 동일하다. */
export function stride(game: GameState, from: Coord, yaw: number): Coord {
  const dx = Math.sin(yaw) * motionMs / 300;
  const dy = -Math.cos(yaw) * motionMs / 300;
  const next = { x: from.x + dx, y: from.y + dy };
  if (fits(game, next)) return next;
  const horizontal = { x: next.x, y: from.y };
  const vertical = { x: from.x, y: next.y };
  const axes = Math.abs(dx) > Math.abs(dy) ? [horizontal, vertical] : [vertical, horizontal];
  return axes.find(point => fits(game, point)) ?? from;
}

/** 새 칸에 들어갈 때만 지형·시야와 공개 이동 사건을 갱신한다. */
export function crossCell(game: GameState, to: Coord): GameState {
  const floor = getCurrentFloorState(game);
  const tile = floor.map.tiles[to.y]?.[to.x];
  if (!tile || tile === 'wall') throw new Error('이동 가능한 지형이 필요합니다');
  const events: GameEvent[] = [{ type: 'moved', actorId: game.player.id, from: game.player.pos, to }];
  const floats = game.player.equippedArmor?.buoyant && floor.map.ground?.[to.y]?.[to.x]?.crossing;
  const { actor, lethalCause } = applyTerrainEffectDetailed({ ...game.player, pos: to }, floats ? 'floor' : tile, events);
  const visible = computeFov(floor.map, to, actor.fovRadius);
  const turn = game.turn + 1;
  if (lethalCause) events.push(
    { type: 'actor_died', actorId: actor.id, actorName: actor.name, byActorId: 'terrain' },
    { type: 'defeat_slain', turn },
  );
  return {
    ...game, player: actor, turn, visible, eventLog: [...game.eventLog, ...events],
    floors: game.floors.map(f => f === floor ? { ...f, explored: mergeExplored(f.explored, visible) } : f),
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
