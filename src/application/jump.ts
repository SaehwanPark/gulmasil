import type { Grip } from './mantle.ts';
import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { groundHeight } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { isActorStunned } from '../engine/tactics.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { motionMs } from './motion.ts';

/** 발 높이는 절대 고도(칸), 속도는 칸/초, 모든 기한은 논리 ms. launch는 이륙 방향이며 제자리면 null이다. */
export interface Air {
  readonly foot: number;
  readonly speed: number;
  readonly at: number;
  readonly launch?: number | null | undefined;
  readonly grip?: Grip | undefined;
  readonly graceUntil?: number | undefined;
  readonly bufferUntil?: number | undefined;
}

/** 전용 코스 선택과 이동 권한은 별개다. 이전 원정은 당시 코스가 허용한 입력만 쓴다. */
export function verticalMovement(scenario: ScenarioDefinition | undefined, rules: number) {
  return scenario?.adventureCourse !== undefined || rules >= 57 && scenario?.adventure === true;
}

/** 키를 새로 누른 순간만 소비한다. 걸어 나간 뒤 100ms와 착지 전 100ms에 한 번의 여유를 준다. */
export function jumpInput(state: ExperimentalClockState, down: boolean, pack: ContentPack): ExperimentalClockState {
  if (!verticalMovement(pack.scenarios.get(state.game.scenarioId), state.rules) || state.paused ||
    state.game.status !== 'playing' || state.game.pendingBossReward) return state;
  if (!down) return { ...state, jumpHeld: undefined };
  if (state.jumpHeld || isActorStunned(state.game.player, pack) ||
    state.rules >= 57 && state.pendingAction?.kind === 'field' ||
    state.pendingAction?.kind === 'move' || state.pendingAction?.kind === 'travel') return state;
  const { air, timeMs } = state;
  if (air?.grip) return { ...state, jumpHeld: true, air: { ...air, grip: { ...air.grip, resumeUntil: undefined } } };
  if (air && (air.graceUntil === undefined || timeMs > air.graceUntil)) {
    return { ...state, jumpHeld: true, air: { ...air, bufferUntil: timeMs + 100 } };
  }
  const position = state.position ?? state.game.player.pos;
  const foot = air?.foot ?? groundHeight(getCurrentFloorState(state.game).map.ground, position);
  return { ...state, position, jumpHeld: true, air: {
    foot, speed: 4.2, at: timeMs + motionMs, launch: state.steering?.yaw ?? null,
  } };
}

/** 초기 운동량 70%와 현재 조향 30%를 합친다. 합성 속도는 지상 속도를 넘지 않는다. */
export function drift(launch: number | null, yaw?: number) {
  const x = (launch === null ? 0 : .7 * Math.sin(launch)) + (yaw === undefined ? 0 : .3 * Math.sin(yaw));
  const y = (launch === null ? 0 : .7 * Math.cos(launch)) + (yaw === undefined ? 0 : .3 * Math.cos(yaw));
  return { yaw: Math.atan2(x, y), scale: Math.hypot(x, y) };
}
