import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
/** 정착지의 서비스와 귀환지를 플레이어 관찰로 읽는다. */
const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;

/**
 * 행동 가능한 시각에 귀환 포탈을 요청하고 350ms 뒤의 상태를 돌려준다.
 * @throws 이동 거부 시 시계의 실패 사유를 전달한다.
 */
function revisit(s: ExperimentalClockState, destination: string) {
  const at = Math.max(s.timeMs, s.playerReadyAt);
  const result = replayClock(s, [
    { at, command: 'submit', intent: { kind: 'portal', action: { type: 'travel_portal', portalId: 'return:' + destination } } },
    { at: at + 350, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** survey-3의 숲을 동쪽으로 가로질러 사수가 사격을 준비하는 동안 접근해 두 번 친다. */
function clearForest(state: ExperimentalClockState) {
  const start = state.playerReadyAt;
  const walk = replayClock(state, Array.from({ length: 9 }, (_, i) => ({
    at: start + i * 300, command: 'submit' as const,
    intent: { kind: 'move' as const, dir: i < 7 ? 'n' as const : 'e' as const },
  })), pack);
  if (!walk.ok) throw new Error(walk.reason);
  const at = start + 2700;
  const ready = replayClock(walk.state, [{ command: 'advance', at }], pack);
  if (!ready.ok) throw new Error(ready.reason);
  const targetId = view(ready.state).meleeTargets[0];
  if (!targetId) throw new Error('숲의 초소 접근 실패');
  const intent = { kind: 'melee', targetId } as const;
  const battle = replayClock(ready.state, [
    { command: 'submit', at, intent }, { command: 'submit', at: at + 700, intent },
    { command: 'advance', at: at + 1400 },
  ], pack);
  if (!battle.ok) throw new Error(battle.reason);
  return battle.state;
}

it.each([
  ['road', 'village', 'trace', 0],
  ['forest', 'abbey', 'brew', 1],
] as const)('%s 경유 후 %s 서비스와 안전 이동을 저장한다',
  /** 서비스를 쓴 뒤 국경으로 돌아가 복원하고 같은 정착지를 다시 방문한다. */
  (road, town, choiceId, count) => {
    expect(/** 방문 전 정착지로 바로 이동을 시도한다. */ () => revisit(start, town)).toThrow('no_stairs');
    const path = visit(start, road, pack);
    expect(/** 경유지에서 거점행 안전 이동을 시도한다. */ () => revisit(path, 'border')).toThrow('no_stairs');
    if (road === 'forest') {
      const bypass = visit(path, town, pack);
      expect(view(bypass).campaign?.returns).toEqual([]);
      expect(() => revisit(bypass, 'border')).toThrow('no_stairs');
    }
    const arrived = visit(road === 'forest' ? clearForest(path) : path, town, pack);
    const at = arrived.playerReadyAt;
    const result = replayClock(arrived, [
      { at, command: 'submit', intent: { kind: 'move', dir: 'w' } },
      { at: at + 350, command: 'submit', intent: { kind: 'field', action: { type: 'interact', choiceId } } },
      { at: at + 1000, command: 'advance' },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.game.player.inventory.length).toBe(start.game.player.inventory.length + count);
    if (!count) expect(view(result.state).journal?.[0]?.destination).toBe('cache');
    const home = revisit(result.state, 'border');
    expect(view(home).campaign?.returns.map(/** 귀환 목록에서 방문한 정착지 ID만 읽는다. */ r => r.destination)).toEqual([town]);
    const restored = decodeAdventure(encodeAdventure(home, 0, 0), pack);
    if (!restored) throw new Error('정착지 복원 실패');
    const again = revisit({ ...restored.state, paused: false }, town);
    expect(getCurrentFloorState(again.game).encounters[0]?.resolved).toBe(true);
    expect(again.game.player.inventory).toEqual(result.state.game.player.inventory);
    expect(again.frozen.find(
      /** 다시 방문한 뒤 경유지의 동결 상태를 찾는다. */
      f => f.depth === 2)).toEqual(arrived.frozen.find(
      /** 처음 정착지에 왔을 때의 경유지와 비교한다. */
      f => f.depth === 2));
  });

it.each([
  ['road', 'village', 'repair', true],
  ['road', 'village', 'detour', false],
  ['forest', 'abbey', 'recover', true],
  ['forest', 'abbey', 'pass', false],
  ['hills', 'cache', 'inspect', true],
  ['hills', 'cache', 'leave', false],
] as const)('지역 사건 %s → %s 선택 %s의 결과가 남는다',
  /** 선택을 복원해 마을의 높이·수도원 단서·은닉처의 전리품 변화를 확인한다. */
  (road, node, choiceId, accepted) => {
    const s = visit(visit(start, road, pack), node, pack);
    const at = s.playerReadyAt;
    const result = replayClock(s, [
      { at, command: 'submit', intent: { kind: 'move', dir: node === 'cache' ? 'w' : 'e' } },
      { at: at + 350, command: 'submit', intent: { kind: 'field', action: { type: 'interact', choiceId } } },
      { at: at + 1000, command: 'advance' },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    const saved = decodeAdventure(encodeAdventure(result.state, 0, 0), pack);
    if (!saved) throw new Error('사건 복원 실패');
    expect(view(saved.state).encounterHere).toBeNull();
    const floor = getCurrentFloorState(saved.state.game);
    expect(floor.encounters.some(
      /** 같은 선택으로 완료된 사건이 남았는지 본다. */
      e => e.resolved && e.choiceId === choiceId)).toBe(true);
    if (node === 'village') {
      expect(floor.map.ground?.[3]?.[10]?.level).toBe(accepted ? 1.25 : 1.75);
    } else if (node === 'abbey') {
      expect(view(saved.state).journal?.some(
        /** 수도원 수기를 언급하는 일지 항목이 있는지 검사한다. */
        f => f.sources.some(
          /** 단서의 출처 중 젖은 수기를 식별한다. */
          src => src.source === '수도원의 젖은 수기'))).toBe(accepted);
    } else {
      expect(floor.enemies.map(/** 은닉처에 정예 적만 있는지 등급으로 비교한다. */ e => e.tier)).toEqual(['elite']);
      expect(saved.state.game.player.inventory.length - s.game.player.inventory.length).toBe(Number(accepted));
    }
  });
