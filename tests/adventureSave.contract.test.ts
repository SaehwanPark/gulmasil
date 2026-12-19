import { usesFieldKit } from '../src/content/heroes.ts';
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

it.each([50, 13600, 14250])('규칙 82 travel-1 %ims 중간 저장에서 정지 복원 후 같은 탈출 결과를 낸다',
  /** 이동 도중 여러 시점에 저장을 나눠 복원 직후의 정지와 재개 후 최종 탈출을 검증한다. */
  at => {
    const previous = turnView(createExperimentalClock(run, 82), 1.2, -.2);
    const first = replayClock(previous, [...trace.filter(
      /** 저장 시각과 같은 입력까지 첫 재생에 넣는다. */
      input => input.at <= at), { command: 'advance', at }], content);
    if (!first.ok) throw new Error(first.reason);
    const decoded = decodeAdventure(encodeAdventure(first.state), content);
    if (!decoded) throw new Error('복원 실패');
    expect(decoded).toMatchObject({ yaw: 1.2, pitch: -0.2, state: { timeMs: at, paused: true } });
    expect(advanceExperimentalClock(decoded.state, at + 60000, content)).toEqual({ ok: true, state: decoded.state });
    const remaining = [...trace.filter(
      /** 복원 시점보다 뒤의 명령만 남겨 경계 입력 중복을 막는다. */
      input => input.at > at), { command: 'advance' as const, at: 25400 }];
    const result = replayClock(setExperimentalPaused(decoded.state, false), remaining, content);
    expect(result).toEqual(replayClock(first.state, remaining, content));
    expect(result).toMatchObject({ ok: true, state: { game: { status: 'victory' } } });
  });

it('예약과 보상 정지를 보존하고 과거 기한·다른 모드·콘텐츠 불일치를 거부한다',
  /** 유효한 예약과 보상 정지를 복원한 뒤 기한·모드·팩을 각각 잘못 지정해 검증 실패를 확인한다. */
  () => {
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

// 전장 연습과 이전 종족까지 모두 검사한다. 한 테스트에 전 시나리오 비용을 누적하지 않는다.
const campaigns = [...content.scenarios.values()].filter(
  /** 실제 모험 모드에서 선택할 수 있는 시나리오만 왕복한다. */
  scenario => scenario.adventure);
it.each(campaigns)('$id 모험 저장은 지원하는 모든 직업과 RNG를 보존한다',
  /** 명시 진입으로 재현하는 기존 종족도 같은 저장 계약을 지켜야 한다. */
  scenario => {
    const heroes = usesFieldKit(content, scenario.id) ? content.courtHeroes : content.classes;
    if (!heroes?.size) throw new Error('시작 구성 누락');
    for (const hero of heroes.keys()) {
      const game = createNewRun('abyss-0', content, undefined, scenario.id, hero);
      const restored = decodeAdventure(encodeAdventure(startAdventure(game, content), 0, 0), content);
      expect(restored?.state.game.rng).toEqual(game.rng);
      expect(restored?.state.game.classId).toBe(hero);
    }
  });

it('32비트 범위를 벗어난 RNG는 거부한다',
  /** 부호 없는 난수 상태에 음수를 넣은 저장을 거절한다. */
  () => {
    const game = { ...run, rng: { ...run.rng, state: -1 } };
    expect(decodeAdventure(encodeAdventure(startAdventure(game, content), 0, 0), content)).toBeUndefined();
  });

it('방문 경로는 복원하되 미탐험 좌표는 거부한다', /** 정상 경로와 아직 탐색하지 않은 칸을 덧붙인 경로를 구별한다. */ () => {
  const trail = [{ depth: run.currentFloor, ...run.player.pos }];
  expect(decodeAdventure(encodeAdventure({ ...initial, trail }, 0, 0), content)?.state.trail).toEqual(trail);
  expect(decodeAdventure(encodeAdventure({ ...initial, trail: [{ depth: 1, x: 999, y: 999 }] }, 0, 0), content)).toBeUndefined();
});
