import { currentClockRules } from '../src/application/clockRules.ts';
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

// 납골당 실시간 전투는 규칙 82부터 일반 근접을 200ms 대신 500ms 준비한다.
const meleeTimes = [{ rules: 81, impact: 800 }, { rules: currentClockRules, impact: 1100 }] as const;

/**
 * 한 칸 앞 적과 100HP 플레이어를 열린 공간에 두어 이동·타격 시점을 재현한다.
 * @throws Error - 적 표본이나 지형 행이 부족할 때.
 */
function arena() {
  const state = createNewRun('v2-clock-arena', content, 1, 'crypt_relic', 'warrior');
  const floor = getCurrentFloorState(state);
  const template = floor.enemies[0];
  if (!template) throw new Error('조우에 적이 필요합니다');
  const tiles = floor.map.tiles.map(/** 시험 구역의 바닥을 바꾸기 전에 원래 지도 행을 복사한다. */ (row) => [...row]);
  for (let y = 3; y <= 8; y += 1) {
    const row = tiles[y];
    if (!row) throw new Error('조우 공간이 필요합니다');
    for (let x = 3; x <= 8; x += 1) row[x] = 'floor';
  }
  return {
    ...state,
    player: { ...state.player, pos: { x: 5, y: 5 }, hp: 100, maxHp: 100, baseMaxHp: 100 },
    // 새 감지 규칙에서 처음 보는 방향은 입구 기준이다. 이 시험의 적은 5,5의 플레이어를 정면에서 본다.
    floors: [{ ...floor, map: { ...floor.map, tiles, startPos: { x: 5, y: 5 } }, enemies: [
      { ...template, id: 'a', kind: 'skeleton', pos: { x: 5, y: 6 }, attack: 5, fovRadius: 8, statuses: [], cooldowns: {} },
    ] }],
  };
}

/** 절대 시각(ms)까지 진행한 상태만 꺼내고 거부된 전진은 원인과 함께 실패시킨다. */
function advance(state: ReturnType<typeof createExperimentalClock>, target: number) {
  const result = advanceExperimentalClock(state, target, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('실험용 독립 가상 시계',
  /** 실제 프레임을 분리한 시계에서 같은 시각의 입력 순서와 행동 준비·회복 경계를 검증한다. */
  () => {
    it('기본 캠페인 규칙 2는 첫 공격과 이동은 그대로 두고 두 번째 직접 공격만 늦춘다',
      /** 기존 규칙과 2,599ms·2,600ms의 피격 수를 대조해 두 번째 직접 공격 지연을 분리한다. */
      () => {
        const base = arena();
        const clock = createExperimentalClock({ ...base, scenarioId: 'deep_campaign',
          floors: base.floors.map(
            /** 각 층의 생성 정보는 보존한 채 사거리 조건만 바꾼다. */
            f => ({ ...f, enemies: f.enemies.map(
              /** 원거리 선택지를 제거해 근접 공격 간격만 비교한다. */
              e => ({ ...e, rangedRange: 0 })) })),
        }, 2);
        /** 지정 시각까지 공개된 플레이어 피격 횟수를 읽는다. */
        const hits = (state: typeof clock, at: number) => advance(state, at).publicEvents.filter(
          /** 플레이어를 대상으로 한 타격 사건만 센다. */
          event =>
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

    it('회복 마지막 150ms에 한 건만 예약하고 취소하면 원래 회복과 RNG를 유지한다',
      /** 회복 종료 직전의 예약 가능 구간과 중복 거부, 취소 후 난수·회복 보존을 함께 본다. */
      () => {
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

    it('정지 중 예약한 근접 대상이 사라지면 대체 공격과 비용이 없다',
      /** 예약 후 적의 ID만 바꿔 다른 상대에게 공격이 넘어가거나 비용을 쓰지 않는지 검사한다. */
      () => {
        const base = arena();
        const game = { ...base, visible: base.visible.map(
          /** 대상 소실과 시야 상실을 구분하기 위해 가시성 격자를 준비한다. */
          (row) => row.map(
            /** 교체한 적이 보이도록 각 칸을 공개한다. */
            () => true)) };
        const paused = setExperimentalPaused(createExperimentalClock(game), true);
        const queued = queueClockIntent(paused, { kind: 'melee', targetId: 'a' }, content);
        if (!queued.ok) throw new Error(queued.reason);
        expect(advance(queued.state, 500)).toEqual(queued.state);
        const floor = getCurrentFloorState(game);
        const replaced = { ...game, floors: [{ ...floor, enemies: floor.enemies.map(
          /** 위치를 유지한 다른 개체를 만들어 예약한 대상 ID만 무효화한다. */
          (enemy) => ({ ...enemy, id: 'b' })) }] };
        const resumed = advance({ ...queued.state, game: replaced, paused: false }, 200);
        expect(resumed.game).toEqual(replaced);
        expect(resumed.queued).toBeUndefined();
        expect(resumed.playerReadyAt).toBe(0);
      });

    it('같은 시각의 정지·예약·재개와 회복 입력은 30/60/144 FPS에서 일괄 재생과 일치한다',
      /** 같은 타임스탬프의 입력열을 여러 프레임 간격과 한 번의 재생으로 비교한다. */
      () => {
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

    it('CLI는 시각이 붙은 왕복 이동을 재생한다', /** 시간이 붙은 왕복 입력을 실제 CLI에 전달해 도착 좌표를 확인한다. */ () => {
      const trace = [{ at: 0, command: 'submit', intent: { kind: 'move', dir: 'e' } },
        { at: 160, command: 'queue', intent: { kind: 'move', dir: 'w' } }];
      const output = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
        '--seed', 'v2-clock-cli', '--trace', JSON.stringify(trace), '--advance', '400'], { encoding: 'utf8' });
      expect(JSON.parse(output)).toMatchObject({ timeMs: 400, observation: { turn: 2, player: { pos: { x: 20, y: 14 } } } });
    });

    it('상태 피해와 자원·쿨다운은 이동 횟수가 아니라 경과 시간으로 진행된다',
      /** 같은 경과 시간 동안 이동을 다르게 나눠도 상태·자원·재사용 대기 결과가 일치하는지 본다. */
      () => {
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

    it('균사 여왕 재생은 행동과 예고에 독립적이고 화상이 만료된 틱부터 허용된다',
      /** 여왕의 예고·정지·화상 만료를 겹쳐 회복이 허용되는 첫 시간 틱을 구분한다. */
      () => {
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

    it('균사 여왕의 재생 시계는 2페이즈 진입 시점부터 시작된다',
      /** 두 번째 페이즈 진입을 늦춰 최초 재생 기한이 전환 시각을 기준으로 정해지는지 본다. */
      () => {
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

    it('숨은 보스의 재생과 면역 타이머는 공개 관찰을 바꾸지 않는다',
      /** 화면 밖 보스의 상태 타이머만 바꾼 두 시계의 공개 응답을 대조한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const hidden = { ...base, visible: base.visible.map(
          /** 보스가 가려진 조건으로 시야 지도를 재구성한다. */
          (row) => row.map(
            /** 숨은 재생 수치를 검증하도록 전 칸의 가시성을 끈다. */
            () => false)),
          floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden', kind: 'fungal_queen',
            isBoss: true, bossPhase: 2, hp: 20, maxHp: 40, stunCooldown: 2 }] }] };
        const alternate = { ...hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'other',
          kind: 'skeleton', hp: 20, maxHp: 40 }] }] };
        const first = createExperimentalClock(hidden);
        const second = createExperimentalClock(alternate);
        expect(observeExperimentalClock(advance(first, 600), content))
          .toEqual(observeExperimentalClock(advance(second, 600), content));
      });

    it('보스 기절 면역은 행동 횟수가 아니라 부여 시점부터 1200ms 유지된다',
      /** 기절 면역을 받은 뒤 1,200ms 전후를 비교해 적의 행동 횟수와 만료 시각을 구분한다. */
      () => {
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

    it('보스는 면역 중 기절을 무시하고 만료 후 다시 기절한다',
      /** 같은 기절을 면역 안팎에서 다시 시도해 만료 뒤에만 적용되는지 본다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const weapon = { id: 'stun-sword', defId: 'iron_sword', name: '검', kind: 'weapon' as const,
          rarity: 'rare' as const, description: '', onHitStatusId: 'stunned', onHitStatusDuration: 3, onHitStatusChance: 1 };
        const game = { ...base, player: { ...base.player, equippedWeapon: weapon },
          visible: base.visible.map(
            /** 면역 판정 전에 목표 보스가 보이는 시야를 준비한다. */
            (row) => row.map(
              /** 명중 가능한 전 칸을 드러내 시야에 의한 실패를 배제한다. */
              () => true)),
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
        expect(stunned.game.eventLog.some(
          /** 면역이 끝난 보스의 행동 취소 사건을 확인한다. */
          (event) => event.type === 'actor_stunned' && event.actorId === 'a')).toBe(true);
      });

    it('실제 적 행동으로 시작한 예고는 시작 시각부터 대응 시간을 제공한다',
      /** 800ms에 시작한 실제 예고의 기한 직전과 정각에서 공개 시각과 피해 실행을 대조한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = { ...base, visible: base.visible.map(
          /** 실제 예고가 플레이어 관찰에 노출되도록 시야 행을 준비한다. */
          (row) => row.map(
            /** 예고가 가려지지 않게 각 위치를 공개한다. */
            () => true)),
          floors: [{ ...floor, enemies: [{ ...enemy, kind: 'abyss_warden', isBoss: true, bossPhase: 1,
            rangedRange: 4, hp: 100, maxHp: 100 }] }] };
        const started = advance(createExperimentalClock(game), 800);
        const telegraph = getCurrentFloorState(started.game).enemies[0]?.pendingTelegraph;
        if (!telegraph) throw new Error('예고가 필요합니다');
        expect(started.game.eventLog.some(
          /** 테스트 장면에서 적 스스로 예고를 시작했는지 확인한다. */
          (event) => event.type === 'telegraph_started')).toBe(true);
        const due = 800 + telegraph.turnsRemaining * 600;
        expect(observeExperimentalClock(started, content).observation.visibleTelegraphs[0]?.earliestImpactAt).toBe(due);
        expect(advance(started, due - 1).game.eventLog.some(
          /** 공개된 예정 시각보다 1ms 이른 실행을 검출한다. */
          (event) => event.type === 'telegraph_executed')).toBe(false);
        expect(advance(started, due).game.eventLog.some(
          /** 공개된 시각에 도달했을 때 실행 사건을 찾는다. */
          (event) => event.type === 'telegraph_executed')).toBe(true);
      });

    it.each([1, 2])('예고 %i단위는 적 행동 빈도와 분할 전진에 무관하게 시간을 보장한다',
      /** 한 단위당 600ms인 예고를 느린 적과 17ms 분할 전진에서도 같은 시점에 판정하는지 검사한다. */
      (duration) => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = { ...base, visible: base.visible.map(
          /** 두 길이의 예고를 같은 가시성 조건에 배치한다. */
          (row) => row.map(
            /** 공개 예고 시각을 읽을 수 있도록 모든 칸을 보이게 한다. */
            () => true)),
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
        expect(fast.game.eventLog.filter(
          /** 여러 번 전진해도 한 예고에서 실행 사건은 하나인지 센다. */
          (event) => event.type === 'telegraph_executed')).toHaveLength(1);
        expect(fast.enemies[0]).toEqual({ id: 'a', phase: 'ready', at: due + 400 });
        let split: ReturnType<typeof createExperimentalClock> = slow;
        for (let time = 17; time < due; time += 17) split = advance(split, time);
        expect(advance(split, due)).toEqual(delayed);
      });

    it('예고와 같은 시각의 이동은 먼저 확정되고 정지는 예고를 동결한다',
      /** 예고 정각의 이동으로 피해를 피하는 경우와 정지로 실행 자체를 미루는 경우를 대조한다. */
      () => {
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

    it('기절은 적 예고를 지연시키고 상태 피해 사망은 예고를 취소한다',
      /** 시전자 기절과 지속 피해 사망을 각각 만들어 예고의 지연과 취소를 구분한다. */
      () => {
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
        expect(dead.game.eventLog.some(
          /** 시전자가 사망한 뒤에도 뒤늦은 실행 사건이 남는지 검사한다. */
          (event) => event.type === 'telegraph_executed')).toBe(false);
        expect(dead.enemyTimers).toEqual([]);
      });

    it('보이지 않는 적의 예고 일정은 공개 관찰에 나타나지 않는다',
      /** 시야 밖 시전자의 ID나 실행 시각이 공개 응답에 섞이는지 검사한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const hidden = { ...base, visible: base.visible.map(
          /** 숨은 예고를 만들기 위해 원본과 같은 모양의 비가시 격자를 만든다. */
          (row) => row.map(
            /** 시전자 위치를 포함한 모든 칸을 시야에서 뺀다. */
            () => false)),
          floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden',
            pendingTelegraph: { targetPos: base.player.pos, radius: 0, damage: 20, label: '예고', turnsRemaining: 2 },
          }] }] };
        const observation = observeExperimentalClock(advance(createExperimentalClock(hidden), 600), content);
        expect(observation.observation.visibleTelegraphs).toEqual([]);
        expect(JSON.stringify(observation)).not.toContain('hidden');
      });

    it('적 상태와 재생 및 쿨다운은 적의 행동 빈도와 무관하게 진행된다',
      /** 적의 행동 일정만 달리해 상태·재생·재사용 대기가 같은 시각에 일치하는지 본다. */
      () => {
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

    it.each(meleeTimes)('규칙 $rules · 적 기절은 시간 틱으로 만료될 때까지 행동을 막는다', /** 기절 지속 중의 무피해와 해제 뒤 첫 공격을 구분한다. */ ({ rules, impact: firstHit }) => {
      const base = arena();
      const floor = getCurrentFloorState(base);
      const enemy = floor.enemies[0];
      if (!enemy) throw new Error('조우에 적이 필요합니다');
      const game = { ...base, floors: [{ ...floor, enemies: [{
        ...enemy, statuses: [{ statusId: 'stunned', remainingTurns: 2 }],
      }] }] };
      const initial = createExperimentalClock(game, rules);
      const blocked = advance(initial, 800);
      expect(blocked.game.player.hp).toBe(100);
      expect(getCurrentFloorState(blocked.game).enemies[0]?.statuses[0]?.remainingTurns).toBe(1);
      const resumed = advance(blocked, firstHit + 600);
      expect(getCurrentFloorState(resumed.game).enemies[0]?.statuses).toEqual([]);
      expect(resumed.game.player.hp).toBeLessThan(100);
    });

    it('적 상태 재적용은 해당 효과의 다음 틱을 다시 예약한다',
      /** 기존 상태가 있는 적에게 같은 효과를 다시 걸어 이전 틱 예약이 대체되는지 검사한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const weapon = { id: 'test-sword', defId: 'iron_sword', name: '검', kind: 'weapon' as const,
          rarity: 'rare' as const, description: '', onHitStatusId: 'burning', onHitStatusDuration: 3, onHitStatusChance: 1 };
        const game = { ...base, player: { ...base.player, equippedWeapon: weapon },
          visible: base.visible.map(
            /** 상태를 재적용할 적을 포함하도록 시야 행을 만든다. */
            (row) => row.map(
              /** 재적용을 시도하는 위치들의 가시성을 고정한다. */
              () => true)),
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

    it('같은 시각의 적 상태 사망은 예약 공격보다 우선하고 보상 선택에서 시간을 멈춘다',
      /** 피해 틱과 예약 타격을 겹쳐 처치가 선행하고 보상 대기에서 진행이 멈추는지 확인한다. */
      () => {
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
        expect(result.game.eventLog.some(
          /** 같은 시각에 사망한 적의 타격이 발생하면 잡아낸다. */
          (event) => event.type === 'attacked' && event.attackerId === 'boss')).toBe(false);
        expect(advance(result, 1000)).toEqual(result);
      });

    it('상태 재적용은 해당 시각부터 다음 피해를 다시 예약한다',
      /** 연속으로 불 함정을 밟아 두 번째 적용 시점 기준으로 첫 피해가 미뤄지는지 확인한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const tiles = floor.map.tiles.map(
          /** 왕복하는 경로에 같은 상태를 부여할 행을 구성한다. */
          (row, y) => row.map(
            /** 서로 이웃한 두 칸만 불 함정으로 바꾼다. */
            (tile, x) =>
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

    it('서로 다른 시각에 적용된 상태는 각자 첫 틱을 기다린다',
      /** 화상과 중독의 적용 시각을 달리해 첫 피해가 각각 700ms와 1,000ms인지 검사한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const tiles = floor.map.tiles.map(
          /** 서로 다른 상태를 얻는 왕복 동선을 행별로 구성한다. */
          (row, y) => row.map(
            /** 동쪽은 불 함정, 돌아오는 칸은 독구름으로 분리한다. */
            (tile, x) => {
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
        expect(burn.game.player.statuses.map(
          /** 화상 첫 틱에서 중독 잔여량이 줄지 않았는지 비교한다. */
          (status) => [status.statusId, status.remainingTurns]))
          .toEqual([['burning', 1], ['poisoned', 3]]);
        const poison = advance(burn, 1000);
        expect(poison.game.player.statuses.map(
          /** 중독 첫 틱에서 화상이 다시 줄지 않았는지 비교한다. */
          (status) => [status.statusId, status.remainingTurns]))
          .toEqual([['burning', 1], ['poisoned', 2]]);
        expect(poison.game.player.hp).toBeLessThan(burn.game.player.hp);
      });

    it('기절은 적용 후 600ms 동안 유지되며 정지 중에는 시간이 흐르지 않는다',
      /** 함정 기절 중 정지를 끼워 넣어 600ms의 실제 진행 전후로 입력 허용이 갈리는지 확인한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const tiles = floor.map.tiles.map(
          /** 기절을 유발할 이웃 칸만 바꿀 지형 행을 만든다. */
          (row, y) => row.map(
            /** 한 걸음 동쪽에 가시 함정을 설치한다. */
            (tile, x) =>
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

    it('같은 시각의 치명적 상태 피해는 공격과 자원 회복보다 먼저 적용된다',
      /** 상태 피해로 사망하는 시각에 공격과 회복을 예약해 종료 뒤 효과가 적용되는지 검사한다. */
      () => {
        const base = arena();
        const game = {
          ...base,
          visible: base.visible.map(
            /** 치명적인 상태 피해 전에 공격이 허용되는 시야를 만든다. */
            (row) => row.map(
              /** 공격 취소가 시야 때문이 되지 않도록 모든 칸을 공개한다. */
              () => true)),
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
        expect(result.game.eventLog.some(
          /** 상태 피해로 죽은 플레이어의 예약 공격이 뒤늦게 실행되는지 찾는다. */
          (event) => event.type === 'attacked' && event.attackerId === 'player')).toBe(false);
      });

    it('실험 CLI에서 실제 조우의 근접 공격을 예약하고 명중한다',
      /** 실제 CLI의 목표 지정 입력으로 생성된 적에게 명중하는지 확인한다. */
      () => {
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
        expect(result.observation.recentEvents.some(/** 지정한 고블린을 플레이어가 때린 사건만 찾는다. */ (event) =>
          event.type === 'attacked' && event.attackerId === 'player' && event.targetId === 'f1-goblin-4',
        )).toBe(true);
      });

    it('근접 공격은 대상을 고정하고 200ms에 공통 전투 결과를 적용한다',
      /** 근접 예약 직후와 200ms 판정을 분리해 공통 전투 결과 및 분할 진행과 대조한다. */
      () => {
        const base = arena();
        const game = { ...base, visible: base.visible.map(
          /** 근접 대상이 시야에 들어 있는 격자를 만든다. */
          (row) => row.map(
            /** 사거리와 준비 시간만 검증하도록 모든 칸을 보이게 한다. */
            () => true)) };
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

    it('근접 처치의 보스 보상은 효과 시점에 공개된다',
      /** 199ms에는 보상이 없고 200ms의 처치 시점부터 선택할 때까지 시간이 멈추는지 본다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = {
          ...base,
          player: { ...base.player, statuses: [{ statusId: 'burning', remainingTurns: 1 }] },
          visible: base.visible.map(
            /** 보스를 직접 공격할 수 있도록 공개 시야 행을 구성한다. */
            (row) => row.map(
              /** 보상 공개 이전부터 보스 위치를 보이게 한다. */
              () => true)),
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
        expect(after.game.eventLog.some(
          /** 근접 처치에서 보상 제안 사건이 생성됐는지 확인한다. */
          (event) => event.type === 'boss_reward_offered')).toBe(true);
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

    it('보상 정지는 동시 적 효과를 버리지 않고 선택 직후 같은 시각에 처리한다',
      /** 처치와 동시에 예정된 다른 적의 타격이 보상 대기 후 같은 시각에 이어지는지 본다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = {
          ...base,
          visible: base.visible.map(
            /** 두 적의 효과가 겹치는 장면의 시야를 구성한다. */
            (row) => row.map(
              /** 처치 대상과 타격할 적을 모두 공개한다. */
              () => true)),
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
        expect(resumed.game.eventLog.some(
          /** 보상 수령 후에도 남아 있던 다른 적의 타격을 확인한다. */
          (event) => event.type === 'attacked' && event.attackerId === 'other')).toBe(true);
      });

    it('대상이 범위에서 벗어나면 빈자리의 다른 적을 공격하지 않고 빗나간다',
      /** 공격 준비 중 적을 교체해 빈자리의 새 적이 피해를 받지 않는지 검사한다. */
      () => {
        const base = arena();
        const game = { ...base, visible: base.visible.map(
          /** 위치를 바꿀 두 적이 모두 보이는 시야를 준비한다. */
          (row) => row.map(
            /** 사거리 이탈에 시야 제한이 개입하지 않도록 각 칸을 드러낸다. */
            () => true)) };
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
        expect(getCurrentFloorState(result.game).enemies.map(
          /** 의도한 상대와 대체 개체의 체력을 나란히 비교한다. */
          (entry) => entry.hp)).toEqual([enemy.hp, enemy.hp]);
        expect(result.game.turn).toBe(game.turn + 1);
      });

    it('동시 효과에서 플레이어가 적을 먼저 처치하면 적의 공격은 취소된다',
      /** 양쪽의 공격 기한을 같게 맞춰 먼저 처치된 적의 반격이 취소되는지 본다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = {
          ...base,
          visible: base.visible.map(
            /** 동시 명중 비교에서 공격자와 목표가 서로 노출되는 시야를 만든다. */
            (row) => row.map(
              /** 공격 대상 선택을 위해 검사 영역을 모두 밝힌다. */
              () => true)),
          floors: [{ ...floor, enemies: [{ ...enemy, hp: 1 }] }],
        };
        const initial = { ...createExperimentalClock(game), enemies: [{ id: 'a', phase: 'impact' as const, at: 200 }] };
        const attack = submitExperimentalMelee(initial, 'a', content);
        if (!attack.ok) throw new Error('공격 예약이 필요합니다');
        const result = advance(attack.state, 200);
        expect(result.game.player.hp).toBe(100);
        expect(result.enemies).toEqual([]);
        expect(result.game.eventLog.some(
          /** 처치된 적이 같은 시각에 공격한 기록이 남는지 확인한다. */
          (event) => event.type === 'attacked' && event.attackerId === 'a')).toBe(false);
      });

    it('죽음과 기절은 준비 중 공격을 중단하고 숨은 대상은 거부한다',
      /** 공격 예약 후 사망·기절에 따른 중단과 처음부터 보이지 않는 대상의 거부를 구별한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = {
          ...base,
          player: { ...base.player, hp: 1 },
          visible: base.visible.map(
            /** 중단을 검증할 기본 장면에서 전체 가시성 행을 준비한다. */
            (row) => row.map(
              /** 예약할 적이 최초 관찰에 나타나도록 모든 칸을 공개한다. */
              () => true)),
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
        const hidden = createExperimentalClock({ ...game, visible: game.visible.map(
          /** 대조 장면은 같은 지도 크기로 비가시 행을 만든다. */
          (row) => row.map(
            /** 목표를 숨겨 예약 전의 대상 검증을 거치게 한다. */
            () => false)) });
        expect(submitExperimentalMelee(hidden, 'a', content)).toEqual({ ok: false, reason: 'no_target' });
        expect(submitExperimentalMelee(hidden, 'missing', content)).toEqual({ ok: false, reason: 'no_target' });
      });

    it('실험 CLI는 검증된 시간과 이동을 같은 공개 관찰로 반환한다',
      /** 실제 시간 입력 CLI의 이동 결과를 엔진과 비교하고 잘못된 입력의 종료 코드도 확인한다. */
      () => {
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

    it('적의 원거리 기절이 준비 중 공격을 즉시 취소한다',
      /** 근접 판정 전 100ms에 원거리 기절을 받아 이미 준비한 타격이 취소되는지 확인한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const game = {
          ...base,
          visible: base.visible.map(
            /** 원거리 공격자와 근접 목표가 함께 있는 시야를 복제한다. */
            (row) => row.map(
              /** 준비를 중단시킬 원거리 공격자도 보이게 한다. */
              () => true)),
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
        expect(interrupted.game.player.statuses.some(
          /** 예약 취소 시점에 실제 기절이 적용됐는지 검사한다. */
          (status) => status.statusId === 'stunned')).toBe(true);
        expect(interrupted.pendingAction).toBeUndefined();
        expect(interrupted.lastMeleeOutcome).toEqual({ outcome: 'interrupted', timeMs: 100 });
        expect(advance(interrupted, 200).game.eventLog.some(
          /** 원래 명중 예정 시점에 플레이어의 타격이 새로 기록되는지 찾는다. */
          (event) => event.type === 'attacked' && event.attackerId === 'player',
        )).toBe(false);
      });

    it.each(meleeTimes)('규칙 $rules · 입력이 없어도 준비 후 적이 공격하고 분할 진행은 같은 결과를 만든다',
      /** 아무 입력 없이 적의 준비와 공격을 한 번에 진행한 상태와 나눠 진행한 상태를 비교한다. */
      ({ rules, impact: firstHit }) => {
        const initial = createExperimentalClock(arena(), rules);
        const beforeImpact = advance(initial, firstHit - 1);
        expect(beforeImpact.game.player.hp).toBe(100);
        const impact = advance(beforeImpact, firstHit);
        expect(impact.game.player.hp).toBeLessThan(100);
        expect(impact.game.eventLog.some(
          /** 자발적으로 시작한 적의 공격을 사건에서 찾는다. */
          (event) => event.type === 'attacked' && event.attackerId === 'a')).toBe(true);
        const whole = advance(initial, 2400);
        for (const frameMs of [7, 16, 33]) {
          let split = initial;
          for (let time = frameMs; time < 2400; time += frameMs) split = advance(split, time);
          split = advance(split, 2400);
          expect(split).toEqual(whole);
        }
      });

    it('이동은 100ms에 확정되고 거부·정지는 시간과 RNG를 소비하지 않는다',
      /** 이동의 100ms 확정 전후를 나누고 중복 입력·정지·잘못된 시각에서 상태 보존을 검사한다. */
      () => {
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

    it('이동한 함정에서 사망하면 가상 시간이 그 시점에 멈춘다',
      /** 이동 확정과 동시에 함정으로 사망해도 남은 시간까지 진행되지 않는지 본다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const tiles = floor.map.tiles.map(/** 목적지 한 칸만 바꾼 함정 장면의 지도 행을 구성한다. */ (row, y) =>
          row.map(/** 동쪽 이동이 확정되는 칸에 가시 함정을 둔다. */ (tile, x) => x === 6 && y === 5 ? 'spike_trap' : tile),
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
        expect(result.game.eventLog.slice(-2).map(
          /** 치명적인 이동 이후 함정과 패배가 기록된 순서를 비교한다. */
          (event) => event.type)).toEqual(['actor_died', 'defeat_slain']);
      });

    it('효과 전 적이 목적지를 점유하면 예약 이동을 취소한다',
      /** 이동 준비 중 적이 목적지를 먼저 차지해도 두 개체가 겹치지 않는지 확인한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const tiles = floor.map.tiles.map(/** 먼저 이동할 적의 진입 방향을 고정하도록 지형을 다시 구성한다. */ (row, y) =>
          row.map(/** 목적지 위아래를 벽으로 막아 우회로를 제한한다. */ (tile, x) => x === 6 && (y === 4 || y === 6) ? 'wall' : tile),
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

    it.each(meleeTimes)('규칙 $rules · 동시 적 효과는 ID 순이며 사망하면 뒤 효과와 대기 중 이동을 취소한다',
      /** 여러 적의 공격을 같은 시각에 예약해 ID순 첫 사망 뒤 다음 공격과 플레이어 이동이 취소되는지 본다. */
      ({ rules, impact: firstHit }) => {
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
        const ready = advance(createExperimentalClock(game, rules), firstHit - 50);
        const move = submitExperimentalMove(ready, 'e', content);
        expect(move.ok).toBe(true);
        if (!move.ok) return;
        const result = advance(move.state, firstHit + 200);
        expect(result.timeMs).toBe(firstHit);
        expect(result.game.status).toBe('defeat');
        expect(result.pendingAction).toBeUndefined();
        expect(result.game.eventLog.filter(
          /** 동시 판정에서 실행까지 도달한 타격만 고른다. */
          (event) => event.type === 'attacked').map(
          /** 선행 공격자만 사건 이력에 남았는지 ID로 대조한다. */
          (event) => event.attackerId)).toEqual(['a']);
      });

    it('시야 밖 공격자의 ID와 상태 출처를 숨기면서 플레이어 피해는 보여 준다',
      /** 시야 밖 피해의 수치와 공격자·상태 출처의 비공개를 구분한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const hidden = {
          ...base,
          visible: base.visible.map(
            /** 숨은 공격을 재현하는 초기 시야의 행을 만든다. */
            (row) => row.map(
              /** 공격자 위치를 포함해 모든 칸을 가린다. */
              () => false)),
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
        expect(ticked.observation.recentEvents.some(
          /** 출처를 숨겨도 플레이어에게 생긴 상태 피해가 공개되는지 본다. */
          (event) => event.type === 'status_ticked' && event.statusId === 'poisoned')).toBe(true);
        const revealed = {
          ...result,
          game: { ...result.game, visible: result.game.visible.map(
            /** 다시 공개된 장면과 비교할 가시성 격자를 구성한다. */
            (row) => row.map(
              /** 관찰 범위를 전 칸으로 넓혀 공개 조건을 바꾼다. */
              () => true)) },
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

    it('시야 밖 보스의 사망과 보상 선택에서 숨은 ID가 공개되지 않는다',
      /** 보이지 않는 보스의 사망 사건과 보상 선택 응답 양쪽에서 내부 ID 유출을 검사한다. */
      () => {
        const base = arena();
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const hidden = {
          ...base,
          visible: base.visible.map(
            /** 보스를 포함한 비가시 전장을 구성한다. */
            (row) => row.map(
              /** 사망 직전에도 보스가 보이지 않게 시야를 비운다. */
              () => false)),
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

    it('시야 밖 적의 일정과 위치는 공개 관찰에 노출하지 않는다',
      /** 서로 다른 숨은 적의 위치와 일정이 동일한 공개 관찰로 투영되는지 확인한다. */
      () => {
        const game = arena();
        const floor = getCurrentFloorState(game);
        const enemy = floor.enemies[0];
        if (!enemy) throw new Error('조우에 적이 필요합니다');
        const hidden = game.visible.map(
          /** 두 비교 시계에 공통으로 적용할 비가시 지도를 준비한다. */
          (row) => row.map(
            /** 적의 위치 차이를 화면에서 구별할 수 없게 각 칸을 숨긴다. */
            () => false));
        const first = createExperimentalClock({ ...game, visible: hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden-a', pos: { x: 3, y: 3 } }] }] });
        const second = createExperimentalClock({ ...game, visible: hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden-b', pos: { x: 7, y: 7 } }] }] });
        expect(observeExperimentalClock(first, content)).toEqual(observeExperimentalClock(second, content));
      });
  });
