import { onlyStrollHeroes } from '../src/content/heroes.ts';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, createExperimentalClock, setExperimentalPaused, startAdventure, turnView } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

const content = getNodeContentPack();
const run = createNewRun('travel-1', content, undefined, 'deep_gauntlet');
const initial = turnView(createExperimentalClock(run), 1.2, -.2);
const trace = clockTrace.parse(JSON.parse(readFileSync('tests/fixtures/clock-travel.json', 'utf8')));

it.each([50, 13600, 14250])('travel-1 %ims 중간 저장에서 정지 복원 후 같은 탈출 결과를 낸다', at => {
  const first = replayClock(initial, [...trace.filter(input => input.at <= at), { command: 'advance', at }], content);
  if (!first.ok) throw new Error(first.reason);
  const decoded = decodeAdventure(encodeAdventure(first.state), content);
  if (!decoded) throw new Error('복원 실패');
  expect(decoded).toMatchObject({ yaw: 1.2, pitch: -0.2, state: { timeMs: at, paused: true } });
  expect(advanceExperimentalClock(decoded.state, at + 60000, content)).toEqual({ ok: true, state: decoded.state });
  const remaining = [...trace.filter(input => input.at > at), { command: 'advance' as const, at: 25400 }];
  const result = replayClock(setExperimentalPaused(decoded.state, false), remaining, content);
  expect(result).toEqual(replayClock(first.state, remaining, content));
  expect(result).toMatchObject({ ok: true, state: { game: { status: 'victory' } } });
});

it('예약과 보상 정지를 보존하고 과거 기한·다른 모드·콘텐츠 불일치를 거부한다', () => {
  const item = run.player.inventory[0];
  if (!item) throw new Error('시작 물약이 필요합니다');
  const game = { ...run, pendingBossReward: { bossId: 'boss', bossName: '보스', choices: [item] } };
  const reward = { ...initial, game };
  expect(decodeAdventure(encodeAdventure(reward, 0, 0), content)?.state.game.pendingBossReward).toEqual(game.pendingBossReward);
  const queued = replayClock(initial, [{ at: 0, command: 'pause' },
    { at: 0, command: 'queue', intent: { kind: 'move', dir: 'nw' } }], content);
  if (!queued.ok) throw new Error(queued.reason);
  const raw = encodeAdventure(queued.state, 0, 0);
  expect(decodeAdventure(raw, content)?.state.queued).toEqual(queued.state.queued);
  expect(decodeAdventure(raw.replace('adventure', 'classic'), content)).toBeUndefined();
  expect(decodeAdventure(raw, { ...content, version: 'other' })).toBeUndefined();
  expect(decodeAdventure(encodeAdventure({ ...initial, timeMs: 900 }, 0, 0), content)).toBeUndefined();
});

it('지원하는 전체 캠페인의 RNG와 직업을 보존하며 32비트 범위를 벗어난 RNG는 거부한다', () => {
  for (const scenario of content.scenarios.values()) {
    if (!scenario.adventure) continue;
    const heroes = onlyStrollHeroes(content, scenario.id) ? content.courtHeroes : content.classes;
    if (!heroes?.size) throw new Error('시작 구성 누락');
    for (const hero of heroes.keys()) {
      const game = createNewRun('abyss-0', content, undefined, scenario.id, hero);
      const restored = decodeAdventure(encodeAdventure(startAdventure(game, content), 0, 0), content);
      expect(restored?.state.game.rng).toEqual(game.rng);
      expect(restored?.state.game.classId).toBe(hero);
    }
  }
  const game = { ...run, rng: { ...run.rng, state: -1 } };
  expect(decodeAdventure(encodeAdventure(startAdventure(game, content), 0, 0), content)).toBeUndefined();
});

it('방문 경로는 복원하되 미탐험 좌표는 거부한다', () => {
  const trail = [{ depth: run.currentFloor, ...run.player.pos }];
  expect(decodeAdventure(encodeAdventure({ ...initial, trail }, 0, 0), content)?.state.trail).toEqual(trail);
  expect(decodeAdventure(encodeAdventure({ ...initial, trail: [{ depth: 1, x: 999, y: 999 }] }, 0, 0), content)).toBeUndefined();
});
