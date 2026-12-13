import { replayClock } from '../../src/application/clockReplay.ts';
import type { ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { getCurrentFloorState } from '../../src/engine/step.ts';

/** 생성 진단 전용. 관문까지의 보행을 생략하고 실제 이동 명령과 지역 시계를 실행한다. */
export function visit(state: ExperimentalClockState, target: string, pack = getNodeContentPack()) {
  const floor = getCurrentFloorState(state.game);
  const portal = floor.portals?.find(p => p.targetNodeId === target);
  if (!portal) throw new Error('관문 없음 ' + target);
  const explored = floor.explored.map((row, y) => y !== portal.pos.y ? row : row.map((seen, x) => seen || x === portal.pos.x));
  const game = { ...state.game, player: { ...state.game.player, pos: portal.pos },
    floors: state.game.floors.map(f => f === floor ? { ...f, explored } : f) };
  const at = Math.max(state.timeMs, state.playerReadyAt);
  const result = replayClock({ ...state, game, position: undefined }, [
    { at, command: 'submit', intent: { kind: 'portal', action: {
      type: 'travel_portal', portalId: portal.id, confirmOneWay: true,
    } } },
    { at: at + 100, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  if (getCurrentFloorState(result.state.game).nodeId !== target) throw new Error('전환 미완료');
  return result.state;
}
