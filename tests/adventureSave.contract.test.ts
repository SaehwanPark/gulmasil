import { usesFieldKit } from '../src/content/heroes.ts';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, createExperimentalClock, setExperimentalPaused, startAdventure, turnView } from '../src/application/experimentalClock.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';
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

it.each([
  { rules: 55, straight: true, skillId: 'shield_bash', at: 1000, x: 5, y: 4 },
  { rules: 83, straight: true, skillId: 'shield_bash', at: 1000, x: 5, y: 4 },
  { rules: 83, straight: false, skillId: 'shield_bash', at: 1000, x: 3, y: 4 },
  { rules: 83, straight: false, skillId: 'suppressing_fire', at: 600, x: 2, y: 3 },
] as const)('규칙 $rules · $skillId 직후 ($x, $y)에 밀린 적의 추격을 복원한다', ({ rules, straight, skillId, at, x, y }) => {
  // 서쪽 모서리를 막으면 직진하고, 열면 대각선으로 접근한다. 밀린 뒤 출발 칸과의 거리는 0, 2, 3이다.
  const base = skillId === 'shield_bash' ? run : createNewRun('travel-1', content, undefined, 'deep_gauntlet', 'ranger');
  const player = { ...base.player, skills: [skillId] };
  const arena = makeOpenArena({ ...base, player }, { x: 5, y: 6 },
    [makeEnemy('walker', 5, 4, 99)], straight ? { x: 4, y: 5 } : undefined);
  const clock = createExperimentalClock({ ...arena, floors: [...arena.floors, ...base.floors.slice(1)] }, rules);
  const result = replayClock(clock, [
    { command: 'submit', at, intent: { kind: 'skill', targetId: 'walker', skillId } },
    { command: 'advance', at: at + 300 },
  ], content);
  if (!result.ok) throw new Error(result.reason);
  const { state } = result;
  expect(state.publicEvents).toContainEqual(expect.objectContaining({
    type: 'knocked_back', targetId: 'walker', to: { x, y },
  }));
  const loaded = decodeAdventure(encodeAdventure(state), content);
  if (!loaded) throw new Error('밀치기 직후 복원 실패');
  expect(advanceExperimentalClock(setExperimentalPaused(loaded.state, false), 2300, content))
    .toEqual(advanceExperimentalClock(state, 2300, content));

  const history = state.game.eventLog;
  for (const eventLog of [
    history.filter(e => e.type !== 'knocked_back'),
    [...history, { type: 'moved' as const, actorId: 'walker', from: { x: x + 1, y }, to: { x, y } }],
  ]) {
    expect(decodeAdventure(encodeAdventure({ ...state, game: { ...state.game, eventLog } }), content)).toBeUndefined();
  }
  const enemies = state.enemies.map(e => ({ ...e, from: { x: 8, y: 7 } }));
  expect(decodeAdventure(encodeAdventure({ ...state, enemies }), content)).toBeUndefined();
  if (skillId === 'suppressing_fire') {
    const eventLog = state.game.eventLog.map(e => e.type === 'skill_used' ? { ...e, skillId: 'shield_bash' } : e);
    expect(decodeAdventure(encodeAdventure({ ...state, game: { ...state.game, eventLog } }), content)).toBeUndefined();
  }
});

it.each([
  { scenario: 'deep_campaign', seed: 'hound-1', form: 'hound', at: 3085 },
  { scenario: 'deep_campaign', seed: 'hound-1', form: 'hound', at: 4010 },
  { scenario: 'forgotten_kingdom', seed: 'shell-0', form: 'beetle', at: 1500 },
])('$form 돌진 중 $at ms에 예약한 밀치기 뒤 남은 동작과 기절을 복원한다', ({ scenario, seed, form, at }) => {
  const clock = startAdventure(createNewRun(seed, content, undefined, scenario), content);
  const target = clock.game.floors[0]?.enemies.find(enemy => enemy.form === form);
  if (!target) throw new Error('돌진할 적 누락');
  const hit = replayClock(clock, [
    { command: 'submit', at, intent: { kind: 'skill', targetId: target.id, skillId: 'shield_bash' } },
    { command: 'advance', at: at + 300 },
  ], content);
  if (!hit.ok) throw new Error(hit.reason);
  expect(hit.state.publicEvents).toContainEqual(expect.objectContaining({ type: 'knocked_back', targetId: target.id }));
  const loaded = decodeAdventure(encodeAdventure(hit.state), content);
  if (!loaded) throw new Error('돌진 중 밀치기 복원 실패');
  expect(advanceExperimentalClock(setExperimentalPaused(loaded.state, false), at + 1500, content))
    .toEqual(advanceExperimentalClock(hit.state, at + 1500, content));
});
