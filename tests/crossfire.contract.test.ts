import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { launchBolt } from '../src/application/volley.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const court = createNewRun('court-1', pack, undefined, 'practice_02', 'warrior');
const base = startAdventure(court, pack);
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

it('안쪽 계단에서 물러나면 첫 피격 전에 척후가 사수에게 돌아서고 이후에도 다른 공격은 계속된다', () => {
  const yaw = Math.PI / 4;
  const first = play(base, { command: 'steer', at: 0, yaw }, { command: 'steer', at: 2100, yaw: null },
    { command: 'look', at: 2100, yaw: 0, pitch: -.11 }, { command: 'steer', at: 3800, yaw: Math.PI },
    { command: 'advance', at: 4380 });
  const view = observeExperimentalClock(first, pack).observation;
  const bow = 'court-goblin_archer', scout = 'court-18-15';
  expect(view.player.hp).toBe(32);
  expect(view.visibleEnemies.find(e => e.id === scout)?.retaliation?.target?.id).toBe(bow);
  expect(view.recentEvents).toContainEqual(expect.objectContaining({
    type: 'attacked', attackerId: bow, targetId: scout, damage: 3,
  }));
  const end = play(first, { command: 'steer', at: 4700, yaw: null }, { command: 'advance', at: 8000 });
  expect(end.publicEvents).toContainEqual(expect.objectContaining({
    type: 'actor_died', actorId: scout, byActorId: bow,
  }));
  expect(end.game.player.hp).toBeLessThan(32);
});

it('중정 사선에서 발사 직후 정지·복원과 분할 진행이 같은 오인 피격을 낸다', () => {
  const fired = play(startAdventure(court, pack, 47), { command: 'look', at: 0, yaw: .55, pitch: -.1 },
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

it('척후와 사수의 실제 추격·맞보복은 같은 기한에 끝나며 정지와 복원으로 연장되지 않는다', () => {
  const start = play(startAdventure(court, pack, 50), { command: 'steer', at: 0, yaw: .55 }, { command: 'steer', at: 3000, yaw: null },
    { command: 'advance', at: 6370 });
  const scout = 'court-19-15', bow = 'court-goblin_archer';
  const clash = play(start, { command: 'advance', at: 8600 });
  const positions = [start, clash].map(s => getCurrentFloorState(s.game).enemies.find(e => e.id === scout)?.pos);
  expect(positions[1]).not.toEqual(positions[0]);
  expect(clash.enemies.filter(e => e.feud).map(e => e.feud)).toEqual([
    { target: scout, until: 10170 }, { target: bow, until: 10170 },
  ]);
  const saved = decodeAdventure(encodeAdventure(clash), pack);
  if (!saved) throw new Error('맞보복 저장 실패');
  const expired = play(saved.state, { command: 'resume', at: 8600 }, { command: 'advance', at: 10170 });
  expect(expired.enemies.some(e => e.feud)).toBe(false);
  const end = play(expired, { command: 'advance', at: 13000 });
  expect(end.publicEvents).toEqual(play(start, { command: 'advance', at: 13000 }).publicEvents);
  const targets = end.publicEvents.filter(e => e.type === 'attacked' && e.attackerId === bow);
  expect(targets).toContainEqual(expect.objectContaining({ targetId: scout, isRanged: false }));
  expect(targets.at(-1)).toMatchObject({ targetId: 'player', isRanged: true });
  for (const target of [scout, 'absent']) {
    const enemies = clash.enemies.map(e => e.id === scout ? { ...e, feud: { target, until: 10170 } } : e);
    expect(decodeAdventure(encodeAdventure({ ...clash, enemies }), pack)).toBeUndefined();
  }
  expect(decodeAdventure(encodeAdventure({ ...clash, rules: 47 }), pack)).toBeUndefined();
});

it('먼저 날아온 두 발 중 첫 가해자를 기억하고 이미 준비한 방향은 그대로 둔다', () => {
  const other = makeEnemy('other', 3, 3);
  const target = { ...guard, hp: 40, maxHp: 40 };
  const game = makeOpenArena(base.game, { x: 4, y: 4 }, [target, shooter, other]);
  const aimed = play(createExperimentalClock(game), { command: 'advance', at: 600 });
  const fixed = aimed.enemies.find(e => e.id === guard.id)?.windup;
  expect(fixed).toBeTruthy();
  const hit = play(launchBolt(launchBolt(aimed, shooter, Math.PI / 2, 0), other, Math.PI, 0),
    { command: 'advance', at: 720 });
  expect(hit.enemies.find(e => e.id === guard.id)).toMatchObject({ windup: fixed, feud: { target: shooter.id } });
  const hidden = { ...hit, game: { ...hit.game, visible: hit.game.visible.map(row => row.map((v, x) => x !== 2 && v)) } };
  const view = observeExperimentalClock(hidden, pack).observation;
  expect(view.visibleEnemies.find(e => e.id === guard.id)?.retaliation?.target).toBeUndefined();
  const swing = play(hit, { command: 'submit', at: 720, intent: { kind: 'aim', attack: 'melee', yaw: -Math.PI / 2 } },
    { command: 'advance', at: 1100 });
  expect(swing.publicEvents).toContainEqual(expect.objectContaining({ type: 'attacked', attackerId: 'player', targetId: guard.id }));
  expect(swing.enemies.find(e => e.id === guard.id)?.feud).toBeUndefined();
});

it('사수가 죽은 뒤 날아온 화살은 피해만 남기고 추격을 시작하지 않는다', () => {
  const game = makeOpenArena(base.game, { x: 6, y: 4 }, [makeEnemy('guard', 4, 4, 30)]);
  const fired = launchBolt(createExperimentalClock(game), shooter, Math.PI / 2, 0);
  const hit = play(fired, { command: 'advance', at: 400 });
  expect(hit.publicEvents).toContainEqual(expect.objectContaining({ type: 'attacked', attackerId: 'unknown', damage: 9 }));
  expect(hit.enemies.some(e => e.feud)).toBe(false);
});

/** 지휘관 없이 독립적으로 배치된 궁수, 방패병, 보행 추격자가 서로의 사선을 지난다. */
function patrol(hero: string) {
  const original = createNewRun('arrows-1', pack, undefined, 'deep_campaign', hero);
  const archer = { ...makeEnemy('bow', 5, 2), kind: 'goblin_archer', rangedRange: 4, rangedDamage: 7 };
  const shield = { ...makeEnemy('shield', 5, 4, 20), kind: 'shield_bearer' };
  const arena = makeOpenArena(original, { x: 5, y: 6 },
    [archer, shield, makeEnemy('pursuer', 7, 4)], { x: 4, y: 5 });
  return createExperimentalClock({ ...arena, floors: [...arena.floors, ...original.floors.slice(1)] });
}

it.each(['warrior', 'ranger', 'pyromancer'])('%s · 일반 원정도 사선에 들어선 방패병이 화살을 가로막는다', hero => {
  const state = patrol(hero);
  const fired = play(state, { command: 'advance', at: 1350 });
  const shot = observeExperimentalClock(fired, pack).observation;
  expect(shot.bolts).toHaveLength(1);
  expect(shot.visibleEnemies.find(e => e.id === 'shield')?.warning?.impactAt).toBe(1950);
  const loaded = decodeAdventure(encodeAdventure(fired), pack);
  if (!loaded) throw new Error('보병 공격 준비 중 화살 복원 실패');
  const end = { command: 'advance', at: 2100 } as const;
  const direct = play(fired, end);
  const resumed = play(loaded.state, { command: 'resume', at: 1350 }, end);
  expect(resumed.publicEvents).toEqual(direct.publicEvents);
  const view = observeExperimentalClock(resumed, pack).observation;
  expect(view.visibleEnemies.find(e => e.id === 'shield')?.retaliation?.target?.id).toBe('bow');
  expect(direct.game.player.hp).toBeLessThan(state.game.player.hp);
  const side = play(state, { command: 'steer', at: 650, yaw: -Math.PI / 2 },
    { command: 'steer', at: 1450, yaw: null }, end);
  expect(side.game.player.hp).toBe(state.game.player.hp);
  expect(side.publicEvents).toContainEqual(expect.objectContaining({ type: 'attacked', targetId: 'pursuer', attackerId: 'bow' }));
});
