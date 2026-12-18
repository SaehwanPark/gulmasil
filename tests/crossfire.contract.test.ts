import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { launchBolt } from '../src/application/volley.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const base = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'warrior'), pack);
const shooter = { ...makeEnemy('archer', 2, 4), rangedDamage: 9 };
const guard = makeEnemy('guard', 3, 4, 7);

/** 실제 입력과 같은 시계로 발사 후 명중·복원·재개를 비교한다. */
function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([
  { rules: 46, y: 4, rise: 0, wall: false, hits: ['player'] },
  { rules: 47, y: 4, rise: 0, wall: false, hits: ['guard'] },
  { rules: 47, y: 5, rise: 0, wall: false, hits: ['player'] },
  { rules: 47, y: 4, rise: -2, wall: false, hits: ['player'] },
  { rules: 47, y: 4, rise: 0, wall: true, hits: [] },
] as const)('규칙 $rules · 행 $y · 높이 $rise · 벽 $wall 에서 먼저 닿는 하나만 맞힌다', ({ rules, y, rise, wall, hits }) => {
  const game = makeOpenArena(base.game, { x: 5, y: 4 }, [shooter, { ...guard, pos: { x: 4, y } }],
    wall ? { x: 3, y: 4 } : undefined);
  const floor = getCurrentFloorState(game);
  const ground = floor.map.tiles.map(row => row.map((_, x) => ({
    level: x === 4 ? rise : 0, riseX: 0, riseY: 0, ceiling: null,
  })));
  const state = createExperimentalClock({ ...game, floors: [{ ...floor, map: { ...floor.map, ground } }] }, rules);
  const end = play(launchBolt(state, shooter, Math.PI / 2, 0), { command: 'advance', at: 500 });
  expect(end.publicEvents.filter(e => e.type === 'attacked').map(e => e.targetId)).toEqual(hits);
});

it('사망한 사수의 두 발은 순서대로 한 번 처치하고 다음 발은 빈 자리를 통과한다', () => {
  const game = makeOpenArena(base.game, { x: 5, y: 4 }, [guard]);
  const weapon = game.player.equippedWeapon;
  if (!weapon) throw new Error('시작 무기 누락');
  const start = createExperimentalClock({ ...game, player: { ...game.player, hp: 10,
    equippedWeapon: { ...weapon, onKillHealHp: 10 } } });
  const first = launchBolt(start, shooter, Math.PI / 2, 0);
  const second = launchBolt(first, shooter, Math.PI / 2, 0);
  const end = play(second, { command: 'advance', at: 500 });
  expect(end.publicEvents.filter(e => e.type === 'attacked')).toMatchObject([
    { attackerId: 'unknown', targetId: guard.id, targetHpAfter: 0 },
    { attackerId: 'unknown', targetId: 'player' },
  ]);
  expect(end.publicEvents.filter(e => e.type === 'actor_died')).toMatchObject([{ byActorId: 'unknown' }]);
  expect(end.game.player.hp).toBeLessThan(10);
  expect(end.game.player.xp).toBe(10);
  expect(end.enemies).toHaveLength(0);
  expect(end.enemyTimers).toHaveLength(0);
  expect(JSON.stringify(end.publicEvents)).not.toContain(shooter.id);
});

it('중정 사선에서 발사 직후 정지·복원과 분할 진행이 같은 오인 피격을 낸다', () => {
  const fired = play({ ...base, rules: 47 }, { command: 'look', at: 0, yaw: .55, pitch: -.1 },
    { command: 'steer', at: 0, yaw: .55 }, { command: 'steer', at: 3000, yaw: null },
    { command: 'advance', at: 5900 });
  expect(fired.bolts).toHaveLength(1);
  const saved = decodeAdventure(encodeAdventure(fired), pack);
  if (!saved) throw new Error('비행 중 저장 복원 실패');
  const frozen = saved.state;
  expect(replayClock(frozen, [{ command: 'advance', at: 6900 }], pack)).toMatchObject({ ok: false, reason: 'clock_stopped' });
  expect(frozen.timeMs).toBe(5900);
  const end = { command: 'advance', at: 13500 } as const;
  const resumed = play(frozen, { command: 'resume', at: 5900 }, { command: 'advance', at: 6171 }, end);
  const direct = play(fired, end);
  expect(resumed.publicEvents).toEqual(direct.publicEvents);
  expect(resumed.game.player).toEqual(direct.game.player);
  expect(direct.publicEvents).toContainEqual(expect.objectContaining({
    type: 'actor_died', actorId: 'court-19-15', byActorId: 'court-goblin_archer',
  }));
});

it('수호자를 유도 처치하면 소환수만 정리하고 마력원으로 가는 문을 연다', () => {
  const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_10', 'warrior'), pack);
  const floor = getCurrentFloorState(start.game);
  const boss = floor.enemies.find(e => e.stature === 'heart');
  if (!boss) throw new Error('심장 수호자 누락');
  const { x, y } = boss.pos;
  const minion = { ...guard, isSummoned: true, pos: { x, y: y + 3 } };
  const enemies = [...floor.enemies.map(e => e === boss ? { ...boss, hp: 1 } : e), minion];
  const setup = createExperimentalClock({ ...start.game, floors: [{ ...floor, enemies }] });
  const fired = launchBolt(setup, { ...minion, rangedDamage: 50 }, 0, 0);
  const end = play(fired, { command: 'advance', at: 500 });
  const opened = getCurrentFloorState(end.game);
  expect(opened.enemies.map(e => e.id)).toEqual(floor.enemies.filter(e => e !== boss).map(e => e.id).sort());
  expect(opened.relicPos).toBeDefined();
  expect(end.game.relicCollected).toBeFalsy();
  expect(opened.gateBossId).toBeUndefined();
  expect(end.game.eventLog.filter(e => e.type === 'actor_died' && e.actorId === boss.id)).toHaveLength(1);
});
