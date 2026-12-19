import { currentClockRules } from '../src/application/clockRules.ts';
import { decideAuto } from '../src/application/clockAuto.ts';
import { projectObservation } from '../src/application/session.ts';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import {
  advanceExperimentalClock, createExperimentalClock, manageClock, observeExperimentalClock,
  setExperimentalPaused, submitClockIntent, type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { pass } from './fixtures/pass.ts';
import { makeEnemy } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const rest = { kind: 'field', action: { type: 'rest_turn' } } as const;

/** 고개의 표적 근처와 벽 뒤, 먼 곳에 목격 후보를 나눠 배치한다. */
function patrol(rules: 82 | typeof currentClockRules = currentClockRules) {
  const { game } = pass(10);
  const floor = getCurrentFloorState(game);
  const tiles = floor.map.tiles.map(
    /** 목격을 차단할 타일 행을 복제한다. */
    (row, y) => row.map(
      /** 좌표 (9, 5)에만 벽을 세운다. */
      (tile, x) => y === 5 && x === 9 ? 'wall' as const : tile));
  // 시야각이 생긴 뒤에는 피격자가 목격자의 남서쪽에 보이도록 배치한다.
  const near = rules === 82 ? makeEnemy('near', 12, 5) : makeEnemy('near', 11, 4);
  const enemies = [...floor.enemies, near, makeEnemy('behind', 8, 5), makeEnemy('far', 16, 5)];
  return createExperimentalClock({ ...game, player: { ...game.player, hp: 10 },
    floors: [{ ...floor, map: { ...floor.map, tiles }, enemies }, ...game.floors.slice(1)] }, rules);
}

/**
 * 수색 상태를 비교할 밀리초 시각까지 진행한다.
 * @throws 진행 거부 시 사유를 알린다.
 */
function advance(state: ExperimentalClockState, to: number) {
  const result = advanceExperimentalClock(state, to, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/**
 * 시작하자마자 북쪽으로 사격하고 300ms까지 실행한다.
 * @throws 사격이나 진행에 실패하면 중단한다.
 */
function shoot(state: ExperimentalClockState) {
  const result = replayClock(state, [
    { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'shoot', yaw: 0 } },
    { command: 'advance', at: 300 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([82, currentClockRules] as const)('규칙 %i 피격 당사자와 가까운 목격자만 발사 지점으로 접근하고 새 위치는 모른다',
  /** 피격자와 목격자만 사격 원점을 기억하고 이탈한 플레이어를 따라가지 않아야 한다. */
  rules => {
    const start = patrol(rules);
    /** 병사별 이동을 비교할 수 있게 현재 위치를 ID로 묶는다. */
    const positions = (state: ExperimentalClockState) => new Map(getCurrentFloorState(state.game).enemies.map(
      /** 한 적의 ID와 좌표를 연결한다. */
      e => [e.id, e.pos]));
    expect(positions(advance(start, 1600))).toEqual(positions(start));
    const hit = shoot(start);
    const moved = replayClock(hit, [
      { command: 'steer', at: 800, yaw: Math.PI / 2 }, { command: 'steer', at: 1400, yaw: null },
    ], pack);
    if (!moved.ok) throw new Error(moved.reason);
    const after = advance(moved.state, 1600);
    for (const id of ['behind', 'far']) expect(positions(after).get(id)).toEqual(positions(start).get(id));
    for (const id of ['guard', 'near']) {
      expect(positions(after).get(id)?.y).toBeGreaterThan(positions(start).get(id)?.y ?? Infinity);
      expect(after.enemies.find(
        /** 피격자 또는 가까운 목격자에게 남은 목격 지점을 읽는다. */
        e => e.id === id)?.sighting?.pos).toEqual(start.game.player.pos);
    }
    expect(after.game.player.pos).not.toEqual(start.game.player.pos);
    expect(advance(after, 6500).enemies.every(/** 기한 뒤 모든 적의 목격이 해제됐는지 검사한다. */ e => !e.sighting)).toBe(true);
  });

it('먼 적만 보일 때는 쉬고 명중 직후 정지·복원과 수색 기한을 지킨다',
  /** 원경 적만 있을 때의 휴식과 명중 후 복원한 수색 상태의 기한을 확인한다. */
  () => {
    const start = patrol();
    expect(submitClockIntent(start, rest, pack).ok).toBe(true);
    const hit = shoot(start);
    const saved = decodeAdventure(encodeAdventure(hit), pack);
    if (!saved) throw new Error('수색 복원 실패');
    expect(manageClock(saved.state, { type: 'learn_skill', skillId: 'whirlwind' }, pack))
      .toMatchObject({ ok: false, reason: 'cannot_rest_in_danger' });
    const resumed = setExperimentalPaused(saved.state, false);
    const before = advance(resumed, 5099);
    expect(submitClockIntent(before, rest, pack)).toMatchObject({ ok: false, reason: 'cannot_rest_in_danger' });
    expect(observeExperimentalClock(before, pack).observation.searchUntil).toBe(5100);
    const end = advance(before, 5100);
    expect(end).toEqual(advance(hit, 5100));
    expect(submitClockIntent(end, rest, pack).ok).toBe(true);
  });

it.each([5, 16])('북쪽 y=%i의 윤곽에 접근할 때 가까운 시야에 들어가기 전 멈춘다',
  /** 원경 윤곽까지 거리가 좁아진 시점에 자동 탐색이 중단돼야 한다. */
  y => {
    const { game } = pass(10);
    const floor = getCurrentFloorState(game);
    const state = createExperimentalClock({ ...game, floors: game.floors.map(/** 현재 층의 북쪽 지정 행에만 경비를 둔다. */ f =>
      f === floor ? { ...f, enemies: [makeEnemy('guard', 10, y)] } : f) });
    const { outlines } = observeExperimentalClock(state, pack).observation;
    if (!outlines) throw new Error('경비병 윤곽 누락');
    const result = decideAuto(projectObservation(state.game, pack), { mode: 'explore', steps: 0 },
      { outlines, detailRadius: game.player.fovRadius + .5 });
    expect(result).toMatchObject(y === 16 ? { stop: '먼 적 접근' } : { intent: { kind: 'move' } });
  });
