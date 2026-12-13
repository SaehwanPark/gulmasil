import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { tickPulse } from '../src/application/pulse.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy } from './fixtures/openArena.ts';

const pack = withAdventureProbe(getNodeContentPack());
const seed = 'ledge-1';
const start = startAdventure(createNewRun(seed, pack, undefined, 'ledge_probe'), pack);
type Inputs = Parameters<typeof replayClock>[1];

function run(state: ExperimentalClockState, inputs: Inputs) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function approach(yaw = Math.PI): Inputs {
  return [
    { command: 'steer', at: 0, yaw: Math.PI / 2 },
    { command: 'steer', at: 300, yaw: 0 },
    { command: 'look', at: 1200, yaw, pitch: 0 },
    { command: 'steer', at: 1200, yaw: Math.PI },
    { command: 'jump', down: true, at: 1200 },
  ];
}

it.each([1650, 1850])('턱을 잡은 %ims에는 공격을 거절하고 복원 후 손을 놓거나 다시 잡는다', at => {
  const state = run(start, [...approach(), { command: 'advance', at }]);
  expect(observeExperimentalClock(state, pack).observation.grip).toBe(at === 1650 ? 'hanging' : 'pulling');
  expect(replayClock(state, [{ at, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: 0 } }], pack))
    .toMatchObject({ ok: false, reason: 'unavailable' });
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('턱 복원 실패');
  const resume = { command: 'resume', at } as const;
  const end = { command: 'advance', at: 2450 } as const;
  expect(run(saved.state, [resume, end]).game.player.pos.y).toBe(6);
  const finish = run(saved.state, [resume, { command: 'jump', down: true, at }, end]);
  expect(finish.game.player.pos.y).toBe(7);
  expect(finish.air).toBeUndefined();
});

it('정면만 붙잡고 손을 놓거나 후진하면 즉시 떨어지며 이전 입력은 턱을 잡지 않는다', () => {
  const end = { command: 'advance', at: 2040 } as const;
  expect(run(start, [...approach(), end]).game.player.pos.y).toBe(7);
  expect(run(start, [...approach(Math.PI / 2), end]).game.player.pos.y).toBe(6);
  const held = run(start, [...approach(), { command: 'advance', at: 1650 }]);
  for (const input of [{ command: 'steer', yaw: 0 }, { command: 'jump', down: false }] as const) {
    expect(run(held, [{ ...input, at: 1650 }, end]).game.player.pos.y).toBeLessThan(7);
  }
  const prior = openClockSession({
    schema: 1, mode: 'adventure', version: '2.37.0', contentVersion: pack.version, seed,
    scenarioId: 'ledge_probe', classId: 'warrior', inputs: [...approach(), end], timeMs: end.at,
  }, pack, false);
  expect(prior?.state.game.player.pos.y).toBe(6);
});

it('당기던 곳에 적이 들어오면 등반을 취소한다', () => {
  const state = run(start, [...approach(), { command: 'advance', at: 1800 }]);
  const floors = state.game.floors.map(floor => ({ ...floor, enemies: [makeEnemy('guard', 6, 7)] }));
  const drop = run({ ...state, game: { ...state.game, floors } }, [{ command: 'advance', at: 1810 }]);
  expect(drop.air?.grip).toBeUndefined();
  expect(drop.game.player.pos.y).toBe(6);
});

it('양손으로 매달려도 옆에서 날아오는 공격에 맞는다', () => {
  const held = run(start, [...approach(), { command: 'advance', at: 1650 }]);
  const guard = { ...makeEnemy('guard', 5, 6), attack: 12 };
  const floors = held.game.floors.map(floor => ({ ...floor, enemies: [guard] }));
  const next = run({ ...held, game: { ...held.game, floors },
    enemies: [{ phase: 'impact', id: guard.id, at: 1660, windup: { yaw: Math.PI / 2, ranged: false } }],
  }, [{ command: 'advance', at: 1660 }]);
  expect(next.game.player.hp).toBeLessThan(held.game.player.hp);
});

it('등반 중에도 불기둥과 겹치면 한 번만 맞는다', () => {
  const state = run(start, [...approach(), { command: 'advance', at: 1850 }]);
  expect(state.air?.grip).toBeDefined();
  // 고정 발사대의 사선에 등반 중인 몸체를 놓는 충돌 진단이다.
  const hit = tickPulse({ ...state, timeMs: 7600, pulse: { kind: 'flame', at: 7610 } }, { x: 5, y: 6.4 }, pack);
  expect(hit.game.player.hp).toBeLessThan(state.game.player.hp);
  expect(hit.pulse).toBeUndefined();
});
