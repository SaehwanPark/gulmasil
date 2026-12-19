import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, setExperimentalPaused, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov, createNewRun, getCurrentFloorState } from '../src/engine/index.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
const initial = startAdventure(createNewRun('audit-0', pack, undefined, 'forgotten_kingdom', 'warrior'), pack, 67);

it.each(['mine', 'crypt'])('%s의 미발견 관문은 보이지 않고 뛰어내려도 다음 길의 봉인은 유지된다', branch => {
  expect(observeExperimentalClock(initial, pack).observation.visiblePortals).toEqual([]);
  const first = 'fk_' + branch + '_1', second = 'fk_' + branch + '_2';
  const { game } = visit(visit(initial, first, pack), second, pack);
  expect(game.floors.map(f => f.nodeId)).toEqual(['fk_entrance', first, second]);
  const floor = getCurrentFloorState(game);
  const gate = floor.portals?.find(p => !p.bidirectional);
  if (!gate) throw new Error('다음 편도 경로 누락');
  // 접근 위치만 지정하고 실제 수비대와 봉인, 점프 판정, 이동 명령을 유지한다.
  const pos = { x: gate.pos.x, y: gate.pos.y + 2 };
  const visible = computeFov(floor.map, pos, game.player.fovRadius);
  const start = createExperimentalClock({ ...game, player: { ...game.player, pos }, visible,
    floors: game.floors.map(f => f === floor ? { ...f, explored: visible } : f) }, 67);
  const jump = replayClock(start, [
    { command: 'steer', at: 0, yaw: 0 }, { command: 'jump', at: 0, down: true },
    { command: 'jump', at: 0, down: false }, { command: 'advance', at: 250 },
  ], pack);
  if (!jump.ok || !jump.state.air) throw new Error('점프 실패');
  const landing = replayClock(jump.state, [{ command: 'steer', at: 600, yaw: null }], pack);
  if (!landing.ok) throw new Error(landing.reason);
  expect(landing.state.air).toBeUndefined();
  expect(observeExperimentalClock(landing.state, pack).observation.portalHere?.id).toBe(gate.id);
  const action = { type: 'travel_portal', portalId: gate.id, confirmOneWay: true } as const;
  expect(replayClock(landing.state, [{ command: 'submit', at: 600, intent: { kind: 'portal', action } }], pack))
    .toMatchObject({ ok: false, reason: 'gate_sealed' });
});

it.each([
  ['fk_lake', 'fk_sunken_temple', 'claim_temple'],
  ['fk_city', 'fk_secret_vault', 'open_secret_vault'],
] as const)('%s의 곁길 보상은 원래 문으로 돌아와 저장하고 재방문해도 한 번만 준다', (source, side, choiceId) => {
  const start = startAdventure(createNewRun('audit-0', pack, undefined, 'forgotten_kingdom', 'warrior'), pack, 68);
  const mine = visit(visit(start, 'fk_mine_1'), 'fk_mine_2');
  // 첫 분기 보스와 관문 접근을 생략한다. 곁길의 위치·조우·보상·귀환 판정은 그대로 사용한다.
  const passage = visit({ ...mine, game: { ...mine.game, floors: mine.game.floors.map(
    f => f.nodeId === 'fk_mine_2' ? { ...f, gateBossId: undefined } : f) } }, source);
  const gate = getCurrentFloorState(passage.game).portals?.find(p => p.targetNodeId === side);
  if (!gate) throw new Error('곁길 누락');
  const arrived = visit(passage, side);
  const floor = getCurrentFloorState(arrived.game);
  const encounter = floor.encounters[0];
  if (!encounter) throw new Error('보상 누락');
  expect(observeExperimentalClock(arrived, pack).observation.portalHere?.targetNodeId).toBe(source);
  const game = { ...arrived.game, player: { ...arrived.game.player, pos: encounter.pos } };
  const at = arrived.playerReadyAt;
  const intent = { kind: 'field', action: { type: 'interact', choiceId } } as const;
  const result = replayClock({ ...arrived, game }, [
    { command: 'submit', at, intent },
    { command: 'claim', at: at + 100, index: 0 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  const back = visit(result.state, source);
  expect(back.game.player.pos).toEqual(gate.pos);
  const restored = decodeAdventure(encodeAdventure(back), pack);
  if (!restored) throw new Error('귀환 저장 실패');
  const again = visit(setExperimentalPaused(restored.state, false), side);
  const revisited = getCurrentFloorState(again.game);
  expect(revisited.map).toEqual(floor.map);
  expect(revisited.encounters).toMatchObject([{ id: encounter.id, resolved: true }]);
  expect(again.publicEvents.filter(e => e.type === 'encounter_resolved')).toMatchObject([{ choiceId }]);
  const retry = { ...again.game, player: { ...again.game.player, pos: encounter.pos } };
  expect(replayClock({ ...again, game: retry }, [{ command: 'submit', at: again.playerReadyAt, intent }], pack))
    .toMatchObject({ ok: false, reason: 'no_encounter_here' });
  expect(again.game.player.inventory).toEqual(result.state.game.player.inventory);
});

it('잠행으로 호숫가 둑 모서리를 돌아 다음 지역까지 도달한다', () => {
  const { metrics } = simulateAdventure({ scenario: 'forgotten_kingdom', hero: 'rogue', seed: 'duel-9',
    policy: 'defensive', pace: 'sneak', rules: 83, delay: 0 }, pack, 540);
  // 둑 두 칸 사이에서 방향을 반복하면 제한 안에 네 번째 지역을 벗어날 수 없다.
  expect(metrics.floor).toBeGreaterThan(4);
});
