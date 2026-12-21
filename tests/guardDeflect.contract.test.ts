import { describe, expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { currentClockRules, type ClockRules } from '../src/application/clockRules.ts';
import {
  advanceExperimentalClock,
  createExperimentalClock,
  observeExperimentalClock,
  setExperimentalPaused,
  startAdventure,
  submitClockIntent,
} from '../src/application/experimentalClock.ts';
import {
  applyRiposteBonus,
  createGuardState,
  deflectPerfectMs,
  evaluateGuard,
  guardStyleForSkill,
  guardTiming,
  interceptVolleyWithGuard,
} from '../src/application/guard.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Actor } from '../src/engine/types.ts';

const content = getNodeContentPack();

/** 테스트용 기본 모험 상태를 생성하고 플레이어 옆에 적을 배치한다. */
function setupDuel(classId: 'swordsman' | 'warrior', rules: ClockRules = currentClockRules, enemyPatch?: Partial<Actor>) {
  const base = createNewRun('guard-test', content, undefined, 'deep_gauntlet', classId);
  const px = base.player.pos.x;
  const py = base.player.pos.y;
  const enemyPos = { x: px, y: py - 1 };
  const dummy: Actor = {
    id: 'test-enemy',
    kind: 'skeleton',
    name: '시험 해골',
    pos: enemyPos,
    hp: 30,
    maxHp: 30,
    stamina: 0,
    maxStamina: 0,
    mana: 0,
    maxMana: 0,
    attack: 12,
    defense: 0,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 100,
    gold: 0,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
    ...enemyPatch,
  };
  const updatedFloors = base.floors.map((f, idx) =>
    idx === 0
      ? {
          ...f,
          enemies: [dummy],
          map: {
            ...f.map,
            tiles: f.map.tiles.map((row, ry) =>
              ry >= py - 3 && ry <= py + 1
                ? row.map((tile, rx) => (rx >= px - 2 && rx <= px + 2 ? 'floor' : tile))
                : row,
            ),
          },
        }
      : f,
  );
  const visible = base.visible.map((row, ry) =>
    row.map((v, rx) => (Math.hypot(rx - px, ry - py) <= 4 ? true : v)),
  );
  const game = { ...base, floors: updatedFloors, visible, player: { ...base.player, hp: base.player.maxHp } };
  return createExperimentalClock(game, rules);
}

describe('검사 확장 2/6: 공용 막기·쳐내기(검사) 및 방패 저스트 디펜스(전사)', () => {
  it('스킬 데이터에서 guard 스타일을 읽고 DEX 보정 퍼펙트 윈도우 상한(340ms)을 지킨다', () => {
    expect(guardStyleForSkill(content.skills.get('katana_deflect'))).toBe('deflect');
    expect(guardStyleForSkill(content.skills.get('iron_guard'))).toBe('shield');
    expect(guardStyleForSkill(content.skills.get('cleave_strike'))).toBeUndefined();

    const state = setupDuel('swordsman');
    const bare = { ...state.game.player, equippedWeapon: null, equippedArmor: null };
    expect(deflectPerfectMs({ ...bare, stats: { str: 8, dex: 8, int: 3 } })).toBe(280);
    // 시작 장비(수련용 카타나 +1, 가죽 갑옷 +1)로 유효 민첩 10 => 300ms
    expect(deflectPerfectMs({ ...state.game.player, stats: { str: 8, dex: 8, int: 3 } })).toBe(300);
    expect(deflectPerfectMs({ ...bare, stats: { str: 8, dex: 11, int: 3 } })).toBe(310);
    expect(deflectPerfectMs({ ...bare, stats: { str: 8, dex: 20, int: 3 } })).toBe(340);
  });

  it('검사 쳐내기: 퍼펙트(피해 0·경직 1300ms·반격 +35%·STA +2·쿨 단축)와 일반 막기(50% 경감)를 구분한다', () => {
    const start = setupDuel('swordsman');
    const guarded = submitClockIntent(start, { kind: 'self', skillId: 'katana_deflect' }, content);
    expect(guarded.ok).toBe(true);
    if (!guarded.ok) return;

    const obs = observeExperimentalClock(guarded.state, content).observation;
    expect(obs.guard).toMatchObject({
      style: 'deflect',
      startedAt: 0,
      endsAt: guardTiming.deflect.durationMs,
    });
    const perfectUntil = obs.guard?.perfectUntil ?? 0;
    expect(perfectUntil).toBeGreaterThanOrEqual(280);
    expect(perfectUntil).toBeLessThanOrEqual(340);

    // 퍼펙트 윈도우 내 피격
    const hpBefore = guarded.state.game.player.hp;
    const staBefore = guarded.state.game.player.stamina;
    const perfectHit = interceptVolleyWithGuard(
      { ...guarded.state, timeMs: 120 },
      'test-enemy',
      '시험 해골',
      15,
      content,
      'melee',
      false,
    );
    expect(perfectHit).toBeDefined();
    if (!perfectHit) return;
    expect(perfectHit.game.player.hp).toBe(hpBefore);
    expect(perfectHit.game.player.stamina).toBe(Math.min(perfectHit.game.player.maxStamina, staBefore + 2));
    expect(perfectHit.riposteUntil).toBe(120 + guardTiming.deflect.riposteDurationMs);
    expect(perfectHit.enemies.find(e => e.id === 'test-enemy')?.at).toBe(120 + 1300);
    expect(perfectHit.game.player.cooldowns.katana_deflect).toBeUndefined();
    expect(perfectHit.publicEvents.some(e => e.type === 'guard_resolved' && e.result === 'perfect')).toBe(true);

    // 반격 버프(+35%) 소모 확인
    const afterBaseHit = {
      ...perfectHit,
      game: {
        ...perfectHit.game,
        eventLog: [
          ...perfectHit.game.eventLog,
          {
            type: 'attacked' as const,
            attackerId: perfectHit.game.player.id,
            attackerName: perfectHit.game.player.name,
            targetId: 'test-enemy',
            targetName: '시험 해골',
            damage: 10,
            targetHpAfter: 20,
          },
        ],
        floors: perfectHit.game.floors.map((f, idx) =>
          idx === 0 ? { ...f, enemies: f.enemies.map(e => e.id === 'test-enemy' ? { ...e, hp: 20 } : e) } : f),
      },
    };
    const riposted = applyRiposteBonus(perfectHit, afterBaseHit);
    expect(riposted.riposteUntil).toBeUndefined();
    expect(getCurrentFloorState(riposted.game).enemies.find(e => e.id === 'test-enemy')?.hp).toBe(16);

    // 일반 막기(퍼펙트 이후 ~ endsAt 이전): 물리 피해 50% 경감
    const normalBlock = interceptVolleyWithGuard(
      { ...guarded.state, timeMs: perfectUntil + 50 },
      'test-enemy',
      '시험 해골',
      15,
      content,
      'melee',
      false,
    );
    expect(normalBlock).toBeDefined();
    if (!normalBlock) return;
    expect(normalBlock.game.player.hp).toBeLessThan(hpBefore);
    expect(normalBlock.game.player.hp).toBeGreaterThan(hpBefore - (15 - 3));
    expect(normalBlock.publicEvents.some(e => e.type === 'guard_resolved' && e.result === 'block')).toBe(true);
  });

  it('강적은 퍼펙트 쳐내기 경직이 750ms로 줄고 방패 저스트 디펜스 밀침·기절에 면역이다', () => {
    const bossStart = setupDuel('swordsman', currentClockRules, { isBoss: true, tier: 'boss' });
    const g1 = submitClockIntent(bossStart, { kind: 'self', skillId: 'katana_deflect' }, content);
    if (!g1.ok) throw new Error('deflect 실패');
    const hit1 = interceptVolleyWithGuard({ ...g1.state, timeMs: 100 }, 'test-enemy', '보스', 14, content, 'melee', false);
    expect(hit1?.enemies.find(e => e.id === 'test-enemy')?.at).toBe(100 + 750);

    const wStart = setupDuel('warrior', currentClockRules, { isBoss: true, tier: 'boss' });
    const g2 = submitClockIntent(wStart, { kind: 'self', skillId: 'iron_guard' }, content);
    if (!g2.ok) throw new Error('iron_guard 실패');
    const hit2 = interceptVolleyWithGuard({ ...g2.state, timeMs: 100 }, 'test-enemy', '보스', 14, content, 'melee', false);
    const bossAfter = hit2?.game.floors[0]?.enemies.find(e => e.id === 'test-enemy');
    expect(bossAfter?.statuses.some(s => s.statusId === 'stunned')).toBe(false);
  });

  it('전사 방패 저스트 디펜스: 장궁·탄막 차단, 근접 밀침·기절·충격파, STA +3 환급을 수행한다', () => {
    const wStart = setupDuel('warrior');
    const guarded = submitClockIntent(wStart, { kind: 'self', skillId: 'iron_guard' }, content);
    expect(guarded.ok).toBe(true);
    if (!guarded.ok) return;

    const guard = guarded.state.guard;
    expect(guard?.style).toBe('shield');
    if (!guard) return;

    // 일반 막기 시 장궁/탄막 40% 경감 (deflect는 차단 불가)
    expect(evaluateGuard(guard, 400, 'heavy_ranged')).toEqual({ result: 'block', multiplier: 0.6 });
    const deflectGuard = createGuardState(setupDuel('swordsman'), 'katana_deflect', 'deflect');
    expect(evaluateGuard(deflectGuard, 100, 'heavy_ranged')).toBeUndefined();
    expect(evaluateGuard(deflectGuard, 100, 'unblockable')).toBeUndefined();
    expect(evaluateGuard(guard, 100, 'unblockable')).toBeUndefined();

    // 퍼펙트 저스트 디펜스: 피해 0, STA +3, 일반 근접 적 밀침 + 기절 + 충격파
    const hpBefore = guarded.state.game.player.hp;
    const staBefore = guarded.state.game.player.stamina;
    const enemyBefore = getCurrentFloorState(guarded.state.game).enemies[0];
    if (!enemyBefore) throw new Error('적 누락');
    const pushed = interceptVolleyWithGuard(
      { ...guarded.state, timeMs: 100 },
      'test-enemy',
      '시험 해골',
      14,
      content,
      'melee',
      false,
      undefined,
      () => true,
    );
    expect(pushed).toBeDefined();
    if (!pushed) return;
    expect(pushed.game.player.hp).toBe(hpBefore);
    expect(pushed.game.player.stamina).toBe(Math.min(pushed.game.player.maxStamina, staBefore + 3));
    const enemyAfter = getCurrentFloorState(pushed.game).enemies.find(e => e.id === 'test-enemy');
    expect(enemyAfter?.pos).not.toEqual(enemyBefore.pos);
    expect(enemyAfter?.statuses.some(s => s.statusId === 'stunned')).toBe(true);
    expect(enemyAfter?.hp).toBeLessThan(enemyBefore.hp);
  });

  it('회복(후딜) 중 가드 캔슬은 허용하고 선딜(pendingAction) 중 캔슬은 거부한다', () => {
    const start = setupDuel('swordsman');
    // 선딜 진행 중: 거부(busy)
    const duringWindup = {
      ...start,
      playerReadyAt: 520,
      pendingAction: { kind: 'melee' as const, targetId: 'test-enemy', impactAt: 165 },
    };
    expect(submitClockIntent(duringWindup, { kind: 'self', skillId: 'katana_deflect' }, content)).toEqual({
      ok: false,
      reason: 'busy',
    });

    // 후딜(recovery) 구간: 즉시 가드 캔슬 허용
    const duringRecovery = {
      ...start,
      timeMs: 250,
      playerReadyAt: 520,
      pendingAction: undefined,
    };
    const canceled = submitClockIntent(duringRecovery, { kind: 'self', skillId: 'katana_deflect' }, content);
    expect(canceled.ok).toBe(true);
    if (!canceled.ok) return;
    expect(canceled.state.guard?.startedAt).toBe(250);
  });

  it('저장·복원 및 정지·재개 중 guard와 riposteUntil이 보존되고 구 규칙(<85)에는 생성되지 않는다', () => {
    const start = setupDuel('swordsman');
    const guarded = submitClockIntent(start, { kind: 'self', skillId: 'katana_deflect' }, content);
    if (!guarded.ok) throw new Error('deflect 실패');
    const withRiposte = { ...guarded.state, riposteUntil: 2600 };
    const paused = setExperimentalPaused(withRiposte, true);
    const decoded = decodeAdventure(encodeAdventure(paused), content);
    expect(decoded?.state.guard).toEqual(paused.guard);
    expect(decoded?.state.riposteUntil).toBe(2600);
    const resumed = setExperimentalPaused(decoded?.state ?? paused, false);
    const advanced = advanceExperimentalClock(resumed, 100, content);
    expect(advanced.ok).toBe(true);
    if (!advanced.ok) return;
    expect(observeExperimentalClock(advanced.state, content).observation.guard?.style).toBe('deflect');
    expect(observeExperimentalClock(advanced.state, content).observation.riposteUntil).toBe(2600);

    // 구 규칙 84에서는 iron_guard가 guard 상태를 만들지 않음
    const legacy = startAdventure(createNewRun('legacy-guard', content, undefined, 'deep_gauntlet', 'warrior'), content, 84);
    const legacyRes = submitClockIntent(legacy, { kind: 'self', skillId: 'iron_guard' }, content);
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.state.guard).toBeUndefined();
      expect(legacyRes.state.pendingAction?.kind).toBe('ranged');
    }
  });
});
