import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { execFileSync, spawnSync } from 'node:child_process';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  advanceExperimentalClock,
  queueClockIntent,
  cancelClockIntent,
  createExperimentalClock,
  claimExperimentalReward,
  observeExperimentalClock,
  setExperimentalPaused,
  submitExperimentalMelee,
  submitExperimentalMove,
} from '../src/application/experimentalClock.ts';
import { applyPlayerAction, createNewRun, getCurrentFloorState } from '../src/engine/index.ts';

const content = getNodeContentPack();

function arena() {
  const state = createNewRun('v2-clock-arena', content, 1, 'crypt_relic', 'warrior');
  const floor = getCurrentFloorState(state);
  const template = floor.enemies[0];
  if (!template) throw new Error('조우에 적이 필요합니다');
  const tiles = floor.map.tiles.map((row) => [...row]);
  for (let y = 3; y <= 8; y += 1) {
    const row = tiles[y];
    if (!row) throw new Error('조우 공간이 필요합니다');
    for (let x = 3; x <= 8; x += 1) row[x] = 'floor';
  }
  return {
    ...state,
    player: { ...state.player, pos: { x: 5, y: 5 }, hp: 100, maxHp: 100, baseMaxHp: 100 },
    floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [
      { ...template, id: 'a', kind: 'skeleton', pos: { x: 5, y: 6 }, attack: 5, fovRadius: 8, statuses: [], cooldowns: {} },
    ] }],
  };
}

function advance(state: ReturnType<typeof createExperimentalClock>, target: number) {
  const result = advanceExperimentalClock(state, target, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('실험용 독립 가상 시계', () => {
  it('기본 캠페인 규칙 2는 첫 공격과 이동은 그대로 두고 두 번째 직접 공격만 늦춘다', () => {
    const base = arena();
    const clock = createExperimentalClock({ ...base, scenarioId: 'deep_campaign',
      floors: base.floors.map(f => ({ ...f, enemies: f.enemies.map(e => ({ ...e, rangedRange: 0 })) })),
    });
    const hits = (state: typeof clock, at: number) => advance(state, at).publicEvents.filter(event =>
      event.type === 'attacked' && event.targetId === 'player').length;
    expect(hits(clock, 800)).toBe(1);
    expect(hits({ ...clock, rules: 1 }, 1400)).toBe(2);
    expect(hits(clock, 2599)).toBe(1);
    expect(hits(clock, 2600)).toBe(2);
    const retreat = submitExperimentalMove(clock, 'n', content);
    if (!retreat.ok) throw new Error(retreat.reason);
    expect(hits(retreat.state, 800)).toBe(0);
    expect(hits(retreat.state, 1400)).toBe(1);
  });

  it('회복 마지막 150ms에 한 건만 예약하고 취소하면 원래 회복과 RNG를 유지한다', () => {
    const move = submitExperimentalMove(createExperimentalClock(arena()), 'e', content);
    if (!move.ok) throw new Error(move.reason);
    const intent = { kind: 'move', dir: 'w' } as const;
    expect(queueClockIntent(advance(move.state, 149), intent, content).ok).toBe(false);
    const ready = advance(move.state, 150);
    const queued = queueClockIntent(ready, intent, content);
    if (!queued.ok) throw new Error(queued.reason);
    expect(queueClockIntent(queued.state, intent, content)).toEqual({ ok: false, reason: 'busy' });
    expect(cancelClockIntent(queued.state)).toEqual(ready);
    expect(advance(queued.state, 399).game.player.pos.x).toBe(6);
    expect(advance(queued.state, 400).game.player.pos.x).toBe(5);
  });

  it('정지 중 예약한 근접 대상이 사라지면 대체 공격과 비용이 없다', () => {
    const base = arena();
    const game = { ...base, visible: base.visible.map((row) => row.map(() => true)) };
    const paused = setExperimentalPaused(createExperimentalClock(game), true);
    const queued = queueClockIntent(paused, { kind: 'melee', targetId: 'a' }, content);
    if (!queued.ok) throw new Error(queued.reason);
    expect(advance(queued.state, 500)).toEqual(queued.state);
    const floor = getCurrentFloorState(game);
    const replaced = { ...game, floors: [{ ...floor, enemies: floor.enemies.map((enemy) => ({ ...enemy, id: 'b' })) }] };
    const resumed = advance({ ...queued.state, game: replaced, paused: false }, 200);
    expect(resumed.game).toEqual(replaced);
    expect(resumed.queued).toBeUndefined();
    expect(resumed.playerReadyAt).toBe(0);
  });

  it('같은 시각의 정지·예약·재개와 회복 입력은 30/60/144 FPS에서 일괄 재생과 일치한다', () => {
    const initial = createExperimentalClock(arena());
    const inputs = clockTrace.parse([
      { at: 0, command: 'pause' },
      { at: 0, command: 'queue', intent: { kind: 'move', dir: 'e' } },
      { at: 0, command: 'resume' },
      { at: 180, command: 'queue', intent: { kind: 'move', dir: 'w' } },
      { at: 900, command: 'steer', yaw: Math.PI / 2 },
      { at: 970, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: 0 } },
      { at: 1080, command: 'steer', yaw: null },
    ]);
    const replay = replayClock(initial, inputs, content);
    if (!replay.ok) throw new Error(replay.reason);
    const whole = advance(replay.state, 1800);
    expect(whole.game.turn).toBe(4); // 예약 이동 두 번, 연속 이동 중 칸 진입, 방향 공격
    for (const fps of [30, 60, 144]) {
      let state = initial;
      let frame = 1;
      for (const input of inputs) {
        while (Math.floor(frame * 1000 / fps) < input.at) state = advance(state, Math.floor(frame++ * 1000 / fps));
        const result = replayClock(state, [input], content);
        if (!result.ok) throw new Error(result.reason);
        state = result.state;
      }
      while (Math.floor(frame * 1000 / fps) < 1800) state = advance(state, Math.floor(frame++ * 1000 / fps));
      expect(advance(state, 1800)).toEqual(whole);
    }
    expect(replayClock(initial, [{ at: 0, command: 'pause' }, { at: 1, command: 'resume' }], content))
      .toEqual({ ok: false, index: 1, reason: 'clock_stopped' });
  });

  it('CLI는 시각이 붙은 왕복 이동을 재생한다', () => {
    const trace = [{ at: 0, command: 'submit', intent: { kind: 'move', dir: 'e' } },
      { at: 160, command: 'queue', intent: { kind: 'move', dir: 'w' } }];
    const output = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
      '--seed', 'v2-clock-cli', '--trace', JSON.stringify(trace), '--advance', '400'], { encoding: 'utf8' });
    expect(JSON.parse(output)).toMatchObject({ timeMs: 400, observation: { turn: 2, player: { pos: { x: 20, y: 14 } } } });
  });

  it('상태 피해와 자원·쿨다운은 이동 횟수가 아니라 경과 시간으로 진행된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const game = {
      ...base,
      player: { ...base.player, stamina: 0, mana: 0, cooldowns: { shield_bash: 2 },
        statuses: [{ statusId: 'burning', remainingTurns: 2 }] },
      floors: [{ ...floor, enemies: [] }],
    };
    const initial = createExperimentalClock(game);
    const idle = advance(initial, 1200);
    const first = submitExperimentalMove(initial, 'e', content);
    if (!first.ok) throw new Error('첫 이동이 필요합니다');
    const ready = advance(first.state, 300);
    const second = submitExperimentalMove(ready, 'w', content);
    if (!second.ok) throw new Error('두 번째 이동이 필요합니다');
    const moved = advance(second.state, 1200);
    expect(idle.game.player.hp).toBe(94);
    expect(idle.game.player.statuses).toEqual([]);
    expect(idle.game.player.cooldowns).toEqual({});
    expect(idle.game.player.stamina).toBe(2);
    expect(idle.game.player.mana).toBe(2);
    expect(moved.game.player.hp).toBe(idle.game.player.hp);
    expect(moved.game.player.statuses).toEqual(idle.game.player.statuses);
    expect(moved.game.player.cooldowns).toEqual(idle.game.player.cooldowns);
    expect(moved.game.player.stamina).toBe(idle.game.player.stamina);
    expect(moved.game.rng).toEqual(idle.game.rng);
    expect(moved.game.turn).toBe(2);
    expect(idle.game.turn).toBe(0);
    for (const frameMs of [7, 16, 33]) {
      let split = initial;
      for (let time = frameMs; time < 1200; time += frameMs) split = advance(split, time);
      expect(advance(split, 1200)).toEqual(idle);
    }
  });

  it('균사 여왕 재생은 행동과 예고에 독립적이고 화상이 만료된 틱부터 허용된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{ ...enemy, kind: 'fungal_queen',
      isBoss: true, bossPhase: 2, hp: 20, maxHp: 40,
      statuses: [{ statusId: 'burning', remainingTurns: 2 }] }] }] };
    const initial = createExperimentalClock(game);
    const slow = { ...initial, enemies: [{ id: 'a', phase: 'ready' as const, at: 5000 }] };
    expect(getCurrentFloorState(advance(slow, 600).game).enemies[0]?.hp).toBe(17);
    expect(getCurrentFloorState(advance(slow, 1200).game).enemies[0]?.hp).toBe(16);
    const delayed = advance(slow, 1800);
    const fast = advance(initial, 1800);
    expect(getCurrentFloorState(delayed.game).enemies[0]?.hp).toBe(18);
    expect(getCurrentFloorState(fast.game).enemies[0]?.hp).toBe(18);
    let split: ReturnType<typeof createExperimentalClock> = slow;
    for (let time = 17; time < 1800; time += 17) split = advance(split, time);
    expect(advance(split, 1800)).toEqual(delayed);
    const paused = setExperimentalPaused(advance(slow, 500), true);
    expect(advance(paused, 1800)).toEqual(paused);
  });

  it('균사 여왕의 재생 시계는 2페이즈 진입 시점부터 시작된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{ ...enemy, kind: 'fungal_queen',
      isBoss: true, bossPhase: 1, hp: 20, maxHp: 40 }] }] };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'impact' as const, at: 200 }] };
    const phase = advance(initial, 200);
    expect(getCurrentFloorState(phase.game).enemies[0]?.bossPhase).toBe(2);
    expect(phase.enemyTimers[0]?.queenRegenAt).toBe(800);
    expect(getCurrentFloorState(advance(phase, 799).game).enemies[0]?.hp).toBe(20);
    expect(getCurrentFloorState(advance(phase, 800).game).enemies[0]?.hp).toBe(22);
  });

  it('숨은 보스의 재생과 면역 타이머는 공개 관찰을 바꾸지 않는다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const hidden = { ...base, visible: base.visible.map((row) => row.map(() => false)),
      floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden', kind: 'fungal_queen',
        isBoss: true, bossPhase: 2, hp: 20, maxHp: 40, stunCooldown: 2 }] }] };
    const alternate = { ...hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'other',
      kind: 'skeleton', hp: 20, maxHp: 40 }] }] };
    const first = createExperimentalClock(hidden);
    const second = createExperimentalClock(alternate);
    expect(observeExperimentalClock(advance(first, 600), content))
      .toEqual(observeExperimentalClock(advance(second, 600), content));
  });

  it('보스 기절 면역은 행동 횟수가 아니라 부여 시점부터 1200ms 유지된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{ ...enemy, kind: 'abyss_warden',
      isBoss: true, bossPhase: 1, hp: 100, maxHp: 100,
      statuses: [{ statusId: 'stunned', remainingTurns: 3 }] }] }] };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'impact' as const, at: 200 }] };
    const blocked = advance(initial, 200);
    expect(getCurrentFloorState(blocked.game).enemies[0]?.stunCooldown).toBe(2);
    expect(blocked.enemyTimers[0]?.stunImmunityAt).toBe(800);
    const slow = { ...blocked, enemies: [{ id: 'a', phase: 'ready' as const, at: 5000 }] };
    expect(getCurrentFloorState(advance(blocked, 799).game).enemies[0]?.stunCooldown).toBe(2);
    expect(getCurrentFloorState(advance(blocked, 800).game).enemies[0]?.stunCooldown).toBe(1);
    expect(getCurrentFloorState(advance(slow, 1399).game).enemies[0]?.stunCooldown).toBe(1);
    expect(getCurrentFloorState(advance(blocked, 1400).game).enemies[0]?.stunCooldown).toBe(0);
    expect(getCurrentFloorState(advance(slow, 1400).game).enemies[0]?.stunCooldown).toBe(0);
  });

  it('보스는 면역 중 기절을 무시하고 만료 후 다시 기절한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const weapon = { id: 'stun-sword', defId: 'iron_sword', name: '검', kind: 'weapon' as const,
      rarity: 'rare' as const, description: '', onHitStatusId: 'stunned', onHitStatusDuration: 3, onHitStatusChance: 1 };
    const game = { ...base, player: { ...base.player, equippedWeapon: weapon },
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{ ...enemy, isBoss: true, bossPhase: 1,
        hp: 100, maxHp: 100, defense: 0, stunCooldown: 2 }] }] };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'impact' as const, at: 300 }] };
    const first = submitExperimentalMelee(initial, 'a', content);
    if (!first.ok) throw new Error('첫 공격이 필요합니다');
    const immune = advance(first.state, 300);
    expect(immune.game.player.hp).toBeLessThan(100);
    expect(getCurrentFloorState(immune.game).enemies[0]?.statuses).toEqual([]);
    const quiet = { ...immune, enemies: [{ id: 'a', phase: 'ready' as const, at: 5000 }] };
    const expired = advance(quiet, 1200);
    expect(getCurrentFloorState(expired.game).enemies[0]?.stunCooldown).toBe(0);
    const second = submitExperimentalMelee(expired, 'a', content);
    if (!second.ok) throw new Error('두 번째 공격이 필요합니다');
    const scheduled = { ...second.state, enemies: [{ id: 'a', phase: 'impact' as const, at: 1500 }] };
    const stunned = advance(scheduled, 1500);
    expect(stunned.game.player.hp).toBe(immune.game.player.hp);
    expect(getCurrentFloorState(stunned.game).enemies[0]?.stunCooldown).toBe(2);
    expect(stunned.game.eventLog.some((event) => event.type === 'actor_stunned' && event.actorId === 'a')).toBe(true);
  });

  it('실제 적 행동으로 시작한 예고는 시작 시각부터 대응 시간을 제공한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{ ...enemy, kind: 'abyss_warden', isBoss: true, bossPhase: 1,
        rangedRange: 4, hp: 100, maxHp: 100 }] }] };
    const started = advance(createExperimentalClock(game), 800);
    const telegraph = getCurrentFloorState(started.game).enemies[0]?.pendingTelegraph;
    if (!telegraph) throw new Error('예고가 필요합니다');
    expect(started.game.eventLog.some((event) => event.type === 'telegraph_started')).toBe(true);
    const due = 800 + telegraph.turnsRemaining * 600;
    expect(observeExperimentalClock(started, content).observation.visibleTelegraphs[0]?.earliestImpactAt).toBe(due);
    expect(advance(started, due - 1).game.eventLog.some((event) => event.type === 'telegraph_executed')).toBe(false);
    expect(advance(started, due).game.eventLog.some((event) => event.type === 'telegraph_executed')).toBe(true);
  });

  it.each([1, 2])('예고 %i단위는 적 행동 빈도와 분할 전진에 무관하게 시간을 보장한다', (duration) => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{ ...enemy, kind: 'abyss_warden', isBoss: true,
        pendingTelegraph: { targetPos: base.player.pos, radius: duration === 2 ? 2 : 0,
          damage: 20, label: '예고', turnsRemaining: duration } }] }] };
    const initial = createExperimentalClock(game);
    const slow = { ...initial, enemies: [{ id: 'a', phase: 'ready' as const, at: 5000 }] };
    const due = duration * 600;
    expect(observeExperimentalClock(initial, content).observation.visibleTelegraphs[0]?.earliestImpactAt).toBe(due);
    expect(advance(initial, due - 1).game.player.hp).toBe(100);
    const fast = advance(initial, due);
    const delayed = advance(slow, due);
    expect(fast.game.player.hp).toBeLessThan(100);
    expect(delayed.game.player.hp).toBe(fast.game.player.hp);
    expect(fast.game.eventLog.filter((event) => event.type === 'telegraph_executed')).toHaveLength(1);
    expect(fast.enemies[0]).toEqual({ id: 'a', phase: 'ready', at: due + 400 });
    let split: ReturnType<typeof createExperimentalClock> = slow;
    for (let time = 17; time < due; time += 17) split = advance(split, time);
    expect(advance(split, due)).toEqual(delayed);
  });

  it('예고와 같은 시각의 이동은 먼저 확정되고 정지는 예고를 동결한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{ ...enemy,
      pendingTelegraph: { targetPos: base.player.pos, radius: 0, damage: 20, label: '예고', turnsRemaining: 1 },
    }] }] };
    const initial = createExperimentalClock(game);
    const paused = setExperimentalPaused(advance(initial, 500), true);
    expect(advance(paused, 1000)).toEqual(paused);
    const move = submitExperimentalMove(setExperimentalPaused(paused, false), 'e', content);
    if (!move.ok) throw new Error('회피 이동이 필요합니다');
    const escaped = advance(move.state, 600);
    expect(escaped.game.player.pos).toEqual({ x: 6, y: 5 });
    expect(escaped.game.player.hp).toBe(100);
    expect(escaped.game.eventLog).toContainEqual(expect.objectContaining({ type: 'telegraph_executed', damage: 0 }));
  });

  it('기절은 적 예고를 지연시키고 상태 피해 사망은 예고를 취소한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const telegraph = { targetPos: base.player.pos, radius: 0, damage: 20, label: '예고', turnsRemaining: 1 };
    const stunned = { ...base, floors: [{ ...floor, enemies: [{ ...enemy,
      pendingTelegraph: telegraph, statuses: [{ statusId: 'stunned', remainingTurns: 2 }],
    }] }] };
    const blocked = advance(createExperimentalClock(stunned), 600);
    expect(blocked.game.player.hp).toBe(100);
    expect(blocked.enemyTimers[0]?.telegraphAt).toBe(1200);
    expect(advance(blocked, 1200).game.player.hp).toBeLessThan(100);
    const doomed = { ...base, floors: [{ ...floor, enemies: [{ ...enemy, hp: 1,
      pendingTelegraph: telegraph, statuses: [{ statusId: 'burning', remainingTurns: 1 }],
    }] }] };
    const dead = advance(createExperimentalClock(doomed), 600);
    expect(dead.game.player.hp).toBe(100);
    expect(dead.game.eventLog.some((event) => event.type === 'telegraph_executed')).toBe(false);
    expect(dead.enemyTimers).toEqual([]);
  });

  it('보이지 않는 적의 예고 일정은 공개 관찰에 나타나지 않는다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const hidden = { ...base, visible: base.visible.map((row) => row.map(() => false)),
      floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden',
        pendingTelegraph: { targetPos: base.player.pos, radius: 0, damage: 20, label: '예고', turnsRemaining: 2 },
      }] }] };
    const observation = observeExperimentalClock(advance(createExperimentalClock(hidden), 600), content);
    expect(observation.observation.visibleTelegraphs).toEqual([]);
    expect(JSON.stringify(observation)).not.toContain('hidden');
  });

  it('적 상태와 재생 및 쿨다운은 적의 행동 빈도와 무관하게 진행된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{
      ...enemy, hp: 20, maxHp: 30, eliteTrait: 'regenerating' as const,
      statuses: [{ statusId: 'burning', remainingTurns: 2 }], cooldowns: { example: 2 },
    }] }] };
    const initial = createExperimentalClock(game);
    const slow = { ...initial, enemies: [{ id: 'a', phase: 'ready' as const, at: 5000 }] };
    const fastResult = advance(initial, 1200);
    const slowResult = advance(slow, 1200);
    const fastEnemy = getCurrentFloorState(fastResult.game).enemies[0];
    const slowEnemy = getCurrentFloorState(slowResult.game).enemies[0];
    expect(fastEnemy?.hp).toBe(16);
    expect(slowEnemy?.hp).toBe(16);
    expect(fastEnemy?.statuses).toEqual([]);
    expect(slowEnemy?.statuses).toEqual([]);
    expect(fastEnemy?.cooldowns).toEqual({});
    expect(slowEnemy?.cooldowns).toEqual({});
    const paused = setExperimentalPaused(slow, true);
    expect(advance(paused, 1200)).toEqual(paused);
    let split: ReturnType<typeof createExperimentalClock> = slow;
    for (let time = 17; time < 1200; time += 17) split = advance(split, time);
    expect(advance(split, 1200)).toEqual(slowResult);
  });

  it('적 기절은 시간 틱으로 만료될 때까지 행동을 막는다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{
      ...enemy, statuses: [{ statusId: 'stunned', remainingTurns: 2 }],
    }] }] };
    const initial = createExperimentalClock(game);
    const blocked = advance(initial, 800);
    expect(blocked.game.player.hp).toBe(100);
    expect(getCurrentFloorState(blocked.game).enemies[0]?.statuses[0]?.remainingTurns).toBe(1);
    const resumed = advance(blocked, 1400);
    expect(getCurrentFloorState(resumed.game).enemies[0]?.statuses).toEqual([]);
    expect(resumed.game.player.hp).toBeLessThan(100);
  });

  it('적 상태 재적용은 해당 효과의 다음 틱을 다시 예약한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const weapon = { id: 'test-sword', defId: 'iron_sword', name: '검', kind: 'weapon' as const,
      rarity: 'rare' as const, description: '', onHitStatusId: 'burning', onHitStatusDuration: 3, onHitStatusChance: 1 };
    const game = { ...base, player: { ...base.player, equippedWeapon: weapon },
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{ ...enemy, hp: 100, maxHp: 100, defense: 0 }] }] };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'ready' as const, at: 5000 }] };
    const first = submitExperimentalMelee(initial, 'a', content);
    if (!first.ok) throw new Error('공격이 필요합니다');
    const applied = advance(first.state, 200);
    expect(applied.enemyTimers[0]?.statusTicks).toEqual([{ id: 'burning', at: 800 }]);
    const second = submitExperimentalMelee(advance(applied, 600), 'a', content);
    if (!second.ok) throw new Error('두 번째 공격이 필요합니다');
    const refreshed = advance(second.state, 800);
    expect(refreshed.enemyTimers[0]?.statusTicks).toEqual([{ id: 'burning', at: 1400 }]);
    expect(getCurrentFloorState(advance(refreshed, 1399).game).enemies[0]?.statuses[0]?.remainingTurns).toBe(3);
    expect(getCurrentFloorState(advance(refreshed, 1400).game).enemies[0]?.statuses[0]?.remainingTurns).toBe(2);
  });

  it('같은 시각의 적 상태 사망은 예약 공격보다 우선하고 보상 선택에서 시간을 멈춘다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = { ...base, floors: [{ ...floor, enemies: [{
      ...enemy, id: 'boss', kind: 'abyss_warden', isBoss: true, hp: 1,
      eliteTrait: undefined, statuses: [{ statusId: 'burning', remainingTurns: 1 }],
    }] }] };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'boss', phase: 'impact' as const, at: 600 }] };
    const result = advance(initial, 1000);
    expect(result.timeMs).toBe(600);
    expect(result.game.pendingBossReward?.bossId).toBe('boss');
    expect(result.enemies).toEqual([]);
    expect(result.enemyTimers).toEqual([]);
    expect(result.game.eventLog.some((event) => event.type === 'attacked' && event.attackerId === 'boss')).toBe(false);
    expect(advance(result, 1000)).toEqual(result);
  });

  it('상태 재적용은 해당 시각부터 다음 피해를 다시 예약한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) =>
      y === 5 && (x === 5 || x === 6) ? 'fire_trap' : tile,
    ));
    const initial = createExperimentalClock({ ...base, floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [] }] });
    const first = submitExperimentalMove(initial, 'e', content);
    if (!first.ok) throw new Error('첫 이동이 필요합니다');
    const ready = advance(first.state, 300);
    const second = submitExperimentalMove(ready, 'w', content);
    if (!second.ok) throw new Error('두 번째 이동이 필요합니다');
    const refreshed = advance(second.state, 400);
    expect(refreshed.statusTicks).toEqual([{ id: 'burning', at: 1000 }]);
    const before = advance(refreshed, 999);
    expect(before.game.player.hp).toBe(90);
    expect(before.game.player.statuses[0]?.remainingTurns).toBe(2);
    const after = advance(before, 1000);
    expect(after.game.player.hp).toBe(87);
    expect(after.game.player.statuses[0]?.remainingTurns).toBe(1);
  });

  it('서로 다른 시각에 적용된 상태는 각자 첫 틱을 기다린다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) => {
      if (y === 5 && x === 6) return 'fire_trap';
      if (y === 5 && x === 5) return 'poison_cloud';
      return tile;
    }));
    const initial = createExperimentalClock({ ...base, floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [] }] });
    const first = submitExperimentalMove(initial, 'e', content);
    if (!first.ok) throw new Error('첫 이동이 필요합니다');
    const second = submitExperimentalMove(advance(first.state, 300), 'w', content);
    if (!second.ok) throw new Error('두 번째 이동이 필요합니다');
    const applied = advance(second.state, 400);
    expect(applied.statusTicks).toEqual([{ id: 'burning', at: 700 }, { id: 'poisoned', at: 1000 }]);
    const burn = advance(applied, 700);
    expect(burn.game.player.statuses.map((status) => [status.statusId, status.remainingTurns]))
      .toEqual([['burning', 1], ['poisoned', 3]]);
    const poison = advance(burn, 1000);
    expect(poison.game.player.statuses.map((status) => [status.statusId, status.remainingTurns]))
      .toEqual([['burning', 1], ['poisoned', 2]]);
    expect(poison.game.player.hp).toBeLessThan(burn.game.player.hp);
  });

  it('기절은 적용 후 600ms 동안 유지되며 정지 중에는 시간이 흐르지 않는다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) =>
      y === 5 && x === 6 ? 'spike_trap' : tile,
    ));
    const initial = createExperimentalClock({ ...base, floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [] }] });
    const move = submitExperimentalMove(advance(initial, 490), 'e', content);
    if (!move.ok) throw new Error('이동이 필요합니다');
    const applied = advance(move.state, 590);
    expect(applied.statusTicks).toEqual([{ id: 'stunned', at: 1190 }]);
    const paused = setExperimentalPaused(advance(applied, 600), true);
    expect(advance(paused, 1190)).toEqual(paused);
    const resumed = setExperimentalPaused(paused, false);
    const before = advance(resumed, 1189);
    expect(before.game.player.statuses[0]?.statusId).toBe('stunned');
    expect(observeExperimentalClock(before, content).observation.legalActions).toEqual([]);
    expect(submitExperimentalMove(before, 'w', content).ok).toBe(false);
    const expired = advance(before, 1190);
    expect(expired.game.player.statuses).toEqual([]);
    expect(submitExperimentalMove(expired, 'w', content).ok).toBe(true);
  });

  it('같은 시각의 치명적 상태 피해는 공격과 자원 회복보다 먼저 적용된다', () => {
    const base = arena();
    const game = {
      ...base,
      visible: base.visible.map((row) => row.map(() => true)),
      player: { ...base.player, hp: 1, stamina: 0, statuses: [{ statusId: 'burning', remainingTurns: 1 }] },
    };
    const ready = advance(createExperimentalClock(game), 400);
    const attack = submitExperimentalMelee(ready, 'a', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const result = advance(attack.state, 1000);
    expect(result.timeMs).toBe(600);
    expect(result.game.status).toBe('defeat');
    expect(result.game.deathCause?.kind).toBe('status_effect');
    expect(result.game.player.stamina).toBe(0);
    expect(result.pendingAction).toBeUndefined();
    expect(result.lastMeleeOutcome).toEqual({ outcome: 'interrupted', timeMs: 600 });
    expect(result.game.eventLog.some((event) => event.type === 'attacked' && event.attackerId === 'player')).toBe(false);
  });

  it('실험 CLI에서 실제 조우의 근접 공격을 예약하고 명중한다', () => {
    const output = execFileSync(process.execPath, [
      '--import', 'tsx', 'tools/virtual-clock.ts', '--seed', 'v2-melee-13',
      '--before', '5000', '--target', 'f1-goblin-4', '--advance', '5200',
    ], { encoding: 'utf8' });
    const result = z.object({
      timeMs: z.number(),
      lastMeleeOutcome: z.object({ outcome: z.string(), timeMs: z.number() }),
      observation: z.object({ recentEvents: z.array(z.object({ type: z.string(), attackerId: z.string().optional(), targetId: z.string().optional() })) }),
    }).parse(JSON.parse(output));
    expect(result.timeMs).toBe(5200);
    expect(result.lastMeleeOutcome).toEqual({ outcome: 'hit', timeMs: 5200 });
    expect(result.observation.recentEvents.some((event) =>
      event.type === 'attacked' && event.attackerId === 'player' && event.targetId === 'f1-goblin-4',
    )).toBe(true);
  });

  it('근접 공격은 대상을 고정하고 200ms에 공통 전투 결과를 적용한다', () => {
    const base = arena();
    const game = { ...base, visible: base.visible.map((row) => row.map(() => true)) };
    const initial = createExperimentalClock(game);
    expect(observeExperimentalClock(initial, content).meleeTargets).toEqual(['a']);
    const preview = applyPlayerAction(game, { type: 'move', dir: 's' }, content);
    if ('ok' in preview || preview.kind !== 'turn') throw new Error('근접 전투 기준선이 필요합니다');
    const attack = submitExperimentalMelee(initial, 'a', content);
    expect(attack.ok).toBe(true);
    if (!attack.ok) return;
    expect(attack.state.game.rng).toEqual(initial.game.rng);
    expect(submitExperimentalMelee(attack.state, 'a', content)).toEqual({ ok: false, reason: 'busy' });
    expect(advance(attack.state, 199).game).toEqual(initial.game);
    const hit = advance(attack.state, 200);
    expect(getCurrentFloorState(hit.game).enemies).toEqual(preview.floor.enemies);
    expect(hit.game.rng).toEqual(preview.rng);
    expect(hit.game.eventLog.slice(game.eventLog.length)).toEqual(preview.events);
    expect(hit.lastMeleeOutcome).toEqual({ outcome: 'hit', timeMs: 200 });
    expect(hit.playerReadyAt).toBe(600);
    const whole = advance(attack.state, 1200);
    for (const frameMs of [7, 16, 33]) {
      let split = attack.state;
      for (let time = frameMs; time < 1200; time += frameMs) split = advance(split, time);
      expect(advance(split, 1200)).toEqual(whole);
    }
  });

  it('근접 처치의 보스 보상은 효과 시점에 공개된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      player: { ...base.player, statuses: [{ statusId: 'burning', remainingTurns: 1 }] },
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{
        ...enemy, id: 'boss', kind: 'abyss_warden', name: '수호자', hp: 1, maxHp: 1, defense: 0, isBoss: true,
      }] }],
    };
    const attack = submitExperimentalMelee(createExperimentalClock(game), 'boss', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const before = advance(attack.state, 199);
    expect(before.game.pendingBossReward).toBeUndefined();
    const after = advance(before, 1000);
    expect(after.timeMs).toBe(200);
    expect(after.game.player.hp).toBe(100);
    expect(after.game.pendingBossReward?.bossId).toBe('boss');
    expect(after.game.eventLog.some((event) => event.type === 'boss_reward_offered')).toBe(true);
    expect(after.enemies).toEqual([]);
    expect(observeExperimentalClock(after, content).decisionPending).toBe(true);
    expect(advance(after, 1000)).toEqual(after);
    const item = after.game.pendingBossReward?.choices[0];
    if (!item) throw new Error('보상 선택지가 필요합니다');
    const claimed = claimExperimentalReward(after, 0, content);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.state.timeMs).toBe(200);
    expect(claimed.state.game.pendingBossReward).toBeUndefined();
    const resumed = advance(claimed.state, 1000);
    expect(resumed.timeMs).toBe(1000);
    expect(resumed.game.player.hp).toBe(97);
  });

  it('보상 정지는 동시 적 효과를 버리지 않고 선택 직후 같은 시각에 처리한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [
        { ...enemy, id: 'boss', kind: 'abyss_warden', name: '수호자', hp: 1, maxHp: 1, defense: 0, isBoss: true },
        { ...enemy, id: 'other', pos: { x: 5, y: 4 }, attack: 5 },
      ] }],
    };
    const initial = { ...createExperimentalClock(game), enemies: [
      { id: 'boss', phase: 'ready' as const, at: 600 },
      { id: 'other', phase: 'impact' as const, at: 200 },
    ] };
    const attack = submitExperimentalMelee(initial, 'boss', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const paused = advance(attack.state, 1000);
    expect(paused.timeMs).toBe(200);
    expect(paused.game.player.hp).toBe(100);
    const rejected = claimExperimentalReward(paused, 999, content);
    expect(rejected.ok).toBe(false);
    const item = paused.game.pendingBossReward?.choices[0];
    if (!item) throw new Error('보상 선택지가 필요합니다');
    const claimed = claimExperimentalReward(paused, 0, content);
    if (!claimed.ok) throw new Error('보상 선택이 필요합니다');
    expect(claimed.state.timeMs).toBe(200);
    const resumed = advance(claimed.state, 200);
    expect(resumed.game.player.hp).toBeLessThan(100);
    expect(resumed.game.eventLog.some((event) => event.type === 'attacked' && event.attackerId === 'other')).toBe(true);
  });

  it('대상이 범위에서 벗어나면 빈자리의 다른 적을 공격하지 않고 빗나간다', () => {
    const base = arena();
    const game = { ...base, visible: base.visible.map((row) => row.map(() => true)) };
    const initial = createExperimentalClock(game);
    const attack = submitExperimentalMelee(initial, 'a', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const floor = getCurrentFloorState(game);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const replaced = {
      ...attack.state,
      game: {
        ...game,
        floors: [{ ...floor, enemies: [
          { ...enemy, pos: { x: 7, y: 5 } },
          { ...enemy, id: 'replacement', pos: { x: 5, y: 6 } },
        ] }],
      },
    };
    const result = advance(replaced, 200);
    expect(result.lastMeleeOutcome).toEqual({ outcome: 'miss', timeMs: 200 });
    expect(result.game.rng).toEqual(game.rng);
    expect(getCurrentFloorState(result.game).enemies.map((entry) => entry.hp)).toEqual([enemy.hp, enemy.hp]);
    expect(result.game.turn).toBe(game.turn + 1);
  });

  it('동시 효과에서 플레이어가 적을 먼저 처치하면 적의 공격은 취소된다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{ ...enemy, hp: 1 }] }],
    };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'impact' as const, at: 200 }] };
    const attack = submitExperimentalMelee(initial, 'a', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const result = advance(attack.state, 200);
    expect(result.game.player.hp).toBe(100);
    expect(result.enemies).toEqual([]);
    expect(result.game.eventLog.some((event) => event.type === 'attacked' && event.attackerId === 'a')).toBe(false);
  });

  it('죽음과 기절은 준비 중 공격을 중단하고 숨은 대상은 거부한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      player: { ...base.player, hp: 1 },
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [{ ...enemy, attack: 100 }] }],
    };
    const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'impact' as const, at: 100 }] };
    const attack = submitExperimentalMelee(initial, 'a', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const killed = advance(attack.state, 500);
    expect(killed.game.status).toBe('defeat');
    expect(killed.pendingAction).toBeUndefined();
    expect(killed.lastMeleeOutcome).toEqual({ outcome: 'interrupted', timeMs: 100 });
    const stunned = {
      ...attack.state,
      enemies: [],
      game: { ...game, player: { ...game.player, statuses: [{ statusId: 'stunned', remainingTurns: 2 }] } },
    };
    const interrupted = advance(stunned, 200);
    expect(interrupted.lastMeleeOutcome).toEqual({ outcome: 'interrupted', timeMs: 200 });
    expect(interrupted.game.rng).toEqual(game.rng);
    const hidden = createExperimentalClock({ ...game, visible: game.visible.map((row) => row.map(() => false)) });
    expect(submitExperimentalMelee(hidden, 'a', content)).toEqual({ ok: false, reason: 'no_target' });
    expect(submitExperimentalMelee(hidden, 'missing', content)).toEqual({ ok: false, reason: 'no_target' });
  });

  it('실험 CLI는 검증된 시간과 이동을 같은 공개 관찰로 반환한다', () => {
    const output = execFileSync(process.execPath, [
      '--import', 'tsx', 'tools/virtual-clock.ts',
      '--seed', 'v2-clock-cli', '--move', 'e', '--advance', '1200',
    ], { encoding: 'utf8' });
    const result = z.object({
      timeMs: z.number(),
      observation: z.object({ seed: z.string(), turn: z.number(), player: z.object({ pos: z.object({ x: z.number(), y: z.number() }) }) }),
    }).parse(JSON.parse(output));
    expect(result.timeMs).toBe(1200);
    expect(result.observation.seed).toBe('v2-clock-cli');
    expect(result.observation.turn).toBe(1);
    expect(result.observation.player.pos).toEqual({ x: 21, y: 14 });
    const invalid = spawnSync(process.execPath, [
      '--import', 'tsx', 'tools/virtual-clock.ts', '--advance', '1.5',
    ], { encoding: 'utf8' });
    expect(invalid.status).not.toBe(0);
  });

  it('적의 원거리 기절이 준비 중 공격을 즉시 취소한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      visible: base.visible.map((row) => row.map(() => true)),
      floors: [{ ...floor, enemies: [
        enemy,
        { ...enemy, id: 'ranged', pos: { x: 7, y: 5 }, rangedRange: 3,
          inflictStatusId: 'stunned', inflictDuration: 2 },
      ] }],
    };
    const initial = { ...createExperimentalClock(game), enemies: [
      { id: 'a', phase: 'ready' as const, at: 600 },
      { id: 'ranged', phase: 'impact' as const, at: 100 },
    ] };
    const attack = submitExperimentalMelee(initial, 'a', content);
    if (!attack.ok) throw new Error('공격 예약이 필요합니다');
    const interrupted = advance(attack.state, 100);
    expect(interrupted.game.player.statuses.some((status) => status.statusId === 'stunned')).toBe(true);
    expect(interrupted.pendingAction).toBeUndefined();
    expect(interrupted.lastMeleeOutcome).toEqual({ outcome: 'interrupted', timeMs: 100 });
    expect(advance(interrupted, 200).game.eventLog.some(
      (event) => event.type === 'attacked' && event.attackerId === 'player',
    )).toBe(false);
  });

  it('입력이 없어도 준비 후 적이 공격하고 분할 진행은 같은 결과를 만든다', () => {
    const initial = createExperimentalClock(arena());
    const beforeImpact = advance(initial, 799);
    expect(beforeImpact.game.player.hp).toBe(100);
    const impact = advance(beforeImpact, 800);
    expect(impact.game.player.hp).toBeLessThan(100);
    expect(impact.game.eventLog.some((event) => event.type === 'attacked' && event.attackerId === 'a')).toBe(true);
    const whole = advance(initial, 2400);
    for (const frameMs of [7, 16, 33]) {
      let split = initial;
      for (let time = frameMs; time < 2400; time += frameMs) split = advance(split, time);
      split = advance(split, 2400);
      expect(split).toEqual(whole);
    }
  });

  it('이동은 100ms에 확정되고 거부·정지는 시간과 RNG를 소비하지 않는다', () => {
    const initial = createExperimentalClock(arena());
    const original = structuredClone(initial);
    const move = submitExperimentalMove(initial, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    expect(initial).toEqual(original);
    expect(submitExperimentalMove(move.state, 'e', content)).toEqual({ ok: false, reason: 'busy' });
    expect(advance(move.state, 99).game.player.pos).toEqual({ x: 5, y: 5 });
    const moved = advance(move.state, 100);
    expect(moved.game.player.pos).toEqual({ x: 6, y: 5 });
    expect(moved.game.rng).toEqual(initial.game.rng);
    const paused = setExperimentalPaused(moved, true);
    expect(advance(paused, 1000)).toEqual(paused);
    expect(submitExperimentalMove(paused, 'e', content)).toEqual({ ok: false, reason: 'unavailable' });
    expect(advanceExperimentalClock(moved, 99, content)).toEqual({ ok: false, reason: 'invalid_time' });
  });

  it('이동한 함정에서 사망하면 가상 시간이 그 시점에 멈춘다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const tiles = floor.map.tiles.map((row, y) =>
      row.map((tile, x) => x === 6 && y === 5 ? 'spike_trap' : tile),
    );
    const initial = createExperimentalClock({
      ...base,
      player: { ...base.player, hp: 1 },
      floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [] }],
    });
    const move = submitExperimentalMove(initial, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    const result = advance(move.state, 1000);
    expect(result.timeMs).toBe(100);
    expect(result.game.status).toBe('defeat');
    expect(result.game.deathCause?.kind).toBe('terrain');
    expect(result.game.eventLog.slice(-2).map((event) => event.type)).toEqual(['actor_died', 'defeat_slain']);
  });

  it('효과 전 적이 목적지를 점유하면 예약 이동을 취소한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const tiles = floor.map.tiles.map((row, y) =>
      row.map((tile, x) => x === 6 && (y === 4 || y === 6) ? 'wall' : tile),
    );
    const initial = createExperimentalClock({
      ...base,
      floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [{ ...enemy, pos: { x: 7, y: 5 }, rangedRange: 0 }] }],
    });
    const scheduled = { ...initial, enemies: [{ id: enemy.id, phase: 'impact' as const, at: 50 }] };
    const move = submitExperimentalMove(scheduled, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    const result = advance(move.state, 100);
    expect(result.game.player.pos).toEqual({ x: 5, y: 5 });
    expect(getCurrentFloorState(result.game).enemies[0]?.pos).toEqual({ x: 6, y: 5 });
    expect(result.pendingAction).toBeUndefined();
  });

  it('동시 적 효과는 ID 순이며 사망하면 뒤 효과와 대기 중 이동을 취소한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      player: { ...base.player, hp: 1 },
      floors: [{ ...floor, enemies: [
        { ...enemy, id: 'z', pos: { x: 4, y: 5 }, attack: 100 },
        { ...enemy, id: 'a', pos: { x: 5, y: 6 }, attack: 100 },
      ] }],
    };
    const ready = advance(createExperimentalClock(game), 750);
    const move = submitExperimentalMove(ready, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    const result = advance(move.state, 1000);
    expect(result.timeMs).toBe(800);
    expect(result.game.status).toBe('defeat');
    expect(result.pendingAction).toBeUndefined();
    expect(result.game.eventLog.filter((event) => event.type === 'attacked').map((event) => event.attackerId)).toEqual(['a']);
  });

  it('시야 밖 공격자의 ID와 상태 출처를 숨기면서 플레이어 피해는 보여 준다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const hidden = {
      ...base,
      visible: base.visible.map((row) => row.map(() => false)),
      floors: [{ ...floor, enemies: [{
        ...enemy, id: 'hidden-attacker', name: '숨은 공격자', pos: { x: 7, y: 5 },
        rangedRange: 3, rangedDamage: 5, inflictStatusId: 'poisoned', inflictDuration: 2,
      }] }],
    };
    const result = advance(createExperimentalClock(hidden), 800);
    const observation = observeExperimentalClock(result, content);
    expect(observation.observation.player.hp).toBeLessThan(100);
    expect(observation.observation.visibleEnemies).toEqual([]);
    expect(JSON.stringify(observation)).not.toContain('hidden-attacker');
    expect(JSON.stringify(observation)).not.toContain('숨은 공격자');
    expect(observation.observation.recentEvents).toContainEqual(expect.objectContaining({
      type: 'attacked', attackerId: 'unknown', attackerName: '알 수 없는 적',
    }));
    expect(observation.observation.player.statuses).toContainEqual({ statusId: 'poisoned', remainingTurns: 2 });
    const ticked = observeExperimentalClock(advance(result, 1400), content);
    expect(JSON.stringify(ticked)).not.toContain('hidden-attacker');
    expect(ticked.observation.recentEvents.some((event) => event.type === 'status_ticked' && event.statusId === 'poisoned')).toBe(true);
    const revealed = {
      ...result,
      game: { ...result.game, visible: result.game.visible.map((row) => row.map(() => true)) },
    };
    expect(observeExperimentalClock(revealed, content).observation.recentEvents).toContainEqual(expect.objectContaining({
      type: 'attacked', attackerId: 'unknown',
    }));
    const alternateFloor = getCurrentFloorState(hidden);
    const alternateEnemy = alternateFloor.enemies[0];
    if (!alternateEnemy) throw new Error('조우에 적이 필요합니다');
    const alternate = {
      ...hidden,
      floors: [{ ...alternateFloor, enemies: [{ ...alternateEnemy, id: 'other-hidden', name: '다른 숨은 적' }] }],
    };
    expect(observeExperimentalClock(advance(createExperimentalClock(alternate), 800), content)).toEqual(observation);
  });

  it('시야 밖 보스의 사망과 보상 선택에서 숨은 ID가 공개되지 않는다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const hidden = {
      ...base,
      visible: base.visible.map((row) => row.map(() => false)),
      floors: [{ ...floor, enemies: [{
        ...enemy, id: 'hidden-boss', name: '숨은 보스', kind: 'abyss_warden', isBoss: true,
        eliteTrait: undefined, hp: 1, statuses: [{ statusId: 'burning', remainingTurns: 2 }],
      }] }],
    };
    const result = advance(createExperimentalClock(hidden), 1000);
    const observation = observeExperimentalClock(result, content);
    expect(observation.decisionPending).toBe(true);
    expect(observation.observation.pendingBossReward?.choices.length).toBeGreaterThan(0);
    expect(JSON.stringify(observation)).not.toContain('hidden-boss');
    expect(JSON.stringify(observation)).not.toContain('숨은 보스');
    const alternateFloor = getCurrentFloorState(hidden);
    const alternateBoss = alternateFloor.enemies[0];
    if (!alternateBoss) throw new Error('보스가 필요합니다');
    const alternate = {
      ...hidden,
      floors: [{ ...alternateFloor, enemies: [{ ...alternateBoss, id: 'other-boss', name: '다른 숨은 보스' }] }],
    };
    expect(observeExperimentalClock(advance(createExperimentalClock(alternate), 1000), content)).toEqual(observation);
    const claimed = claimExperimentalReward(result, 0, content);
    if (!claimed.ok) throw new Error('보상 선택이 필요합니다');
    const alternateClaim = claimExperimentalReward(advance(createExperimentalClock(alternate), 1000), 0, content);
    if (!alternateClaim.ok) throw new Error('대체 보상 선택이 필요합니다');
    expect(observeExperimentalClock(alternateClaim.state, content)).toEqual(observeExperimentalClock(claimed.state, content));
    expect(JSON.stringify(observeExperimentalClock(claimed.state, content))).not.toContain('hidden-boss');
  });

  it('시야 밖 적의 일정과 위치는 공개 관찰에 노출하지 않는다', () => {
    const game = arena();
    const floor = getCurrentFloorState(game);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const hidden = game.visible.map((row) => row.map(() => false));
    const first = createExperimentalClock({ ...game, visible: hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden-a', pos: { x: 3, y: 3 } }] }] });
    const second = createExperimentalClock({ ...game, visible: hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden-b', pos: { x: 7, y: 7 } }] }] });
    expect(observeExperimentalClock(first, content)).toEqual(observeExperimentalClock(second, content));
  });
});
