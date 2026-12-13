import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import {
  advanceExperimentalClock, observeExperimentalClock,
  setExperimentalPaused, steer, submitExperimentalMove, type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { groundHeight } from '../src/application/ground.ts';
import { findKnownPath, projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { decideAuto } from '../src/application/clockAuto.ts';
import { terrace } from './fixtures/terrace.ts';

const content = getNodeContentPack();

function advance(state: ExperimentalClockState, to: number) {
  const result = advanceExperimentalClock(state, to, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('경사 중간에 정지·저장하고 같은 시각에 다시 걸으면 단상 도착까지 시계와 사건이 일치한다', () => {
  const east = Math.PI / 2;
  const start = steer(terrace(3), east);
  const halfway = advance(start, 300);
  const view = observeExperimentalClock(halfway, content).observation;
  expect(groundHeight(view.ground, view.position)).toBeCloseTo(0.5);
  const restored = decodeAdventure(encodeAdventure(halfway, east, 0), content);
  if (!restored) throw new Error('경사 복원 실패');
  const end = advance(steer(setExperimentalPaused(restored.state, false), east), 600);
  expect(end).toEqual(advance(start, 600));
  expect(end.game.currentFloor).toBe(1);
  expect(end.game.player.pos).toEqual({ x: 6, y: 3 });
  expect(advance(steer(end, -east), 1200).game.player.pos).toEqual(start.game.player.pos);
});

it('낮은 계단은 양방향 통과하고 절벽과 낮은 천장은 연속 이동과 한 걸음 모두 차단한다', () => {
  const east = Math.PI / 2;
  const top = advance(steer(terrace(6), east), 600);
  expect(top.game.player.pos.x).toBe(6);
  expect(advance(steer(top, -east), 1800).game.player.pos.x).toBe(2);
  const start = terrace(4);
  const foot = advance(steer(start, east), 300);
  for (const [state, dir, yaw] of [[start, 'w', -east], [foot, 'e', east]] as const) {
    expect(submitExperimentalMove(state, dir, content)).toEqual({ ok: false, reason: 'blocked_by_wall' });
    expect(advance(steer(state, yaw), 900).game.player.pos).toEqual(state.game.player.pos);
  }
  const path = findKnownPath(projectObservation(start.game, content), { x: 7, y: 4 });
  expect(path).toContainEqual({ x: 5, y: 3 });
  const chased = advance(terrace(4, true), 2600);
  expect(chased.game.floors[0]?.enemies[0]?.pos.x).toBeLessThan(6);
});

it('자동 탐색은 공개된 우회로로 단상의 물건에 도달한다', () => {
  let state = terrace(4);
  const goal = { x: 7, y: 4 };
  const item = state.game.player.inventory[0];
  if (!item) throw new Error('시작 물약 필요');
  for (let i = 0; i < 6 && state.game.player.pos.x !== goal.x; i++) {
    const view = projectObservation(state.game, content);
    const step = decideAuto({ ...view, visibleGroundItems: [{ pos: goal, item }] }, { mode: 'explore', steps: i });
    if (!('intent' in step) || step.intent.kind !== 'move') throw new Error('우회 실패');
    const move = submitExperimentalMove(state, step.intent.dir, content);
    if (!move.ok) throw new Error(move.reason);
    state = advance(move.state, move.state.playerReadyAt);
  }
  expect(state.game.player.pos).toEqual(goal);
});

it('미탐험 고도를 가리고 격자 크기가 잘못된 저장은 거부한다', () => {
  const state = terrace(3);
  const floors = state.game.floors.map(floor => ({
    ...floor, explored: floor.explored.map(row => row.map((known, x) => x !== 9 && known)),
  }));
  const view = projectObservation({ ...state.game, floors }, content);
  expect(view.ground?.[3]?.[9]).toBeNull();
  const broken = floors.map(f => ({ ...f, map: { ...f.map, ground: [] } }));
  expect(decodeAdventure(encodeAdventure({ ...state, game: { ...state.game, floors: broken } }, 0, 0), content)).toBeUndefined();
});
