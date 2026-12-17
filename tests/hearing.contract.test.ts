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
/** 소리 반응을 확인할 시각으로 진행하는 입력을 만든다. */
const to = (at: number) => ({ command: 'advance', at } as const);

/** 소리의 경계만 비교할 때는 경비의 시야를 한 칸으로 고정한다. */
function room(guards: readonly Coord[], hero = 'ranger', wall?: Coord, radius = 7) {
  const game = createNewRun('court-1', pack, undefined, hero === 'orc' ? 'practice_02' : 'deep_gauntlet', hero);
  const enemies = guards.map(
    /** 시야 반경을 1로 줄인 경비를 좌표로 식별한다. */
    ({ x, y }) => ({ ...makeEnemy(x + '-' + y, x, y), fovRadius: 1 }));
  const arena = makeOpenArena(game, origin, enemies, wall);
  const floor = getCurrentFloorState(arena);
  const visible = computeFov(floor.map, origin, radius);
  return createExperimentalClock({ ...arena, visible, player: { ...arena.player, fovRadius: radius },
    floors: [{ ...floor, explored: visible }, ...game.floors.slice(1)] });
}

/**
 * 소음과 이동 입력을 같은 시계에서 재생한다.
 * @throws 입력을 거부하면 사유와 함께 중단한다.
 */
function play(state: ExperimentalClockState, ...inputs: Input[]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 소리를 기억하는 적의 ID를 내부 상태에서 읽는다. */
const heard = (state: ExperimentalClockState) => state.enemies.filter(
  /** 소리 단서가 있는 경비만 남긴다. */
  e => e.sound).map(
  /** 청취자를 배치 좌표 기반 ID로 구별한다. */
  e => e.id);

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
] as const)('%s의 %j 효과 위치와 소음 반경을 적용한다',
  /** 행동별 소음이 닿는 위치의 내부 청취자와 공개 조사 반응을 비교한다. */
  (hero, action, at, expected) => {
    const initial = room([5, 6, 8, 9].map(/** 거리별 경비를 발사점과 같은 행에 둔다. */ x => ({ x, y: 4 })), hero);
    const end = play(initial, action, to(at));
    if (action.command !== 'steer') expect(heard(play(initial, action, to(at - 1)))).toEqual([]);
    expect(heard(end)).toEqual(expected);
    expect(end.enemies.some(/** 소리만 듣고 목격하거나 공격 준비를 했는지 본다. */ e => e.sighting || e.windup)).toBe(false);
    expect(observeExperimentalClock(end, pack).observation.visibleEnemies.filter(
      /** 공개 반응이 조사인 경비만 고른다. */
      e => e.reaction === '조사')
      .map(/** 관찰한 조사자 ID를 예상 청취자와 대조한다. */ e => e.id)).toEqual(expected);
  });

it('벽은 막고 한 모서리는 감쇠한다. 빗나간 즉발 사격 뒤 원래 위치만 조사하고 단서를 지운다',
  /** 벽과 모서리 뒤의 청취 차이와 발사점 조사 후 단서 소멸을 확인한다. */
  () => {
    const initial = room([{ x: 5, y: 4 }, { x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }], 'ranger', { x: 4, y: 4 });
    const shot = play(initial, fire, { ...fire, down: false });
    expect(shot.lastRangedOutcome).toEqual({ outcome: 'miss', timeMs: 0 });
    expect(heard(shot)).toEqual(['5-5', '6-5']);
    const saved = decodeAdventure(encodeAdventure(shot), pack);
    if (!saved) throw new Error('소리 조사 복원 실패');
    const leave = [{ command: 'steer', at: 0, yaw: 0 }, { command: 'steer', at: 600, yaw: null, sneak: true }] as const;
    const moved = play(shot, ...leave, to(1400));
    expect(moved.game.player.pos).toEqual({ x: 2, y: 2 });
    expect(moved.enemies.find(/** 경비가 기억한 발사 위치를 찾는다. */ e => e.id === '5-5')?.sound?.pos).toEqual(origin);
    expect(getCurrentFloorState(moved.game).enemies.find(
      /** 같은 경비의 실제 접근 위치를 읽는다. */
      e => e.id === '5-5')?.pos).toEqual({ x: 3, y: 4 });
    const final = play(moved, to(3300));
    expect(final).toEqual(play(saved.state, { command: 'resume', at: 0 }, ...leave, to(3300)));
    expect(final.enemies.some(/** 조사 후 목격·소리·공격 준비가 남는지 본다. */ e => e.sighting || e.sound || e.windup)).toBe(false);
    expect(final.game.player.hp).toBe(initial.game.player.hp);
    expect(getCurrentFloorState(final.game).enemies.map(
      /** 조사가 끝난 뒤 적들의 위치를 읽는다. */
      e => e.pos)).toEqual(getCurrentFloorState(moved.game).enemies.map(
      /** 조사 중 이미 멈춘 위치와 대조한다. */
      e => e.pos));
  });

it('보이지 않는 적의 소리 조사 여부와 내부 누적은 관찰과 공개 사건에 나타나지 않는다',
  /** 숨은 경비가 소리를 조사해도 공개 관찰과 사건이 달라지지 않아야 한다. */
  () => {
    const active = room([{ x: 8, y: 4 }], 'ranger', undefined, 1);
    const quiet = room([], 'ranger', undefined, 1);
    /** 경비 유무만 다른 상태에서 빗나간 사격 후 900ms까지 재생한다. */
    const run = (state: ExperimentalClockState) => play(state, miss, to(900));
    const investigating = run(active);
    expect(heard(investigating)).toHaveLength(1);
    expect(observeExperimentalClock(investigating, pack)).toEqual(observeExperimentalClock(run(quiet), pack));
    expect(investigating.publicEvents).toEqual(run(quiet).publicEvents);
  });
