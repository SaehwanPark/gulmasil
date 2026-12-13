import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildRunRecord } from '../src/engine/records.ts';
import { ENGINE_VERSION, getCurrentFloorState } from '../src/engine/step.ts';
import { marchRoute } from '../tools/marchRoute.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
const seed = 'survey-3';

it.each([
  ['warrior', 'silver', 'fort'], ['pyromancer', 'silver', 'pass'], ['rogue', 'ruins', 'pass'],
  ['paladin', 'crypt', 'fort'], ['ranger', 'silver', 'pass'],
] as const)('%s · %s → %s · 단서와 장화 없이 탈출하고 재생한다', (classId, first, north) => {
  const { state, inputs, checkpoints } = marchRoute(seed, classId, first, north);
  const final = checkpoints.at(-1), gate = checkpoints.at(-2);
  if (!final || !gate) throw new Error('성 진입 기록 누락');
  expect(final.game.status).toBe('playing');
  expect(final.game.defeatedBossIds).toHaveLength(3);
  expect(buildRunRecord(state.game, pack)).toMatchObject({ outcome: 'victory', collectedSealsCount: 1 });
  const items = state.game.player.inventory.map(item => item.id);
  expect(new Set(items).size).toBe(items.length);
  expect(decodeAdventure(encodeAdventure(gate, 0, 0), pack)?.state.game.player).toEqual(gate.game.player);
  const replay = openClockSession({ schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: pack.version,
    seed, scenarioId: 'mist_march', classId, inputs, timeMs: state.timeMs }, pack, false);
  expect(replay?.state.publicEvents).toEqual(state.publicEvents);
  expect(replay?.state.game.status).toBe('victory');
});

it('다른 봉인과 편도 경계, 영주가 지키는 출구는 통과를 거절한다', () => {
  const { checkpoints } = marchRoute(seed, 'warrior', 'silver', 'fort');
  const peaks = checkpoints.at(-3), gate = checkpoints.at(-2);
  if (!peaks || !gate) throw new Error('북부 진입 기록 누락');
  expect(() => visit(peaks, 'crypt', pack)).toThrow('gate_sealed');
  expect(visit(peaks, 'silver', pack).game.currentFloor).toBeLessThan(peaks.game.currentFloor);
  const portal = getCurrentFloorState(gate.game).portals?.find(p => !p.bidirectional);
  if (!portal) throw new Error('편도 관문 누락');
  expect(replayClock(gate, [{ command: 'submit', at: gate.timeMs, intent: { kind: 'portal',
    action: { type: 'travel_portal', portalId: portal.id } } }], pack)).toMatchObject({ reason: 'confirmation_required' });
  const castle = visit(gate, 'castle', pack);
  const pos = getCurrentFloorState(castle.game).map.exitPos;
  if (!pos) throw new Error('출구 누락');
  const early = { ...castle, game: { ...castle.game, player: { ...castle.game.player, pos } } };
  expect(replayClock(early, [{ command: 'submit', at: castle.playerReadyAt, intent: { kind: 'use_exit' } }], pack))
    .toMatchObject({ reason: 'gate_sealed' });
});
