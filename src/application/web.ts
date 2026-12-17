import type { Coord } from '../engine/types.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { inBlast } from './direct.ts';
import { getCurrentFloorState } from '../engine/step.ts';

export interface Web { readonly pos: Coord; readonly until: number }
export const silk = { radius: 1, duration: 3200, speed: .6 } as const;

/** 겹쳐도 한 번만 감속하며 끝 시각은 제외한다. 벽 뒤는 지면 효과에서 제외한다. */
export function webbed(state: ExperimentalClockState, pos: Coord) {
  if (!state.webs || state.air) return false;
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  return state.webs.some(w => w.until > state.timeMs && inBlast(tiles, w.pos, silk.radius, pos, ground));
}

/** 이동 입력 사이에 만료된 바닥도 관찰·저장 전에 치운다. */
export function advanceTo(state: ExperimentalClockState, timeMs: number): ExperimentalClockState {
  if (!state.webs?.some(w => w.until <= timeMs)) return { ...state, timeMs };
  const webs = state.webs.filter(w => w.until > timeMs);
  return { ...state, timeMs, webs: webs.length ? webs : undefined };
}
