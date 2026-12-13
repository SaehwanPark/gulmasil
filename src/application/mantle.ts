import { groundHeight } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Coord, GameState } from '../engine/types.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import type { Air } from './jump.ts';
import { cell, fits, motionMs } from './motion.ts';

export interface Grip {
  readonly resumeUntil?: number | undefined;
  readonly target: Coord;
  readonly since: number;
  readonly startFoot: number;
}

export const holdMs = 100;
export const climbMs = holdMs + 300;

/** 손이 닿는 바로 앞 한 변만 허용한다. 등반 중에도 머리 공간과 위쪽 점유를 재확인한다. */
export function reachableLip(game: GameState, from: Coord, grip: Grip) {
  const { ground } = getCurrentFloorState(game).map;
  const base = cell(from);
  const { target, startFoot } = grip;
  const dx = target.x - base.x, dy = target.y - base.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1 ||
    (from.x - base.x) * dx + (from.y - base.y) * dy < .42) return false;
  const top = groundHeight(ground, target);
  const ceiling = ground?.[base.y]?.[base.x]?.ceiling;
  return top - startFoot > .25 && top - startFoot <= .65 && top - groundHeight(ground, from) <= 1.1 &&
    (ceiling == null || top + 1.3 <= ceiling) && fits(game, target, top);
}

/** 도약을 유지한 채 정면으로 접근할 때만 붙잡는다. 재개 직후에는 키를 다시 누를 때까지 최대 100ms 동안만 진행을 보류한다. */
export function mantle(state: ExperimentalClockState, from: Coord, air: Air, yaw: number | undefined, stunned: boolean) {
  const at = state.timeMs + motionMs;
  const base = cell(from);
  let grip = air.grip;
  if (!grip) {
    if (!state.jumpHeld || yaw === undefined || air.launch === undefined || !state.gaze ||
      state.pendingAction || state.queued || Math.cos(yaw - state.gaze.yaw) < .8) return;
    const dx = Math.sin(yaw), dy = -Math.cos(yaw);
    const target = Math.abs(dx) > Math.abs(dy)
      ? { ...base, x: base.x + Math.sign(dx) } : { ...base, y: base.y + Math.sign(dy) };
    grip = { target, since: state.timeMs, startFoot: air.foot };
    if (!reachableLip(state.game, from, grip)) return;
  }
  const { target, since, startFoot } = grip;
  const away = yaw !== undefined && Math.sin(yaw) * (target.x - base.x) - Math.cos(yaw) * (target.y - base.y) < -.1;
  const waiting = !state.jumpHeld && grip.resumeUntil !== undefined && state.timeMs <= grip.resumeUntil;
  if (stunned || away || (!state.jumpHeld && !waiting) || !reachableLip(state.game, from, grip)) {
    return { position: from, air: { foot: air.foot, speed: 0, at } };
  }
  if (waiting) return { position: from, air: { ...air, at, grip: { ...grip, since: since + motionMs } } };
  const elapsed = state.timeMs - since;
  if (elapsed >= climbMs) return { position: target, air: undefined };
  const top = groundHeight(getCurrentFloorState(state.game).map.ground, target);
  const foot = startFoot + (top - startFoot) * Math.max(0, elapsed - holdMs) / (climbMs - holdMs);
  return { position: from, air: { foot, speed: 0, grip, at } };
}
