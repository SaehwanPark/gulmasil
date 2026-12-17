import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { launchBolt } from '../src/application/volley.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';
import { pass } from './fixtures/pass.ts';

const pack = getNodeContentPack();
const origin = { x: 1, y: 4 };

/** 입력·복원 실패를 명중과 구별한다. */
function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 관통과 범위의 양 끝을 같은 방어·체력으로 비교하는 진단 장면이다. */
function room(hero: string, skill: string) {
  const game = createNewRun('range-1', pack, undefined, 'deep_gauntlet', hero);
  return makeOpenArena({ ...game, player: { ...game.player, skills: [skill] } }, origin,
    [makeEnemy('near', 4, 4, 80), makeEnemy('far', 8, 4, 80)]);
}

it.each([
  ['ranger', 0, [9, 8, 7, 7]],
  ['ranger', 2, [7, 6, 5, 5]],
  ['ranger', 7, [2, 2, 2, 2]],
  ['pyromancer', 0, [8, 8, 6, 6]],
  ['pyromancer', 2, [6, 6, 5, 5]],
  ['pyromancer', 7, [1, 1, 1, 1]],
] as const)('%s의 방어 또는 화염 저항 %i를 먼저 적용하고 사거리 감쇠를 한 번 반올림한다', (hero, resist, expected) => {
  const road = pass(10).game;
  const game = createNewRun('range-1', pack, undefined, 'deep_gauntlet', hero);
  const pos = road.player.pos;
  const damage = [4, 8, 15, 19].map(distance => {
    // 무관한 쪽의 저항을 크게 주어 물리와 화염이 겹쳐 차감되는 회귀를 구분한다.
    const enemy = { ...makeEnemy('one', pos.x, pos.y - distance, 100),
      defense: hero === 'ranger' ? resist : 55, fireResist: hero === 'pyromancer' ? resist : 55 };
    const floor = { ...getCurrentFloorState(road), enemies: [enemy] };
    const start = createExperimentalClock({ ...game, player: { ...game.player, pos }, floors: [floor], visible: road.visible });
    const state = play(start, { command: 'look', yaw: 0, pitch: 0, at: 0 },
      { command: 'primary', down: true, at: 0 }, { command: 'advance', at: 300 });
    expect(state.lastRangedOutcome?.outcome).toBe('hit');
    if (distance >= 8) expect(state.publicEvents.some(e => e.type === 'attacked')).toBe(false);
    const survivor = getCurrentFloorState(state.game).enemies[0];
    if (!survivor) throw new Error('한 발에 표적이 사라짐');
    return enemy.hp - survivor.hp;
  });
  expect(damage).toEqual(expected);
});

it('첫 몸체부터 관통 거리별로 감쇠하고 동일 수평거리의 높은 사선도 같은 피해를 준다', () => {
  const game = room('ranger', 'piercing_shot');
  const floor = getCurrentFloorState(game);
  for (const slope of [0, .1]) {
    const ground = floor.map.tiles.map(row => row.map((_, x) => ({
      level: (x - origin.x) * slope, riseX: slope, riseY: 0, ceiling: null,
    })));
    const start = createExperimentalClock({ ...game, floors: [{ ...floor, map: { ...floor.map, ground } }] });
    const intent = { kind: 'aim', attack: 'skill', skillId: 'piercing_shot', yaw: Math.PI / 2, pitch: Math.atan(slope) } as const;
    const state = play(start, { command: 'submit', at: 0, intent }, { command: 'advance', at: 300 });
    const hits = state.publicEvents.filter(e => e.type === 'attacked');
    expect(hits.map(e => [e.targetId, e.damage, e.attenuated])).toEqual([['near', 11, undefined], ['far', 10, true]]);
  }
});

it('범위 안 두 몸체는 같은 폭발 중심까지의 감쇠를 한 번만 받고 화상 틱은 보존한다', () => {
  const game = room('pyromancer', 'inferno_blast');
  const blast = (rules: 41 | 42) => play(createExperimentalClock(game, rules), {
    command: 'submit', at: 0, intent: { kind: 'cast', skillId: 'inferno_blast', target: { x: 6, y: 4 } },
  }, { command: 'advance', at: 1250 }).publicEvents;
  const events = blast(42);
  expect(events.filter(e => e.type === 'attacked' && e.attackerId === 'player')).toMatchObject([
    { damage: 13, attenuated: true }, { damage: 13, attenuated: true },
  ]);
  const ticks = events.filter(e => e.type === 'status_ticked');
  expect(ticks.length).toBeGreaterThanOrEqual(2);
  expect(ticks).toEqual(blast(41).filter(e => e.type === 'status_ticked'));
});

it('사수 없이 진행 중인 화살은 이동과 저장 복원 뒤에도 원점부터 비행한 거리로 감쇠한다', () => {
  const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'warrior'), pack);
  const { x, y } = start.game.player.pos;
  const floor = getCurrentFloorState(start.game);
  const cleared = createExperimentalClock({ ...start.game, floors: [{ ...floor, enemies: [] }] });
  const arrow = { ...makeEnemy('gone', x, y - 6), rangedDamage: 24 };
  const fired = launchBolt(cleared, arrow, Math.PI, 0);
  const pending = play(fired, { command: 'advance', at: 500 });
  const saved = decodeAdventure(encodeAdventure(pending), pack);
  if (!saved) throw new Error('비행 중 화살 복원 실패');
  const after = play(saved.state, { command: 'resume', at: 500 }, { command: 'advance', at: 1100 });
  expect(after.publicEvents).toEqual(play(fired, { command: 'advance', at: 1100 }).publicEvents);
  expect(after.publicEvents).toContainEqual(expect.objectContaining({
    type: 'attacked', attackerId: 'unknown', targetId: 'player', attenuated: true, damage: 18,
  }));
  const near = play(fired, { command: 'steer', yaw: 0, at: 0 }, { command: 'advance', at: 750 });
  expect(near.game.player.hp).toBe(after.game.player.hp - 1);
  expect(observeExperimentalClock(pending, pack).observation.bolts?.[0]).not.toHaveProperty('owner');
});
