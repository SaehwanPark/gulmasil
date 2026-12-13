import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import {
  advanceExperimentalClock, createExperimentalClock, setExperimentalPaused, startAdventure, steer, turnView, type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy } from './fixtures/openArena.ts';

const pack = withAdventureProbe(getNodeContentPack());
const start = startAdventure(createNewRun('ledge-1', pack, undefined, 'ledge_probe'), pack);

function advance(state: ExperimentalClockState, time: number) {
  const result = advanceExperimentalClock(state, time, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('방향을 놓아도 가시는 실제 착지에 한 번 발동하고 정지·복원·시간 분할에 무관하다', () => {
  const edge = steer(advance(steer(start, 0), 460), null);
  const falling = advance(edge, 647);
  expect(falling.air?.foot).toBeGreaterThan(0);
  expect(falling.game.player.hp).toBe(start.game.player.hp);
  const restored = decodeAdventure(encodeAdventure(falling), pack);
  if (!restored) throw new Error('낙하 복원 실패');
  expect(advance(restored.state, 900).timeMs).toBe(647);
  const landed = advance(edge, 900);
  expect(landed.air).toBeUndefined();
  expect(landed.game.player.hp).toBe(start.game.player.hp - 4);
  expect(advance(setExperimentalPaused(restored.state, false), 900)).toEqual(landed);
});

it('후진은 절벽 앞에서 멈추고 전진을 계속하면 가시를 지나 안전하게 착지한다', () => {
  const back = advance(steer(turnView(start, Math.PI, 0), 0), 900);
  expect(back.game.player.pos.y).toBe(7);
  const safe = advance(steer(start, 0), 900);
  expect(safe.game.player.pos.y).toBe(5);
  expect(safe.air).toBeUndefined();
  expect(safe.game.player.hp).toBe(start.game.player.hp);
});

it('북쪽 인장을 회수한 뒤 동쪽 계단으로 걸어서 돌아와 탈출한다', () => {
  const run = replayClock(start, [
    { command: 'steer', at: 0, yaw: 0 },
    { command: 'steer', at: 1800, yaw: null },
    { command: 'submit', at: 1800, intent: { kind: 'pickup' } },
    { command: 'steer', at: 2400, yaw: Math.PI / 2 },
    { command: 'steer', at: 3300, yaw: Math.PI },
    { command: 'steer', at: 5100, yaw: -Math.PI / 2 },
    { command: 'steer', at: 6000, yaw: null },
    { command: 'submit', at: 6000, intent: { kind: 'use_exit' } },
    { command: 'advance', at: 6100 },
  ], pack);
  if (!run.ok) throw new Error(run.reason);
  expect(run.state.game.status).toBe('victory');
});

it('840ms의 착지와 동시에 준비된 적 공격이 들어와도 저장 전후 사건 순서와 체력이 같다', () => {
  const guard = { ...makeEnemy('guard', 6, 6), attack: 12 };
  const arena = createExperimentalClock({ ...start.game,
    floors: start.game.floors.map(floor => ({ ...floor, enemies: [guard] })) });
  const ready = { ...arena, enemies: [{ id: guard.id, phase: 'impact' as const, at: 840,
    windup: { yaw: -Math.PI / 2, ranged: false } }] };
  const edge = steer(advance(steer(ready, 0), 460), null);
  const before = advance(edge, 839);
  const restored = decodeAdventure(encodeAdventure(before), pack);
  if (!restored) throw new Error('동시 착지 복원 실패');
  expect(before.air?.foot).toBeGreaterThan(0);
  const after = advance(edge, 840);
  expect(after.air).toBeUndefined();
  expect(after.game.player.hp).toBeLessThan(start.game.player.hp - 4);
  expect(advance(setExperimentalPaused(restored.state, false), 840)).toEqual(after);
});

it('낙하 중 지면 조작을 거절하고 이전 팩 또는 과거 시각의 낙하 저장은 열지 않는다', () => {
  const air = advance(steer(start, 0), 507);
  for (const kind of ['pickup', 'use_exit'] as const) {
    expect(replayClock(air, [{ command: 'submit', at: 507, intent: { kind } }], pack))
      .toMatchObject({ ok: false, reason: 'unavailable' });
  }
  const raw = encodeAdventure(air);
  expect(decodeAdventure(raw.replace(pack.version, '1.1.6.3.6.1-probe.1'), pack)).toBeUndefined();
  expect(decodeAdventure(raw.replace('"at":510', '"at":507'), pack)).toBeUndefined();
});
