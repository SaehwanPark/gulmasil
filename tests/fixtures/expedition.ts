import { replayClock } from '../../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../../src/engine/step.ts';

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

/** survey-3의 숲을 동쪽으로 가로질러 사수가 사격을 준비하는 동안 접근해 두 번 친다. */
export function clearForest(state: ExperimentalClockState) {
  const pack = getNodeContentPack();
  const start = state.playerReadyAt;
  const walk = replayClock(state, Array.from({ length: 9 }, (_, i) => ({
    at: start + i * 300, command: 'submit' as const,
    intent: { kind: 'move' as const, dir: i < 7 ? 'n' as const : 'e' as const },
  })), pack);
  if (!walk.ok) throw new Error(walk.reason);
  const at = start + 2700;
  const ready = replayClock(walk.state, [{ command: 'advance', at }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  const targetId = observeExperimentalClock(ready.state, pack).observation.meleeTargets[0];
  if (!targetId) throw new Error('숲의 초소 접근 실패');
  const intent = { kind: 'melee', targetId } as const;
  const battle = replayClock(ready.state, [
    { command: 'submit', at, intent }, { command: 'submit', at: at + 700, intent },
    { command: 'advance', at: at + 1400 },
  ], pack);
  if (!battle.ok) throw new Error(battle.reason);
  return battle.state;
}

/** 관문 사이의 이동만 생략한다. 납골당 입구에서 15칸 걸어 망령 몸체만 기둥에 가린 위치를 재현한다. */
export function behindPillar(rules?: ExperimentalClockState['rules']) {
  const pack = getNodeContentPack();
  const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack, rules);
  const crypt = ['forest', 'abbey', 'crypt'].reduce((s, id) => visit(s, id, pack), start);
  const at = crypt.playerReadyAt;
  const walk = replayClock(crypt, Array.from({ length: 15 }, (_, i) => ({
    command: 'submit' as const, at: at + i * 300,
    intent: { kind: 'move' as const, dir: i < 6 ? 'w' as const : i < 13 ? 'n' as const : 'e' as const },
  })), pack);
  if (!walk.ok) throw new Error(walk.reason);
  const end = at + 4500;
  const hidden = replayClock(walk.state, [{ command: 'look', at: end, yaw: Math.atan2(4, 3), pitch: 0 }], pack);
  if (!hidden.ok) throw new Error(hidden.reason);
  return hidden.state;
}
