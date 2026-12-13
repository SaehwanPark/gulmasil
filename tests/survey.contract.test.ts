import { decideAuto } from '../src/application/clockAuto.ts';
import { projectObservation } from '../src/application/session.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { visit } from './fixtures/expedition.ts';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock, startAdventure, turnView } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION, getCurrentFloorState, createNewRun } from '../src/engine/step.ts';
import { surveyRoute } from '../tools/surveyRoute.ts';

const pack = getNodeContentPack();

it.each([
  { seed: 'survey-3', read: true, first: false, sources: 1 },
  { seed: 'survey-3', read: false, first: false, sources: 0 },
  { seed: 'survey-3', read: true, first: true, sources: 1 },
  { seed: 'survey-0', read: true, first: false, sources: 0 },
])('$seed 측량도 $read, 수로 선행 $first, 귀환 후 기록을 복원한다', ({ seed, read, first, sources }) => {
  const { inputs, state, journal } = surveyRoute(seed, read, first);
  expect(state.game.visitedNodeIds).toHaveLength(6);
  expect(state.game.collectedSeals).toEqual([]);
  const channel = journal?.find(f => f.destination === 'channel');
  expect(channel?.status).toBe('solved');
  expect(channel?.sources).toHaveLength(sources);
  if (seed === 'survey-0') expect(journal?.find(f => f.destination === 'cache')?.status).toBe('report');
  const restored = decodeAdventure(encodeAdventure(state, 0, 0), pack);
  if (!restored) throw new Error('원정 복원 실패');
  expect(observeExperimentalClock(restored.state, pack).observation.journal).toEqual(journal);
  const session = openClockSession({ schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: pack.version,
    seed, scenarioId: 'mist_march', classId: 'warrior', inputs, timeMs: state.timeMs }, pack, false);
  expect(session?.state.publicEvents).toEqual(state.publicEvents);
  expect(session?.state.game.rng).toEqual(state.game.rng);
});

it('수문을 열어도 봉인은 유지되며 요새 첫 진입 위치만 바뀐다', () => {
  const { state } = surveyRoute('survey-3', true, false);
  const mine = ['road', 'village', 'silver'].reduce((s, id) => visit(s, id, pack), state);
  expect(() => visit(mine, 'peaks', pack)).toThrow('gate_sealed');
  // 진입 방향 비교를 위해서만 은광 수호자 격파를 가정한다.
  const peaks = visit({ ...mine, game: { ...mine.game, collectedSeals: ['silver_seal'],
    defeatedBossIds: ['ga_mine_guardian'] } }, 'peaks', pack);
  const closed = { ...peaks, game: { ...peaks.game, floors: peaks.game.floors.map(f =>
    f.nodeId === 'channel' ? { ...f, encounters: f.encounters.map(e => ({ ...e, resolved: false, choiceId: undefined })) } : f) } };
  const front = visit(closed, 'fort', pack);
  const side = visit(peaks, 'fort', pack);
  const exposed = (s: typeof side) => observeExperimentalClock(s, pack).observation.visibleEnemies.some(e => e.role === 'ranged');
  expect(exposed(front)).toBe(true);
  expect(exposed(side)).toBe(false);
  expect(side.game.player.pos).not.toEqual(front.game.player.pos);
  expect(side.game.floors.at(-1)?.enemies).toEqual(front.game.floors.at(-1)?.enemies);
});

it('탐험 전 관문의 ID와 목적지를 바꿔도 관찰과 직접 입력 거부가 같다', () => {
  const state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
  const floor = getCurrentFloorState(state.game);
  const portal = floor.portals?.[0];
  if (!portal) throw new Error('관문 누락');
  const hidden = { ...state, game: { ...state.game, floors: [{ ...floor, portals: floor.portals?.slice(1) }] } };
  const view = observeExperimentalClock(state, pack);
  expect(view.observation.visiblePortals).toEqual([]);
  expect(view).toEqual(observeExperimentalClock(hidden, pack));
  const input = { command: 'submit', at: 0, intent: { kind: 'portal',
    action: { type: 'travel_portal', portalId: portal.id } } } as const;
  const result = replayClock(state, [input], pack);
  expect(result).toMatchObject({ ok: false, reason: 'no_stairs' });
  expect(replayClock(hidden, [input], pack)).toEqual(result);
});

it.each([15, 16] as const)('규칙 %i 은광 북쪽의 숨은 적과 벽은 조사 결과·자동 탐색·명령 후보에 새지 않는다', rules => {
  const checkpoint = surveyRoute('survey-3', true, false, rules).checkpoints[0];
  if (!checkpoint) throw new Error('측량도 누락');
  // 기존 북향 검사는 유지한다. 새 규칙에서는 트인 통로의 윤곽을 먼저 확인하고 돌아선다.
  if (rules === 16) expect(observeExperimentalClock(checkpoint, pack).observation.outlines).toHaveLength(1);
  const state = rules === 15 ? checkpoint : turnView(checkpoint, Math.PI, 0);
  const floor = getCurrentFloorState(state.game);
  expect(floor.enemies.length).toBeGreaterThan(0);
  expect(floor.explored[2]?.[4]).toBe(false);
  const tiles = floor.map.tiles.map((row, y) => y === 2 ? row.map((tile, x) => x === 4 ? 'wall' as const : tile) : row);
  const floors = state.game.floors.map(f => f === floor ? { ...f, enemies: [], map: { ...f.map, tiles } } : f);
  const hidden = { ...state, game: { ...state.game, floors }, enemies: [], enemyTimers: [] };
  const inspect = (s: typeof state) => {
    const at = s.timeMs;
    const result = replayClock(s, [{ command: 'submit', at, intent: { kind: 'field',
      action: { type: 'interact', choiceId: 'read' } } }, { command: 'advance', at: at + 600 }], pack);
    if (!result.ok) throw new Error(result.reason);
    const obs = projectObservation(result.state.game, pack);
    return [observeExperimentalClock(result.state, pack), decideAuto(obs, { mode: 'explore', steps: 0 }),
      result.state.publicEvents];
  };
  expect(inspect(hidden)).toEqual(inspect(state));
});
