import { groundHeight, surfaceHit } from '../engine/elevation.ts';
import { size } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Actor, type Coord } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { cell, reachRadius, separation } from './motion.ts';

function descent(state: ExperimentalClockState, actor: Actor) {
  const at = state.enemyTimers.find(t => t.id === actor.id)?.telegraphAt;
  return at === undefined ? 0 : Math.max(0, Math.min(1, 1 - (at - state.timeMs) / 500));
}

function altitude(state: ExperimentalClockState, actor: Actor) {
  if (!actor.stature) return 0;
  const base = (actor.stature === 'gallery' ? 5.6 : 3.2) + .35 * Math.sin(state.timeMs / 370);
  const ground = getCurrentFloorState(state.game).map.ground;
  const ceiling = ground?.[actor.pos.y]?.[actor.pos.x]?.ceiling;
  const limit = (ceiling ?? Infinity) - groundHeight(ground, actor.pos) - 1.31 * size[actor.stature];
  return Math.max(0, Math.min(limit, base));
}

/** 지면에서 발까지의 칸 수. 재사용 시간은 착지 후 반격 구간이며 마지막 450ms에 이륙한다. */
export function liftOf(state: ExperimentalClockState, actor: Actor) {
  if (actor.flight === 'hover') return .4;
  if (actor.flight !== 'dive') return 0;
  if (!actor.stature) return actor.cooldowns.telegraph ? 0 : 1.5;
  const timer = state.enemyTimers.find(t => t.id === actor.id);
  const remaining = actor.cooldowns.telegraph ?? 0;
  const next = timer?.cooldownTicks.find(t => t.id === 'telegraph')?.at;
  const rise = remaining === 0 ? 1 : remaining === 1 && next ? Math.max(0, 1 - (next - state.timeMs) / 450) : 0;
  return altitude(state, actor) * rise * (1 - descent(state, actor));
}

/** 중심선과 몸통 가장자리의 발·머리 궤적을 검사한다. 날개 장식은 충돌 폭에서 뺀다. */
export function flyThrough(state: ExperimentalClockState, actor: Actor, from: Coord, to: Coord, start: number, end: number) {
  if (!actor.stature || !actor.flight) return true;
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  if (!ground) return false;
  const extent = reachRadius(actor.stature);
  const foot = groundHeight(ground, from) + start;
  const target = groundHeight(ground, to) + end;
  const height = 1.3 * size[actor.stature];
  for (const x of [-extent, 0, extent]) {
    for (const y of [-extent, 0, extent]) {
      const a = { x: from.x + x, y: from.y + y }, b = { x: to.x + x, y: to.y + y };
      const tile = cell(a);
      if (tiles[tile.y]?.[tile.x] === 'wall' || !clearPath(tiles, a, b) ||
        surfaceHit(ground, a, b, foot + .01, target + .01) ||
        surfaceHit(ground, a, b, foot + height, target + height)) return false;
    }
  }
  return true;
}

/** 강하 목표는 고정한다. 착지 때만 점유를 확인해 인접한 빈 공간으로 비켜 선다. */
export function landingSite(state: ExperimentalClockState, actor: Actor, target: Coord, occupied: boolean) {
  const floor = getCurrentFloorState(state.game);
  const player = state.position ?? state.game.player.pos;
  const lift = altitude(state, actor);
  const choices = [target, ...DIRECTIONS.map(dir => offsetCoord(target, dir))];
  if (occupied) choices.push(actor.pos, ...DIRECTIONS.map(dir => offsetCoord(actor.pos, dir)));
  return choices.find(p =>
    (!occupied || !sameCoord(p, state.game.player.pos) && Math.hypot(p.x - player.x, p.y - player.y) >= separation(actor.stature) &&
      !floor.enemies.some(e => e.id !== actor.id && e.hp > 0 && sameCoord(p, e.pos))) &&
    flyThrough(state, actor, actor.pos, p, lift, 0));
}

/** 고공 선회와 마지막 500ms의 강하를 관찰·피격·렌더링에서 같은 논리 시각에 평가한다. */
export function circle(state: ExperimentalClockState, actor: Actor, center: Coord, lift: number) {
  if (!actor.stature || !lift) return center;
  if (actor.pendingTelegraph) {
    const t = descent(state, actor);
    const end = t && landingSite(state, actor, actor.pendingTelegraph.targetPos, false);
    return end ? { x: center.x + (end.x - center.x) * t, y: center.y + (end.y - center.y) * t } : center;
  }
  const phase = state.timeMs / 600;
  const radius = .7 * Math.min(1, lift / 3);
  const pos = { x: center.x + Math.sin(phase) * radius, y: center.y + Math.cos(phase) * radius };
  return flyThrough(state, actor, center, pos, lift, lift) ? pos : center;
}
