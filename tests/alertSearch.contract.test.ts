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

function patrol() {
  const { game } = pass(10);
  const floor = getCurrentFloorState(game);
  const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) => y === 5 && x === 9 ? 'wall' as const : tile));
  const enemies = [...floor.enemies, makeEnemy('near', 12, 5), makeEnemy('behind', 8, 5), makeEnemy('far', 16, 5)];
  return createExperimentalClock({ ...game, player: { ...game.player, hp: 10 },
    floors: [{ ...floor, map: { ...floor.map, tiles }, enemies }, ...game.floors.slice(1)] });
}

function advance(state: ExperimentalClockState, to: number) {
  const result = advanceExperimentalClock(state, to, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function shoot(state: ExperimentalClockState) {
  const result = replayClock(state, [
    { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'shoot', yaw: 0 } },
    { command: 'advance', at: 300 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('피격 당사자와 가까운 목격자만 발사 지점으로 접근하고 새 위치는 모른다', () => {
  const start = patrol();
  const positions = (state: ExperimentalClockState) => new Map(getCurrentFloorState(state.game).enemies.map(e => [e.id, e.pos]));
  expect(positions(advance(start, 1600))).toEqual(positions(start));
  const hit = shoot(start);
  const moved = replayClock(hit, [
    { command: 'steer', at: 800, yaw: Math.PI / 2 }, { command: 'steer', at: 1400, yaw: null },
  ], pack);
  if (!moved.ok) throw new Error(moved.reason);
  const after = advance(moved.state, 1600);
  for (const id of ['behind', 'far']) expect(positions(after).get(id)).toEqual(positions(start).get(id));
  for (const id of ['guard', 'near']) {
    expect(positions(after).get(id)?.y).toBeGreaterThan(5);
    expect(after.enemies.find(e => e.id === id)?.sighting?.pos).toEqual(start.game.player.pos);
  }
  expect(after.game.player.pos).not.toEqual(start.game.player.pos);
  expect(advance(after, 6500).enemies.every(e => !e.sighting)).toBe(true);
});

it('먼 적만 보일 때는 쉬고 명중 직후 정지·복원과 수색 기한을 지킨다', () => {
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

it.each([5, 16])('북쪽 y=%i의 윤곽에 접근할 때 가까운 시야에 들어가기 전 멈춘다', y => {
  const { game } = pass(10);
  const floor = getCurrentFloorState(game);
  const state = createExperimentalClock({ ...game, floors: game.floors.map(f =>
    f === floor ? { ...f, enemies: [makeEnemy('guard', 10, y)] } : f) });
  const { outlines } = observeExperimentalClock(state, pack).observation;
  if (!outlines) throw new Error('경비병 윤곽 누락');
  const result = decideAuto(projectObservation(state.game, pack), { mode: 'explore', steps: 0 },
    { outlines, detailRadius: game.player.fovRadius + .5 });
  expect(result).toMatchObject(y === 16 ? { stop: '먼 적 접근' } : { intent: { kind: 'move' } });
});
