import { wyvernPose } from './wyvern.ts';
import { groundHeight, surfaceHit } from '../engine/elevation.ts';
import { forms, size, wingOf } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Actor, type Coord } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { cell, reachRadius, separation } from './motion.ts';

/** 예고 종료 전 마지막 500ms의 급강하 진행률을 0에서 1 사이로 제한한다. */
function descent(state: ExperimentalClockState, actor: Actor) {
  const at = state.enemyTimers.find(/** 개체별 예고 종료 시각으로 강하 시작을 정한다. */ t => t.id === actor.id)?.telegraphAt;
  return at === undefined ? 0 : Math.max(0, Math.min(1, 1 - (at - state.timeMs) / 500));
}

/** 체형과 논리 시각에 따른 비행 높이를 발판과 천장 사이로 제한한다. */
function altitude(state: ExperimentalClockState, actor: Actor) {
  const wing = wingOf(actor);
  if (wing && actor.form) {
    const ground = getCurrentFloorState(state.game).map.ground;
    const ceiling = ground?.[actor.pos.y]?.[actor.pos.x]?.ceiling;
    return Math.max(0, Math.min(wing.lift, (ceiling ?? Infinity) - groundHeight(ground, actor.pos) - forms[actor.form].height - .02));
  }
  if (!actor.stature) return 0;
  const base = (actor.stature === 'gallery' ? 5.6 : 3.2) + .35 * Math.sin(state.timeMs / 370);
  const ground = getCurrentFloorState(state.game).map.ground;
  const ceiling = ground?.[actor.pos.y]?.[actor.pos.x]?.ceiling;
  const limit = (ceiling ?? Infinity) - groundHeight(ground, actor.pos) - 1.31 * size[actor.stature];
  return Math.max(0, Math.min(limit, base));
}

/** 지면에서 발까지의 칸 수. 재사용 시간은 착지 후 반격 구간이며 마지막 450ms에 이륙한다. */
export function liftOf(state: ExperimentalClockState, actor: Actor) {
  if (actor.form === 'wyvern') return wyvernPose(state, actor).lift;
  const wing = wingOf(actor);
  if (wing && actor.form) {
    const step = state.enemies.find(e => e.id === actor.id);
    const high = altitude(state, actor);
    if (!step || !high) return 0;
    if (wing.motion === 'step') {
      if (!step.from) return 0;
      const ground = getCurrentFloorState(state.game).map.ground;
      return groundHeight(ground, actor.pos) !== groundHeight(ground, step.from)
        ? high * Math.sin(Math.PI * Math.max(0, Math.min(1, 1 + (state.timeMs - step.at) / 260))) : 0;
    }
    const low = wing.motion === 'hover' ? Math.min(.22, high) : 0;
    if (step.windup?.second) return 0;
    // 회복 끝 350ms에는 날개를 펴며 다시 오른다. 다음 공격 직전에 높이가 튀지 않는다.
    if (step.recoveryYaw !== undefined) return low + (high - low) * Math.max(0, 1 - (step.at - state.timeMs) / 350);
    if (step.windup) return low + (high - low) * Math.max(0, Math.min(1, (step.at - state.timeMs) / 500));
    // 아무도 만나지 않아도 한 번에 떠 있는 시간을 제한한다.
    const phase = state.timeMs % (wing.airborneMs + wing.groundedMs);
    return low + (high - low) * Math.max(0, Math.min(1, (wing.airborneMs - phase) / 400, phase / 400));
  }
  if (actor.flight === 'hover') return .4;
  if (actor.flight !== 'dive') return 0;
  if (!actor.stature) return actor.cooldowns.telegraph ? 0 : 1.5;
  const timer = state.enemyTimers.find(/** 개별 비행 적의 이륙 시각을 결정할 타이머를 찾는다. */ t => t.id === actor.id);
  const remaining = actor.cooldowns.telegraph ?? 0;
  const next = timer?.cooldownTicks.find(/** 예고 기술의 다음 대기 틱을 기준으로 상승을 보간한다. */ t => t.id === 'telegraph')?.at;
  const rise = remaining === 0 ? 1 : remaining === 1 && next ? Math.max(0, 1 - (next - state.timeMs) / 450) : 0;
  return altitude(state, actor) * rise * (1 - descent(state, actor));
}

/** 중심선과 몸통 가장자리의 발·머리 궤적을 검사한다. 날개 장식은 충돌 폭에서 뺀다. */
export function flyThrough(state: ExperimentalClockState, actor: Actor, from: Coord, to: Coord, start: number, end: number) {
  const wing = wingOf(actor);
  if (!wing && (!actor.stature || !actor.flight)) return true;
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  if (!ground && !wing) return false;
  const extent = reachRadius(actor.stature, actor.form);
  const foot = groundHeight(ground, from) + start;
  const target = groundHeight(ground, to) + end;
  const height = actor.form ? forms[actor.form].height : 1.3 * (actor.stature ? size[actor.stature] : 1);
  for (const x of [-extent, 0, extent]) {
    for (const y of [-extent, 0, extent]) {
      const a = { x: from.x + x, y: from.y + y }, b = { x: to.x + x, y: to.y + y };
      const tile = cell(a);
      if (tiles[tile.y]?.[tile.x] === 'wall' || !clearPath(tiles, a, b) ||
        ground && (surfaceHit(ground, a, b, foot + .01, target + .01) ||
        surfaceHit(ground, a, b, foot + height, target + height))) return false;
    }
  }
  return true;
}

/** 강하 목표는 고정한다. 착지 때만 점유를 확인해 인접한 빈 공간으로 비켜 선다. */
export function landingSite(state: ExperimentalClockState, actor: Actor, target: Coord, occupied: boolean) {
  const floor = getCurrentFloorState(state.game);
  const player = state.position ?? state.game.player.pos;
  const lift = altitude(state, actor);
  const choices = [target, ...DIRECTIONS.map(/** 목표 주변의 착지 후보를 방향 순서대로 만든다. */ dir => offsetCoord(target, dir))];
  if (occupied) choices.push(actor.pos, ...DIRECTIONS.map(
    /** 원래 위치 주위도 대체 착지점으로 고려한다. */
    dir => offsetCoord(actor.pos, dir)));
  return choices.find(/** 선호 순서대로 플레이어 간격과 점유 조건을 만족하는 착지 칸을 찾는다. */ p =>
    (!occupied || !sameCoord(p, state.game.player.pos) && Math.hypot(p.x - player.x, p.y - player.y) >= separation(actor.stature, actor.form) &&
      !floor.enemies.some(
        /** 착지할 자신 이외의 살아 있는 적이 있는 칸을 피한다. */
        e => e.id !== actor.id && e.hp > 0 && sameCoord(p, e.pos))) &&
    flyThrough(state, actor, actor.pos, p, lift, 0));
}

/** 고공 선회와 마지막 500ms의 강하를 관찰·피격·렌더링에서 같은 논리 시각에 평가한다. */
export function circle(state: ExperimentalClockState, actor: Actor, center: Coord, lift: number) {
  const wing = wingOf(actor);
  if (wing) {
    const step = state.enemies.find(e => e.id === actor.id);
    const mark = step?.windup?.mark;
    if (step && mark) {
      const t = Math.max(0, Math.min(1, 1 - (step.at - state.timeMs) / 500));
      const end = landingSite(state, actor, cell(mark), false);
      return end ? { x: center.x + (end.x - center.x) * t, y: center.y + (end.y - center.y) * t } : center;
    }
    if (wing.motion !== 'orbit' || !lift || step?.windup) return center;
  } else if (!actor.stature || !lift) return center;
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
