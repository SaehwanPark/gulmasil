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

it('납골당에서 격자 시야가 기둥을 걸쳐도 가려진 망령의 이름·체력과 지정 공격은 공개하지 않는다', () => {
  const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
  const crypt = ['forest', 'abbey', 'crypt'].reduce((s, id) => visit(s, id, pack), start);
  const at = crypt.playerReadyAt;
  const walk = replayClock(crypt, Array.from({ length: 15 }, (_, i) => ({
    command: 'submit' as const, at: at + i * 300,
    intent: { kind: 'move' as const, dir: i < 6 ? 'w' as const : i < 13 ? 'n' as const : 'e' as const },
  })), pack);
  if (!walk.ok) throw new Error(walk.reason);
  const end = at + 4500;
  const hidden = replayClock(walk.state, [{ command: 'look', at: end, yaw: Math.atan2(4, 3), pitch: 0 }], pack);
  if (!hidden.ok) throw new Error(hidden.reason);
  const v = observeExperimentalClock(hidden.state, pack).observation;
  expect(v.player.pos).toEqual({ x: 6, y: 12 });
  expect(v.visible[9]?.[10]).toBe(true);
  expect(v.visibleEnemies).toHaveLength(0);
  expect(v.visibleBoss).toBeNull();
  const step = replayClock(hidden.state, [
    { command: 'submit', at: end, intent: { kind: 'move', dir: 'e' } },
    { command: 'advance', at: end + 300 },
  ], pack);
  if (!step.ok) throw new Error(step.reason);
  const target = observeExperimentalClock(step.state, pack).observation.visibleEnemies[0];
  if (!target?.isBoss) throw new Error('기둥을 벗어난 망령 누락');
  expect(replayClock(hidden.state, [{ command: 'submit', at: end, intent: { kind: 'melee', targetId: target.id } }], pack))
    .toMatchObject({ ok: false, reason: 'no_target' });
});
