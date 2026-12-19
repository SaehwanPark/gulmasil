import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';

const pack = getNodeContentPack();
const chalice = clockTrace.parse(JSON.parse(readFileSync('tests/fixtures/clock-relic.json', 'utf8')));
const initial = startAdventure(createNewRun('travel-1', pack, undefined, 'crypt_relic'), pack);

/** 기동·조사 명령을 나열한 절대 시각(ms)에 실행하고 거부가 있으면 지점과 원인을 표시한다. */
function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error([result.index, result.reason].join(' '));
  return result.state;
}

it('성배 원정의 2층 계단과 중앙 점프는 같은 문에 닿고 연금술사를 구해도 바로 합류한다', () => {
  const second = play(initial, chalice.filter(i => i.at < 5900));
  const ground = play(second, [
    { at: 5900, command: 'steer', yaw: 0 }, { at: 6800, command: 'steer', yaw: Math.PI / 2 },
    { at: 8300, command: 'steer', yaw: 0 }, { at: 10400, command: 'steer', yaw: -Math.PI / 2 },
    { at: 11900, command: 'steer', yaw: 0 }, { at: 13100, command: 'steer', yaw: null },
  ]);
  const jumped = play(initial, chalice.filter(i => i.at <= 10100));
  const straight = play(second, [
    { at: 5900, command: 'steer', yaw: 0 }, { at: 10100, command: 'steer', yaw: null },
  ]);
  expect(straight.game.player.pos).toEqual({ x: 10, y: 11 });
  const rescued = play(initial, [
    ...chalice.filter(i => i.at < 8900),
    { at: 8900, command: 'steer', yaw: -Math.PI / 2 }, { at: 9200, command: 'steer', yaw: null },
    { at: 9400, command: 'submit', intent: { kind: 'field', action: { type: 'interact', choiceId: 'rescue' } } },
    { at: 9700, command: 'steer', yaw: Math.PI / 2 }, { at: 10000, command: 'steer', yaw: 0 },
    { at: 11200, command: 'steer', yaw: null },
  ]);
  expect(rescued.game.player.inventory.map(item => item.defId)).toEqual(['healing_potion', 'healing_potion', 'mana_potion']);
  for (const arrived of [ground, jumped, rescued]) {
    expect(observeExperimentalClock(arrived, pack).observation).toMatchObject({ currentFloor: 2, onStairs: 'down' });
  }
});

it('탈출 계단은 성배를 요구하고 회수 직전 복원해도 감시자를 살려 둔 채 빠져나온다', () => {
  const exit = play(initial, [
    ...chalice.filter(i => i.at < 10650),
    { at: 10650, command: 'steer', yaw: -Math.PI / 2 }, { at: 11250, command: 'steer', yaw: null },
  ]);
  expect(replayClock(exit, [{ at: 11250, command: 'submit', intent: { kind: 'use_exit' } }], pack))
    .toMatchObject({ ok: false, reason: 'objective_incomplete' });

  const before = play(initial, [...chalice.filter(i => i.at <= 15800), { at: 15899, command: 'advance' }]);
  expect(observeExperimentalClock(before, pack).observation).toMatchObject({ relicHere: true, relicCollected: false });
  const saved = decodeAdventure(encodeAdventure(before), pack);
  if (!saved) throw new Error('성배 회수 중 복원 거부');
  const taken = play(saved.state, [{ at: 15899, command: 'resume' }, { at: 15900, command: 'advance' }]);
  expect(observeExperimentalClock(taken, pack).observation).toMatchObject({ relicHere: false, relicCollected: true });
  const escaped = play(taken, [...chalice.filter(i => i.at > 15900), { at: 22000, command: 'advance' }]);
  expect(escaped.game.status).toBe('victory');
  expect(getCurrentFloorState(escaped.game).enemies.some(e => e.isBoss && e.hp > 0)).toBe(true);
});

const seal = startAdventure(createNewRun('travel-1', pack, undefined, 'deep_gauntlet'), pack);
const sprint = clockTrace.parse(JSON.parse(readFileSync('tests/fixtures/clock-gauntlet.json', 'utf8')));
const bypass = clockTrace.parse(JSON.parse(readFileSync('tests/fixtures/clock-bypass.json', 'utf8')));

it('중앙을 달리기만 하면 궁수에게 막히고 도랑에 떨어져도 양옆 경사로로 빠져나온다', () => {
  const stopped = play(seal, [{ at: 0, command: 'steer', yaw: 0 }, { at: 4000, command: 'advance' }]);
  expect(stopped.game.player).toMatchObject({ hp: 29, pos: { x: 9, y: 8 } });
  const trench = play(seal, [...sprint.filter(i => i.at < 5600), { at: 7000, command: 'advance' }]);
  expect(trench.game.player.pos).toEqual({ x: 9, y: 10 });
  for (const sign of [-1, 1]) {
    const ramp = play(trench, [
      { at: 7000, command: 'steer', yaw: sign * Math.PI / 2 }, { at: 8200, command: 'steer', yaw: 0 },
      { at: 8500, command: 'steer', yaw: -sign * Math.PI / 2 }, { at: 9700, command: 'steer', yaw: 0 },
      { at: 10600, command: 'steer', yaw: null },
    ]);
    expect(observeExperimentalClock(ramp, pack).observation).toMatchObject({ relicHere: true, relicCollected: false });
  }
});

it.each([
  ['속공', sprint, 7100, 8900],
  ['우회', bypass, 11600, 13400],
] as const)('인장 %s 경로에서 회수 직전 복원과 미회수 탈출 거부를 지킨다', (_, inputs, pickup, end) => {
  const before = play(seal, inputs.filter(i => i.at < pickup));
  expect(observeExperimentalClock(before, pack).observation).toMatchObject({ relicHere: true, relicCollected: false });
  const missed = play(before, inputs.filter(i => i.at > pickup && i.at < end - 100));
  expect(replayClock(missed, [{ at: end - 100, command: 'submit', intent: { kind: 'use_exit' } }], pack))
    .toMatchObject({ ok: false, reason: 'objective_incomplete' });
  const saved = decodeAdventure(encodeAdventure(before), pack);
  if (!saved) throw new Error('인장 회수 직전 복원 거부');
  const escaped = play(saved.state, [
    { at: before.timeMs, command: 'resume' }, ...inputs.filter(i => i.at >= pickup), { at: end, command: 'advance' },
  ]);
  expect(escaped.game).toMatchObject({ status: 'victory', relicCollected: true, player: { hp: 32 } });
  if (inputs === bypass) {
    expect(inputs.some(i => i.command === 'jump' || i.command === 'primary')).toBe(false);
    expect(escaped.publicEvents.some(e => e.type === 'attacked' && e.attackerId === 'player')).toBe(false);
  }
});
