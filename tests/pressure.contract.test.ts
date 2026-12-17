import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { shieldLine } from './fixtures/shieldLine.ts';

const pack = getNodeContentPack();

/** 접근한 뒤의 실제 공격을 재생한다. */
function play(start: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(start, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const advance = (at: number) => ({ command: 'advance', at } as const);
const target = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation.visibleEnemies.find(e => e.id === 'front');
const startAt = (at: number) => ({ command: 'primary', at, down: true } as const);

it.each(['warrior', 'rogue', 'paladin'])('%s 접근 직후의 한 타가 준비를 끊고 복원 뒤에도 잔여 피해가 없다', hero => {
  const initial = shieldLine(hero);
  const start = play(initial, advance(660));
  expect(target(start)?.warning?.impactAt).toBe(1400);
  const attack = play(start, startAt(660), { command: 'primary', at: 660, down: false }, advance(1050));
  expect(attack.publicEvents.at(-1)).toMatchObject({ type: 'melee_response', interrupted: true, pushed: hero !== 'rogue' });
  expect(target(attack)?.poise).toBe('staggered');
  const saved = decodeAdventure(encodeAdventure(attack), pack);
  if (!saved) throw new Error('경직 복원 실패');
  const restored = play(saved.state, { command: 'resume', at: 1050 }, advance(1800));
  const after = play(attack, advance(1800));
  expect(restored.publicEvents).toEqual(after.publicEvents);
  expect(target(restored)).toEqual(target(after));
  expect(target(after)?.poise).toBe('braced');
  expect(after.game.player.hp).toBe(start.game.player.hp);
  expect(target(after)?.pos.y).toBe(start.game.player.pos.y - (hero === 'rogue' ? 1 : 2));
  const control = play({ ...initial, trial: 'base' }, startAt(660), advance(1400));
  expect(control.game.player.hp).toBeLessThan(after.game.player.hp);
});

it.each(['wall', 'ledge', 'ally'])('등 뒤 %s에 밀어 넣지 않고 빠른 반복 공격도 무한 경직시키지 않는다', back => {
  const start = shieldLine('warrior', back, 120);
  const state = play(start, startAt(660), advance(3900));
  expect(state.publicEvents.filter(e => e.type === 'melee_response' && e.interrupted)).toHaveLength(1);
  expect(state.publicEvents.some(e => e.type === 'knocked_back')).toBe(false);
  expect(target(state)?.pos).toEqual(target(start)?.pos);
  expect(state.game.player.hp).toBeLessThan(start.game.player.hp);
});

it('단검을 계속 누르면 대장은 처음부터, 일반 방패병은 경직에서 회복한 뒤 공격한다', () => {
  for (const back of ['leader', 'wall']) {
    const start = shieldLine('rogue', back, 120);
    const state = play(start, startAt(660), advance(3900));
    const responses = state.publicEvents.filter(e => e.type === 'melee_response');
    expect(responses.some(e => !e.interrupted)).toBe(true);
    expect(responses.filter(e => e.interrupted)).toHaveLength(back === 'leader' ? 0 : 1);
    expect(state.game.player.hp).toBeLessThan(start.game.player.hp);
  }
});

it.each([[979, true], [980, false], [1040, false]] as const)('철퇴 입력 %ims, 마지막 60ms와 동시 타격 경계', (at, interrupted) => {
  const start = shieldLine('paladin');
  const state = play(start, startAt(at), advance(1400));
  expect(state.publicEvents).toContainEqual(expect.objectContaining({ type: 'melee_response', interrupted }));
  expect(state.game.player.hp === start.game.player.hp).toBe(interrupted);
});

it('같은 시각에 먼저 처치하면 사라진 적의 타격·밀침도 없다', () => {
  const start = shieldLine('paladin', 'open', 1);
  const state = play(start, startAt(1040), advance(1400));
  expect(target(state)).toBeUndefined();
  expect(state.game.player.hp).toBe(start.game.player.hp);
  expect(state.publicEvents.some(e => e.type === 'melee_response' || e.type === 'knocked_back')).toBe(false);
});
