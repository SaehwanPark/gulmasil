import { directionBetween } from '../engine/pathfinding.ts';
import { sameCoord, type Coord, type Direction } from '../engine/types.ts';
import { findKnownPath, findNearestExplorationTarget, findNearestVisiblePickupTarget, type Movement, type PlayerObservation } from './session.ts';

export interface AutoPlan {
  readonly mode: 'explore' | 'rest';
  readonly steps: number;
  readonly destination?: Coord;
  readonly pickupTarget?: Coord;
}

type Decision =
  | { readonly stop: string }
  | { readonly plan: AutoPlan; readonly intent:
      | { readonly kind: 'move'; readonly dir: Direction }
      | { readonly kind: 'pickup' }
      | { readonly kind: 'field'; readonly action: { readonly type: 'rest_turn' } } };

/** 매 행동 직전에 공개된 경로만 재검사한다. 직전 이동이 막혀도 같은 시도를 반복하지 않는다. */
export function decideAuto(obs: PlayerObservation, plan: AutoPlan, distant?: {
  readonly outlines: readonly { pos: Coord }[];
  readonly detailRadius: number;
}, movement: Movement = 'body'): Decision {
  if (obs.status !== 'playing' || obs.pendingBossReward) return { stop: '탐험 상태 변경' };
  if (obs.visibleEnemies.length || obs.visibleTelegraphs.length) return { stop: '위협 발견' };
  if (plan.destination && !sameCoord(obs.player.pos, plan.destination)) return { stop: '이동 차단' };
  if (plan.steps >= 80) return { stop: '자동 행동 한도 도달' };
  const next = { mode: plan.mode, steps: plan.steps + 1 };
  if (plan.mode === 'rest') {
    if (obs.player.hp >= obs.player.maxHp) return { stop: '체력 회복 완료' };
    return { plan: next, intent: { kind: 'field', action: { type: 'rest_turn' } } };
  }
  if (obs.relicHere || plan.steps > 0 && (obs.onStairs || obs.encounterHere || obs.shopHere || obs.forgeHere || obs.portalHere)) return { stop: 'E 조사 가능' };
  // 모퉁이에서 물건이 잠시 가려져도 직전에 확인한 좌표까지 가야 두 칸을 왕복하지 않는다.
  const pickup = plan.pickupTarget && !sameCoord(plan.pickupTarget, obs.player.pos)
    ? plan.pickupTarget : findNearestVisiblePickupTarget(obs, movement);
  if (pickup && sameCoord(pickup, obs.player.pos)) return { plan: next, intent: { kind: 'pickup' } };
  const target = pickup ?? findNearestExplorationTarget(obs, movement);
  if (!target) return { stop: '안전한 탐색 경로 없음' };
  const destination = findKnownPath(obs, target, movement)?.[0];
  const dir = destination && directionBetween(obs.player.pos, destination);
  if (!destination || !dir) return { stop: '경로 차단' };
  if (distant?.outlines.some(/** 공개된 먼 적의 윤곽에 더 가까워지면서 상세 반경에 들어가는 자동 이동을 멈춘다. */ ({ pos }) =>
    Math.hypot(pos.x - destination.x, pos.y - destination.y) <= distant.detailRadius &&
    Math.hypot(pos.x - destination.x, pos.y - destination.y) < Math.hypot(pos.x - obs.player.pos.x, pos.y - obs.player.pos.y))) {
    return { stop: '먼 적 접근' };
  }
  return { plan: { ...next, destination, ...(pickup ? { pickupTarget: pickup } : {}) }, intent: { kind: 'move', dir } };
}
