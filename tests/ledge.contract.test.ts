import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import {
  advanceExperimentalClock, setExperimentalPaused, startAdventure, steer, turnView, type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';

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
