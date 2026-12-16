import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Coord } from '../src/engine/types.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const origin = { x: 2, y: 4 };
type Input = Parameters<typeof replayClock>[1][number];
const fire = { command: 'primary', down: true, at: 0 } as const;
const miss = { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'shoot', yaw: -Math.PI / 2 } } as const;
const to = (at: number) => ({ command: 'advance', at } as const);

/** 소리의 경계만 비교할 때는 경비의 시야를 한 칸으로 고정한다. */
function room(guards: readonly Coord[], hero = 'ranger', wall?: Coord, radius = 7) {
  const game = createNewRun('court-1', pack, undefined, hero === 'orc' ? 'practice_02' : 'deep_gauntlet', hero);
  const enemies = guards.map(({ x, y }) => ({ ...makeEnemy(x + '-' + y, x, y), fovRadius: 1 }));
  const arena = makeOpenArena(game, origin, enemies, wall);
  const floor = getCurrentFloorState(arena);
  const visible = computeFov(floor.map, origin, radius);
  return createExperimentalClock({ ...arena, visible, player: { ...arena.player, fovRadius: radius },
    floors: [{ ...floor, explored: visible }, ...game.floors.slice(1)] });
}

function play(state: ExperimentalClockState, ...inputs: Input[]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const heard = (state: ExperimentalClockState) => state.enemies.filter(e => e.sound).map(e => e.id);

it.each([
  ['ranger', { command: 'steer', at: 0, yaw: Math.PI / 2 }, 200, ['5-4']],
  ['ranger', { command: 'steer', at: 0, yaw: Math.PI / 2, sneak: true }, 450, []],
  ['ranger', { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'melee', yaw: -Math.PI / 2 } }, 200, ['5-4']],
  ['orc', { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'skill', skillId: 'shield_bash', yaw: -Math.PI / 2 } }, 300, ['5-4']],
  ['orc', { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'skill', skillId: 'shield_throw', yaw: -Math.PI / 2 } }, 300, ['5-4', '6-4', '8-4']],
  ['warrior', { command: 'submit', at: 0, intent: { kind: 'cast', skillId: 'cleave_strike', target: { x: 2, y: 3 } } }, 300, ['5-4', '6-4']],
  ['warrior', { command: 'submit', at: 0, intent: { kind: 'self', skillId: 'iron_guard' } }, 300, []],
  ['orc', { command: 'jump', at: 0, down: true }, 600, ['5-4', '6-4']],
  ['pyromancer', { command: 'submit', at: 0, intent: { kind: 'cast', skillId: 'flame_nova', target: { x: 2, y: 3 } } }, 300, ['5-4', '6-4', '8-4']],
  ['ranger', miss, 300, ['5-4', '6-4', '8-4']],
] as const)('%s의 %j 효과 위치와 소음 반경을 적용한다', (hero, action, at, expected) => {
  const initial = room([5, 6, 8, 9].map(x => ({ x, y: 4 })), hero);
  const end = play(initial, action, to(at));
  if (action.command !== 'steer') expect(heard(play(initial, action, to(at - 1)))).toEqual([]);
  expect(heard(end)).toEqual(expected);
  expect(end.enemies.some(e => e.sighting || e.windup)).toBe(false);
  expect(observeExperimentalClock(end, pack).observation.visibleEnemies.filter(e => e.reaction === '조사')
    .map(e => e.id)).toEqual(expected);
});

it('벽은 막고 한 모서리는 감쇠한다. 빗나간 즉발 사격 뒤 원래 위치만 조사하고 단서를 지운다', () => {
  const initial = room([{ x: 5, y: 4 }, { x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }], 'ranger', { x: 4, y: 4 });
  const shot = play(initial, fire, { ...fire, down: false });
  expect(shot.lastRangedOutcome).toEqual({ outcome: 'miss', timeMs: 0 });
  expect(heard(shot)).toEqual(['5-5', '6-5']);
  const saved = decodeAdventure(encodeAdventure(shot), pack);
  if (!saved) throw new Error('소리 조사 복원 실패');
  const leave = [{ command: 'steer', at: 0, yaw: 0 }, { command: 'steer', at: 600, yaw: null, sneak: true }] as const;
  const moved = play(shot, ...leave, to(1400));
  expect(moved.game.player.pos).toEqual({ x: 2, y: 2 });
  expect(moved.enemies.find(e => e.id === '5-5')?.sound?.pos).toEqual(origin);
  expect(getCurrentFloorState(moved.game).enemies.find(e => e.id === '5-5')?.pos).toEqual({ x: 3, y: 4 });
  const final = play(moved, to(3300));
  expect(final).toEqual(play(saved.state, { command: 'resume', at: 0 }, ...leave, to(3300)));
  expect(final.enemies.some(e => e.sighting || e.sound || e.windup)).toBe(false);
  expect(final.game.player.hp).toBe(initial.game.player.hp);
  expect(getCurrentFloorState(final.game).enemies.map(e => e.pos)).toEqual(getCurrentFloorState(moved.game).enemies.map(e => e.pos));
});

it('보이지 않는 적의 소리 조사 여부와 내부 누적은 관찰과 공개 사건에 나타나지 않는다', () => {
  const active = room([{ x: 8, y: 4 }], 'ranger', undefined, 1);
  const quiet = room([], 'ranger', undefined, 1);
  const run = (state: ExperimentalClockState) => play(state, miss, to(900));
  const investigating = run(active);
  expect(heard(investigating)).toHaveLength(1);
  expect(observeExperimentalClock(investigating, pack)).toEqual(observeExperimentalClock(run(quiet), pack));
  expect(investigating.publicEvents).toEqual(run(quiet).publicEvents);
});
