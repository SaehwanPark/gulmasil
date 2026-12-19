import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { behindPillar, visit } from './fixtures/expedition.ts';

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
  const hidden = behindPillar();
  const end = hidden.timeMs;
  const v = observeExperimentalClock(hidden, pack).observation;
  expect(v.player.pos).toEqual({ x: 6, y: 12 });
  expect(v.visible[9]?.[10]).toBe(true);
  expect(v.visibleEnemies).toHaveLength(0);
  expect(v.visibleBoss).toBeNull();
  const step = replayClock(hidden, [
    { command: 'submit', at: end, intent: { kind: 'move', dir: 'e' } },
    { command: 'advance', at: end + 300 },
  ], pack);
  if (!step.ok) throw new Error(step.reason);
  const target = observeExperimentalClock(step.state, pack).observation.visibleEnemies[0];
  if (!target?.isBoss) throw new Error('기둥을 벗어난 망령 누락');
  expect(replayClock(hidden, [{ command: 'submit', at: end, intent: { kind: 'melee', targetId: target.id } }], pack))
    .toMatchObject({ ok: false, reason: 'no_target' });
});

it('엄폐 시 휴식과 기술 교체를 허용하고 옆으로 걸어 망령이 보이면 두 명령을 다시 막는다', () => {
  const hidden = behindPillar();
  const next = replayClock(hidden, [
    { command: 'submit', at: hidden.timeMs, intent: { kind: 'move', dir: 'e' } },
    { command: 'advance', at: hidden.timeMs + 300 },
  ], pack);
  if (!next.ok) throw new Error(next.reason);
  for (const original of [behindPillar(74), hidden, next.state]) {
    // 체력 손실만 주입한다. 구 규칙의 거절은 당시의 입력 재생 계약이다.
    const player = { ...original.game.player, hp: original.game.player.hp - 3 };
    const state = { ...original, game: { ...original.game, player } };
    const allowed = original === hidden;
    const view = observeExperimentalClock(state, pack).observation;
    expect(view.canSwapSkills).toBe(allowed);
    expect(view.skillLock === undefined).toBe(allowed);
    const at = state.timeMs;
    const rest = replayClock(state, [
      { command: 'submit', at, intent: { kind: 'field', action: { type: 'rest_turn' } } },
      { command: 'advance', at: at + 100 },
    ], pack);
    const skill = player.skills[1];
    if (!skill) throw new Error('기술 슬롯 누락');
    const equip = replayClock(state, [{ command: 'pause', at },
      { command: 'manage', at, action: { type: 'equip_skill', skillId: skill, slotIndex: 0 } }], pack);
    if (allowed) {
      expect(rest).toMatchObject({ ok: true, state: { game: { player: { hp: player.hp + 1 } } } });
      expect(equip.ok && equip.state.game.player.skills[0]).toBe(skill);
    } else {
      for (const result of [rest, equip]) expect(result).toMatchObject({ ok: false, reason: 'cannot_rest_in_danger' });
    }
  }
});
