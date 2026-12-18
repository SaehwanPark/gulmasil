import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { createExperimentalClock } from '../src/application/experimentalClock.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { swordDoor, swordTraces } from '../tools/stroll/masters.ts';
import { advance, checkRestores, enter, pack, play, view } from './fixtures/masters.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const prison = (hero = 'warrior') => enter('practice_03', hero);
const ready = () => play(prison(), ...swordDoor);

it('이전 입력은 벽 앞에 멈추고 새 감옥은 전편·연습의 같은 남쪽 보급실을 연다', () => {
  const old = openClockSession({
    schema: 1, mode: 'adventure', version: '2.93.0', contentVersion: pack.version, scenarioId: 'practice_03',
    classId: 'warrior', seed: 'duel-1', inputs: swordDoor, timeMs: 5700,
  }, pack, false);
  if (!old) throw new Error('이전 입력 복원 실패');
  expect(old.state.rules).toBe(52);
  expect(view(old.state).position.y).toBeLessThan(48.5);
  expect(getCurrentFloorState(old.state.game).enemies.some(e => e.form === 'duelist')).toBe(false);
  const group = enter('hell_stroll').game.floors[2];
  const practice = getCurrentFloorState(prison().game);
  expect(group?.enemies.find(e => e.form === 'duelist')).toEqual(practice.enemies.find(e => e.form === 'duelist'));
  expect(group?.map.tiles).toEqual(practice.map.tiles);
});

it.each(['warrior', 'ranger', 'pyromancer'])('%s는 한 번의 후퇴로는 맞고 횡보 뒤 종점을 겨누면 기본 공격으로 처치한다', hero => {
  const start = prison(hero);
  const traces = swordTraces(hero);
  for (const inputs of [traces.still, traces.retreat]) {
    const end = play(start, ...inputs);
    expect(end.publicEvents.filter(e => e.type === 'attacked' && e.attackerId === 'prison_duelist')).toHaveLength(1);
    expect(view(end).player.hp).toBeLessThan(view(start).player.hp);
  }
  const victory = play(start, ...traces.counter);
  expect(view(victory).player.hp).toBe(view(start).player.hp);
  expect(victory.publicEvents).toContainEqual(expect.objectContaining({ type: 'actor_died', actorId: 'prison_duelist', byActorId: 'player' }));
});

it('손잡이를 잡은 뒤 옆 경계 10ms 차이로 예고와 피해가 함께 갈리고 지나가며 한 번만 벤다', () => {
  const start = ready();
  const enemy = view(start).visibleEnemies[0];
  expect(enemy).toMatchObject({ form: 'duelist', warning: { danger: true, impactAt: 6460, yaw: 0 } });
  expect(enemy?.warning).not.toHaveProperty('draw');
  for (const [stop, danger] of [[6190, true], [6200, false]] as const) {
    const shifted = play(start, { command: 'steer', at: 6000, yaw: Math.PI / 2 }, { command: 'steer', at: stop, yaw: null });
    expect(view(shifted).visibleEnemies[0]?.warning).toMatchObject({ danger, yaw: 0 });
    const result = advance(shifted, 7000);
    expect(view(result).visibleEnemies[0]).toMatchObject({ pos: { x: 41, y: 50 }, recovering: true, openingUntil: 9130 });
    expect(view(result).player.hp).toBe(danger ? 22 : 32);
    if (danger) checkRestores(shifted, [6300, 6560, 7100], 9500);
  }
  const mid = advance(start, 6500);
  const broken = { ...mid, enemies: mid.enemies.map(e => e.windup?.draw ? {
    ...e, windup: { ...e.windup, draw: { ...e.windup.draw, step: 17 } },
  } : e) };
  expect(decodeAdventure(encodeAdventure(broken), pack)).toBeUndefined();
});

it.each(['wall', 'corner', 'body', 'drop'])('발도가 %s 앞에서 정지하고 납도하며 빈칸으로의 회피를 보존한다', obstacle => {
  const base = prison().game;
  const actor = getCurrentFloorState(base).enemies.find(e => e.form === 'duelist');
  if (!actor) throw new Error('검사 배치 누락');
  const corner = obstacle === 'corner';
  const player = corner ? { x: 6, y: 4 } : { x: 5, y: 3 };
  const other = obstacle === 'body' ? [{ ...makeEnemy('block', 5, 2), fovRadius: 0 }] : [];
  const game = makeOpenArena(base, player, [{ ...actor, pos: { x: corner ? 4 : 5, y: 6 } }, ...other],
    corner ? { x: 6, y: 3 } : obstacle === 'wall' ? { x: 5, y: 2 } : undefined);
  const floors = game.floors.map(f => ({ ...f, map: { ...f.map,
    ground: f.map.tiles.map((row, y) => row.map(() => ({
      level: obstacle === 'drop' && y <= 2 ? -1 : 0, riseX: 0, riseY: 0, ceiling: null,
    }))),
  } }));
  const before = advance(createExperimentalClock({ ...game, floors }), 900);
  expect(view(before).visibleEnemies.find(e => e.form === 'duelist')?.warning?.danger).toBe(true);
  const end = play(before, { command: 'steer', at: 900, yaw: Math.PI / 2 }, { command: 'steer', at: 1230, yaw: null },
    { command: 'advance', at: 1700 });
  expect(view(end).visibleEnemies.find(e => e.form === 'duelist')).toMatchObject({ pos: player, recovering: true });
  expect(view(end).player.hp).toBe(game.player.hp);
});
