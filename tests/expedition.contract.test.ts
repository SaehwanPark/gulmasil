import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, setExperimentalPaused, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

/** 단계와 인장 검사용으로 군주만 입구 근처 빈 칸에 두고 마지막 일격을 실행한다. */
function conquer(state: ExperimentalClockState) {
  const floor = getCurrentFloorState(state.game);
  const boss = floor.enemies.find(/** 결투에 남길 군주를 현재 층에서 찾는다. */ e => e.isBoss);
  if (!boss) throw new Error('군주 없음');
  const pos = floor.map.startPos;
  const target = [{ ...pos, y: pos.y - 1 }, { ...pos, y: pos.y + 1 }, { ...pos, x: pos.x + 1 }]
    .find(/** 시작 지점에서 근접 공격 가능한 빈 칸을 선택한다. */ p => floor.map.tiles[p.y]?.[p.x] === 'floor');
  if (!target) throw new Error('결투 지점 없음');
  const visible = computeFov(floor.map, pos, state.game.player.fovRadius);
  const game = { ...state.game, visible, player: { ...state.game.player, pos },
    floors: state.game.floors.map(
      /** 현재 층에만 체력 1인 군주와 입구 시야를 설정한다. */
      f => f === floor ? { ...f, explored: visible, enemies: [{ ...boss, hp: 1, pos: target }] } : f) };
  const at = state.playerReadyAt;
  const result = replayClock({ ...state, game, enemies: state.enemies.filter(
    /** 군주의 예정 행동만 남긴다. */
    e => e.id === boss.id),
    enemyTimers: state.enemyTimers.filter(/** 제외한 적의 타이머가 진행되지 않도록 거른다. */ e => e.id === boss.id) }, [
    { command: 'submit', at, intent: { kind: 'aim', attack: 'melee', yaw: Math.atan2(target.x - pos.x, pos.y - target.y) } },
    { command: 'claim', at: at + 200, index: 0 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/**
 * 폭풍 성소에서 물러난 뒤 뼈와 폭풍을 정복하고 재방문한 상태를 돌려준다.
 * @param restore - 퇴각 직후 저장을 복원해 재개할지 여부.
 */
function campaign(restore: boolean) {
  const initial = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels'), pack);
  const shrine = visit(visit(initial, 'sc_storm_1'), 'sc_storm_2');
  const retreat = visit(shrine, 'sc_hub');
  const frozen = retreat.frozen.find(/** 떠난 성소에 동결된 적 일정을 찾는다. */ f => f.depth === shrine.game.currentFloor);
  if (!frozen) throw new Error('성소 시간 누락');
  const saved = decodeAdventure(encodeAdventure(retreat, 0, 0), pack);
  if (!saved) throw new Error('퇴각 후 복원 실패');
  const start = restore ? setExperimentalPaused(saved.state, false) : retreat;
  const bone = conquer(visit(visit(start, 'sc_bone_1'), 'sc_bone_2'));
  const again = visit(visit(visit(bone, 'sc_hub'), 'sc_storm_1'), 'sc_storm_2');
  expect(getCurrentFloorState(again.game).citadelStage).toBe(1);
  expect(again.enemies.map(
    /** 재진입 후 적 행동까지 남은 밀리초를 읽는다. */
    e => e.at - again.timeMs)).toEqual(frozen.enemies.map(
    /** 떠났을 때의 잔여 시간과 대조한다. */
    e => e.at - frozen.leftAt));
  const hub = visit(conquer(again), 'sc_hub');
  expect(hub.game.collectedSeals).toEqual(['seal_bone', 'seal_storm']);
  expect(observeExperimentalClock(hub, pack).observation.visiblePortals.filter(
    /** 두 성채의 정복 표시만 센다. */
    p => p.conquered)).toHaveLength(2);
  const back = visit(visit(hub, 'sc_storm_1'), 'sc_storm_2');
  expect(getCurrentFloorState(back.game).enemies.some(/** 재방문 시 군주가 되살아났는지 확인한다. */ e => e.isBoss)).toBe(false);
  return back;
}

it('미정복 퇴각 → 뼈의 성채 → 폭풍 재입장과 정복 → 재방문이 중간 저장과 무관하다',
  /** 퇴각 직후 불러오기 여부가 마지막 성소 상태에 영향을 주지 않아야 한다. */
  () => {
    expect(campaign(true)).toEqual(campaign(false));
  });

it('일곱 깃발이 걸려도 제단을 선택할 때까지 마왕은 강화되지 않는다',
  /** 모든 성채를 정복해도 제단을 조작해야 강화 상태로 바뀐다. */
  () => {
    let state = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels'), pack);
    for (const name of ['bone', 'steel', 'storm', 'viper', 'flame', 'wraith', 'gold']) {
      state = visit(conquer(visit(visit(state, 'sc_' + name + '_1'), 'sc_' + name + '_2')), 'sc_hub');
    }
    const view = observeExperimentalClock(state, pack).observation;
    expect(view.visiblePortals.filter(/** 거점에서 정복한 일곱 관문을 센다. */ p => p.conquered)).toHaveLength(7);
    const throne = visit(visit(state, 'sc_demon_gate'), 'sc_demon_throne');
    expect(throne.game.enhancedFinalChallenge).toBeFalsy();
    const shrine = getCurrentFloorState(throne.game).encounters.find(
      /** 왕좌에서 강화 선택을 제출할 제단을 찾는다. */
      e => e.defId === 'sc_enhanced_demon_shrine');
    if (!shrine) throw new Error('제단 없음');
    const game = { ...throne.game, player: { ...throne.game.player, pos: shrine.pos } };
    const at = throne.playerReadyAt;
    const result = replayClock({ ...throne, game }, [
      { command: 'submit', at, intent: { kind: 'field', action: { type: 'interact', choiceId: 'awaken_enhanced_demon' } } },
      { command: 'advance', at: at + 300 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.game.enhancedFinalChallenge).toBe(true);
  });
