import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it('서쪽 숲 정면의 화살은 예고한 시각에 발사되고 서쪽 그늘로는 사수에게 들키지 않고 수로에 도착한다', () => {
  const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
  const forest = visit(start, 'forest');
  const at = forest.playerReadyAt;
  const front = replayClock(forest, [
    { command: 'steer', at, yaw: 0 }, { command: 'advance', at: at + 1000 },
  ], pack);
  if (!front.ok) throw new Error(front.reason);
  const warning = observeExperimentalClock(front.state, pack).observation.visibleEnemies[0]?.warning;
  if (!warning?.ranged) throw new Error('화살 예고 누락');
  const restored = decodeAdventure(encodeAdventure(front.state, 0, 0), pack);
  if (!restored) throw new Error('조준 중 복원 실패');
  for (const delay of [-50, 0]) {
    const shot = replayClock({ ...restored.state, paused: false },
      [{ command: 'advance', at: warning.impactAt + delay }], pack);
    if (!shot.ok) throw new Error(shot.reason);
    expect(observeExperimentalClock(shot.state, pack).observation.bolts ?? []).toHaveLength(delay ? 0 : 1);
  }

  let state = forest;
  for (const [ms, yaw] of [[0, -Math.PI / 2], [1800, 0], [6900, Math.PI / 2], [8700, null]] as const) {
    const result = replayClock(state, [{ command: 'steer', at: at + ms, yaw }], pack);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
    expect(observeExperimentalClock(state, pack).observation.visibleEnemies).toEqual([]);
  }
  const arrival = observeExperimentalClock(state, pack).observation;
  expect(arrival.portalHere?.targetNodeId).toBe('channel');
  expect(arrival.player.hp).toBe(forest.game.player.hp);
});
