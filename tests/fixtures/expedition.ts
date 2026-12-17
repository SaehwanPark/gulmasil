import { replayClock } from '../../src/application/clockReplay.ts';
import type { ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { getCurrentFloorState } from '../../src/engine/step.ts';

/** 생성 진단 전용. 관문까지의 보행을 생략하고 실제 이동 명령과 지역 시계를 실행한다. */
export function visit(state: ExperimentalClockState, target: string, pack = getNodeContentPack()) {
  const floor = getCurrentFloorState(state.game);
  const portal = floor.portals?.find(/** 요청한 지역으로 연결된 포탈을 찾는다. */ p => p.targetNodeId === target);
  if (!portal) throw new Error('관문 없음 ' + target);
  const explored = floor.explored.map(
    /** 포탈 행 외의 탐색 기억은 그대로 둔다. */
    (row, y) => y !== portal.pos.y ? row : row.map(
      /** 이동할 포탈 한 칸만 추가로 탐색 처리한다. */
      (seen, x) => seen || x === portal.pos.x));
  const game = { ...state.game, player: { ...state.game.player, pos: portal.pos },
    floors: state.game.floors.map(/** 출발 층에만 갱신된 탐색 기억을 적용한다. */ f => f === floor ? { ...f, explored } : f) };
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
