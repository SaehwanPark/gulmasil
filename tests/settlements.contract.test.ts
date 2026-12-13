import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { loadNodePack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = loadNodePack(true);
const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;

function revisit(s: ExperimentalClockState, destination: string) {
  const at = Math.max(s.timeMs, s.playerReadyAt);
  const result = replayClock(s, [
    { at, command: 'submit', intent: { kind: 'portal', action: { type: 'travel_portal', portalId: 'return:' + destination } } },
    { at: at + 350, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([
  ['road', 'village', 'trace', 0],
  ['forest', 'abbey', 'brew', 1],
] as const)('%s 경유 후 %s 서비스와 안전 이동을 저장한다', (road, town, choiceId, count) => {
  expect(() => revisit(start, town)).toThrow('no_stairs');
  const path = visit(start, road, pack);
  expect(() => revisit(path, 'border')).toThrow('no_stairs');
  const arrived = visit(path, town, pack);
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
  expect(view(home).campaign?.returns.map(r => r.destination)).toEqual([town]);
  const restored = decodeAdventure(encodeAdventure(home, 0, 0), pack);
  if (!restored) throw new Error('정착지 복원 실패');
  const again = revisit({ ...restored.state, paused: false }, town);
  expect(getCurrentFloorState(again.game).encounters[0]?.resolved).toBe(true);
  expect(again.game.player.inventory).toEqual(result.state.game.player.inventory);
  expect(again.frozen.find(f => f.depth === 2)).toEqual(arrived.frozen.find(f => f.depth === 2));
});
