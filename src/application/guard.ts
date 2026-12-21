import { z } from 'zod';
import type { ContentPack, SkillDefinition } from '../content/schema.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import {
  applyStatusToActor,
  effectiveDefense,
  effectiveMeleePower,
  effectiveStats,
  rangedDamage,
  resolveKnockback,
} from '../engine/tactics.ts';
import type { Actor, Coord, GameEvent, GameState } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { staggerMs } from './pressure.ts';
import { wingOf } from '../engine/stature.ts';

export const guardStyleSchema = z.enum(['deflect', 'shield']);
export type GuardStyle = z.infer<typeof guardStyleSchema>;

export const guardSchema = z.strictObject({
  startedAt: z.number().int().nonnegative(),
  perfectUntil: z.number().int().nonnegative(),
  endsAt: z.number().int().nonnegative(),
  style: guardStyleSchema,
  skillId: z.string().min(1),
});
export type GuardState = z.infer<typeof guardSchema>;

export type GuardAttackKind = 'melee' | 'arrow' | 'heavy_ranged' | 'unblockable';

export const guardTiming = {
  deflect: {
    durationMs: 650,
    basePerfectMs: 280,
    maxPerfectMs: 340,
    blockMultiplier: 0.5,
    staggerNormalMs: 1300,
    staggerStrongMs: 750,
    riposteDurationMs: 2500,
    riposteMultiplier: 1.35,
    staminaRefund: 2,
    recoveryMs: 350,
    hitstopMs: 95,
  },
  shield: {
    durationMs: 750,
    perfectMs: 240,
    blockMultiplier: 0.35,
    heavyRangedBlockMultiplier: 0.6,
    shockwaveRadius: 1.4,
    staminaRefund: 3,
    recoveryMs: 400,
    hitstopMs: 110,
  },
} as const;

/** 스킬 데이터에서 방어 자세 종류를 읽는다. 일반 기술은 undefined다. */
export function guardStyleForSkill(skill: Pick<SkillDefinition, 'effects'> | undefined): GuardStyle | undefined {
  if (!skill) return undefined;
  const effect = skill.effects.find(/** 데이터로 선언한 guard 효과만 읽는다. */ entry => entry.type === 'guard');
  return effect?.type === 'guard' ? effect.style : undefined;
}

/** 현재 유효 민첩에 따른 쳐내기 퍼펙트 윈도우 길이를 계산한다. */
export function deflectPerfectMs(player: Actor): number {
  const dex = effectiveStats(player).dex;
  const bonus = Math.min(60, Math.max(0, dex - 8) * 10);
  return Math.min(guardTiming.deflect.maxPerfectMs, guardTiming.deflect.basePerfectMs + bonus);
}

/** 스킬 데이터에서 방어 자세 보너스(명경지수 등)를 읽는다. */
export function guardEffectOf(skill: Pick<SkillDefinition, 'effects'> | undefined) {
  if (!skill) return undefined;
  const effect = skill.effects.find(/** 데이터로 선언한 guard 효과만 읽는다. */ entry => entry.type === 'guard');
  return effect?.type === 'guard' ? effect : undefined;
}

/** 방어 자세를 시작할 시각 정보를 만든다. */
export function createGuardState(
  state: ExperimentalClockState,
  skillId: string,
  style: GuardStyle,
  bonusPerfectMs = 0,
): GuardState {
  const duration = style === 'deflect' ? guardTiming.deflect.durationMs : guardTiming.shield.durationMs;
  const perfect = style === 'deflect'
    ? deflectPerfectMs(state.game.player) + bonusPerfectMs
    : guardTiming.shield.perfectMs + bonusPerfectMs;
  return {
    startedAt: state.timeMs,
    perfectUntil: state.timeMs + perfect,
    endsAt: state.timeMs + duration,
    style,
    skillId,
  };
}

/** 현재 시각에 유효한 방어 자세만 반환한다. */
export function activeGuard(state: ExperimentalClockState): GuardState | undefined {
  if (state.rules < 85 || !state.guard) return undefined;
  return state.timeMs < state.guard.endsAt ? state.guard : undefined;
}

/** 공개 관찰용 반격 버프 종료 시각. 만료되었으면 undefined다. */
export function activeRiposteUntil(state: ExperimentalClockState): number | undefined {
  if (state.rules < 85 || state.riposteUntil === undefined) return undefined;
  return state.timeMs <= state.riposteUntil ? state.riposteUntil : undefined;
}

/** 공격자가 보스·정예·특수 체형·돌진·발도 중이면 강적으로 간주해 경직/밀침을 줄인다. */
export function isStrongEnemy(actor: Actor | undefined, entry: ExperimentalClockState['enemies'][number] | undefined): boolean {
  if (!actor) return false;
  if (actor.isBoss || actor.tier === 'boss' || actor.tier === 'elite' || actor.stature || actor.eliteTrait) return true;
  if (actor.flight || wingOf(actor) || actor.company?.rank === 'captain' || actor.pendingTelegraph) return true;
  return Boolean(entry?.windup?.rush || entry?.windup?.draw);
}

/** 현재 자세로 방어했을 때의 판정과 경감 비율을 계산한다. */
export function evaluateGuard(
  guard: GuardState,
  now: number,
  kind: GuardAttackKind,
): { readonly result: 'block' | 'perfect'; readonly multiplier: number } | undefined {
  if (now >= guard.endsAt || kind === 'unblockable') return undefined;
  if (kind === 'heavy_ranged' && guard.style !== 'shield') return undefined;
  if (now <= guard.perfectUntil) return { result: 'perfect', multiplier: 0 };
  if (guard.style === 'deflect') return { result: 'block', multiplier: guardTiming.deflect.blockMultiplier };
  return {
    result: 'block',
    multiplier: kind === 'heavy_ranged' ? guardTiming.shield.heavyRangedBlockMultiplier : guardTiming.shield.blockMultiplier,
  };
}

/**
 * 퍼펙트 방어 성공 시 스태미나 환급, 반격 버프, 쿨다운 단축, 공격자 경직/밀침·기절, 충격파를 적용한다.
 * @returns 갱신된 상태와 추가로 공개할 사건 목록.
 */
function applyPerfectBonus(
  state: ExperimentalClockState,
  guard: GuardState,
  attackerId: string,
  kind: GuardAttackKind,
  content: ContentPack,
  events: GameEvent[],
  canPush?: (target: Actor, from: Coord, to: Coord) => boolean,
): ExperimentalClockState {
  const floor = getCurrentFloorState(state.game);
  const attacker = floor.enemies.find(/** 공격자를 현재 층에서 찾는다. */ e => e.id === attackerId);
  const entry = state.enemies.find(/** 공격자 행동 일정을 조회한다. */ e => e.id === attackerId);
  const strong = isStrongEnemy(attacker, entry);
  const refund = guard.style === 'deflect' ? guardTiming.deflect.staminaRefund : guardTiming.shield.staminaRefund;

  let player: Actor = {
    ...state.game.player,
    stamina: Math.min(state.game.player.maxStamina, state.game.player.stamina + refund),
  };
  let enemies = state.enemies;
  let floorEnemies = floor.enemies;
  let riposteUntil = state.riposteUntil;

  if (guard.style === 'deflect') {
    riposteUntil = state.timeMs + guardTiming.deflect.riposteDurationMs;
    const currentCd = player.cooldowns[guard.skillId] ?? 0;
    const nextCd = Math.max(0, Math.ceil(currentCd / 2) - 1);
    const cooldowns = { ...player.cooldowns };
    if (nextCd > 0) cooldowns[guard.skillId] = nextCd;
    else delete cooldowns[guard.skillId];
    player = { ...player, cooldowns };
    if (entry && attacker && attacker.hp > 0 && kind === 'melee') {
      const duration = strong ? guardTiming.deflect.staggerStrongMs : guardTiming.deflect.staggerNormalMs;
      enemies = enemies.map(/** 쳐내기당한 공격자의 다음 준비를 늦춘다. */ step =>
        step.id !== attackerId ? step : {
          ...step, phase: 'ready', at: state.timeMs + duration, staggerAt: state.timeMs, windup: undefined,
        });
    }
  } else {
    // 전사 방패 저스트 디펜스: 반경 1.4칸 충격파(약한 피해+중단) 후 근접 일반 공격자 1칸 밀침 + 기절 1턴
    const shockDamage = Math.max(2, Math.floor(effectiveMeleePower(player) * 0.4));
    const shockTargets = floorEnemies.filter(/** 반경 안에서 시야가 열린 생존 적을 모은다. */ e =>
      e.hp > 0 &&
      Math.hypot(e.pos.x - player.pos.x, e.pos.y - player.pos.y) <= guardTiming.shield.shockwaveRadius &&
      clearPath(floor.map.tiles, player.pos, e.pos));
    for (const target of shockTargets) {
      const def = effectiveDefense(target, content);
      const dmg = Math.max(1, shockDamage - def);
      const hp = Math.max(0, target.hp - dmg);
      events.push({
        type: 'attacked',
        attackerId: player.id,
        attackerName: player.name,
        targetId: target.id,
        targetName: target.name,
        damage: dmg,
        targetHpAfter: hp,
      });
      if (!hp) {
        events.push({ type: 'actor_died', actorId: target.id, actorName: target.name, byActorId: player.id });
      }
      floorEnemies = floorEnemies.map(/** 충격파 피해를 받은 적을 갱신한다. */ e => e.id === target.id ? { ...e, hp } : e);
      const targetEntry = enemies.find(/** 중단 여부를 판단할 대상 일정을 찾는다. */ step => step.id === target.id);
      if (hp > 0 && targetEntry && !isStrongEnemy(target, targetEntry)) {
        enemies = enemies.map(/** 충격파로 준비 중이던 일반 적을 중단한다. */ step =>
          step.id !== target.id || !step.windup ? step : {
            ...step, phase: 'ready', at: state.timeMs + staggerMs, staggerAt: state.timeMs, windup: undefined,
          });
      }
    }
    const afterShock = floorEnemies.find(/** 충격파 뒤에도 살아 있는 근접 공격자를 찾는다. */ e => e.id === attackerId);
    if (kind === 'melee' && afterShock && afterShock.hp > 0 && !strong) {
      let target = afterShock;
      if (canPush) {
        target = resolveKnockback(player.pos, target, 1, { ...floor, enemies: floorEnemies }, [], events, canPush);
      }
      target = applyStatusToActor(target, 'stunned', 1, events, { kind: 'actor', actorId: player.id, actorName: player.name });
      floorEnemies = floorEnemies.map(/** 밀침·기절이 적용된 공격자만 교체한다. */ e => e.id === attackerId ? target : e);
      enemies = enemies.map(/** 밀려난 공격자의 준비 예약을 지운다. */ step =>
        step.id !== attackerId ? step : {
          ...step, phase: 'ready', at: state.timeMs + staggerMs, staggerAt: state.timeMs, windup: undefined,
          from: target.pos !== afterShock.pos ? afterShock.pos : step.from,
        });
    }
  }

  const nextFloors = state.game.floors.map(/** 현재 층의 적 목록만 교체한다. */ f => f === floor ? { ...floor, enemies: floorEnemies } : f);
  const game: GameState = { ...state.game, player, floors: nextFloors, eventLog: [...state.game.eventLog, ...events] };
  return { ...state, game, enemies, riposteUntil, publicEvents: [...state.publicEvents, ...events] };
}

/**
 * 방어 자세가 유효하면 투사체·돌진·발도 등의 피해를 경감하거나 무효화한다.
 * 방어 불가이거나 자세가 없으면 undefined를 돌려 기존 피해 처리를 이어 가게 한다.
 */
export function interceptVolleyWithGuard(
  state: ExperimentalClockState,
  attackerId: string,
  attackerName: string,
  power: number,
  content: ContentPack,
  kind: GuardAttackKind,
  isRanged: boolean,
  distance?: number,
  canPush?: (target: Actor, from: Coord, to: Coord) => boolean,
): ExperimentalClockState | undefined {
  const guard = activeGuard(state);
  if (!guard) return undefined;
  const verdict = evaluateGuard(guard, state.timeMs, kind);
  if (!verdict) return undefined;

  const actor = state.game.player;
  const defense = effectiveDefense(actor, content);
  const rawDamage = distance === undefined ? Math.max(1, power - defense) : rangedDamage(power, defense, distance);
  const damage = verdict.result === 'perfect' ? 0 : Math.max(1, Math.round(rawDamage * verdict.multiplier));
  const prevented = Math.max(0, rawDamage - damage);
  const staminaRefund = verdict.result === 'perfect'
    ? (guard.style === 'deflect' ? guardTiming.deflect.staminaRefund : guardTiming.shield.staminaRefund)
    : 0;
  const hp = Math.max(0, actor.hp - damage);
  const events: GameEvent[] = [{
    type: 'guard_resolved',
    style: guard.style,
    result: verdict.result,
    attackerId,
    attackerName,
    prevented,
    damage,
    staminaRefund,
  }];
  if (damage > 0) {
    events.push({
      type: 'attacked',
      attackerId,
      attackerName,
      targetId: actor.id,
      targetName: actor.name,
      damage,
      targetHpAfter: hp,
      isRanged,
    });
  }
  if (!hp) {
    events.push({ type: 'actor_died', actorId: actor.id, actorName: actor.name, byActorId: attackerId },
      { type: 'defeat_slain', turn: state.game.turn });
  }
  const baseGame: GameState = {
    ...state.game,
    player: { ...actor, hp },
    eventLog: [...state.game.eventLog, ...events],
    ...(!hp && { status: 'defeat', deathCause: { kind: 'direct_attack', attackerId, attackerName, damage, isRanged } }),
  };
  const next: ExperimentalClockState = {
    ...state,
    game: baseGame,
    publicEvents: [...state.publicEvents, ...events],
  };
  return verdict.result === 'perfect'
    ? applyPerfectBonus(next, guard, attackerId, kind, content, [], canPush)
    : next;
}

/**
 * runSingleEnemyTurn이 이미 적용한 직접 타격을 가드로 후처리해 클래식 엔진을 건드리지 않는다.
 */
export function adjustEnemyTurnWithGuard(
  before: ExperimentalClockState,
  after: ExperimentalClockState,
  attackerId: string,
  content: ContentPack,
  canPush?: (target: Actor, from: Coord, to: Coord) => boolean,
): ExperimentalClockState {
  const guard = activeGuard(before);
  if (!guard) return after;
  const delta = after.game.eventLog.slice(before.game.eventLog.length);
  if (delta.some(/** 범위 예고 폭발은 방어할 수 없다. */ e => e.type === 'telegraph_executed')) return after;
  const hitEvent = delta.find(
    /** 해당 적이 플레이어를 직접 맞힌 첫 공격 사건만 조정한다. */
    e => e.type === 'attacked' && e.attackerId === attackerId && e.targetId === before.game.player.id && e.damage > 0);
  if (hitEvent?.type !== 'attacked') return after;

  const kind: GuardAttackKind = hitEvent.isRanged ? 'arrow' : 'melee';
  const verdict = evaluateGuard(guard, before.timeMs, kind);
  if (!verdict) return after;

  const rawDamage = hitEvent.damage;
  const finalDamage = verdict.result === 'perfect' ? 0 : Math.max(1, Math.round(rawDamage * verdict.multiplier));
  const prevented = Math.max(0, rawDamage - finalDamage);
  const staminaRefund = verdict.result === 'perfect'
    ? (guard.style === 'deflect' ? guardTiming.deflect.staminaRefund : guardTiming.shield.staminaRefund)
    : 0;
  const hp = Math.min(after.game.player.maxHp, after.game.player.hp + prevented);
  const survived = after.game.status === 'defeat' && hp > 0;
  const guardEvent: GameEvent = {
    type: 'guard_resolved',
    style: guard.style,
    result: verdict.result,
    attackerId: hitEvent.attackerId,
    attackerName: hitEvent.attackerName,
    prevented,
    damage: finalDamage,
    staminaRefund,
  };
  const updatedLog = after.game.eventLog.filter(/** 방어 덕분에 살아난 경우 사망·패배 사건을 제거한다. */ e =>
    !(survived && ((e.type === 'actor_died' && e.actorId === after.game.player.id) || e.type === 'defeat_slain')))
    .map(/** 기존 공격 사건의 피해를 경감 결과로 고친다. */ e =>
      e === hitEvent ? { ...e, damage: finalDamage, targetHpAfter: hp } : e);
  const updatedGame: GameState = {
    ...after.game,
    player: { ...after.game.player, hp },
    status: survived ? 'playing' : after.game.status,
    deathCause: survived ? undefined : after.game.deathCause,
    eventLog: [...updatedLog, guardEvent],
  };
  const updatedPublic = after.publicEvents.filter(/** 공개 사건에서도 무효화된 사망·패배를 정리한다. */ e =>
    !(survived && ((e.type === 'actor_died' && e.actorId === after.game.player.id) || e.type === 'defeat_slain')));
  const next: ExperimentalClockState = {
    ...after,
    game: updatedGame,
    publicEvents: [...updatedPublic, guardEvent],
  };
  return verdict.result === 'perfect'
    ? applyPerfectBonus(next, guard, attackerId, kind, content, [], canPush)
    : next;
}

/**
 * 쳐내기 반격 버프(riposteUntil)가 살아 있으면 플레이어의 첫 공격 피해에 +35%를 더하고 소모한다.
 */
export function applyRiposteBonus(before: ExperimentalClockState, after: ExperimentalClockState): ExperimentalClockState {
  if (before.rules < 85 || before.riposteUntil === undefined || before.timeMs > before.riposteUntil) {
    return after.riposteUntil !== undefined && after.timeMs > after.riposteUntil
      ? { ...after, riposteUntil: undefined }
      : after;
  }
  const delta = after.game.eventLog.slice(before.game.eventLog.length);
  const firstHit = delta.find(
    /** 반격 버프를 소비할 플레이어의 첫 유효 타격을 찾는다. */
    e => e.type === 'attacked' && e.attackerId === before.game.player.id && e.damage > 0);
  if (firstHit?.type !== 'attacked') return after;

  const extra = Math.max(1, Math.round(firstHit.damage * (guardTiming.deflect.riposteMultiplier - 1)));
  const floor = getCurrentFloorState(after.game);
  const target = floor.enemies.find(/** 추가 반격 피해를 받을 대상을 찾는다. */ e => e.id === firstHit.targetId);
  if (!target || target.hp <= 0) return { ...after, riposteUntil: undefined };

  const appliedExtra = Math.min(target.hp, extra);
  const nextHp = target.hp - appliedExtra;
  const totalDamage = firstHit.damage + appliedExtra;
  const killEvents: GameEvent[] = nextHp <= 0
    ? [{ type: 'actor_died', actorId: target.id, actorName: target.name, byActorId: before.game.player.id }]
    : [];
  const nextFloors = after.game.floors.map(/** 반격으로 HP가 바뀐 적을 반영한다. */ f => f === floor ? {
    ...floor,
    enemies: floor.enemies.map(e => e.id === target.id ? { ...e, hp: nextHp } : e),
  } : f);
  const nextLog = [
    ...after.game.eventLog.map(e => e === firstHit ? { ...e, damage: totalDamage, targetHpAfter: nextHp } : e),
    ...killEvents,
  ];
  const nextPublic = [
    ...after.publicEvents.map(e =>
      e.type === 'attacked' && e.attackerId === firstHit.attackerId && e.targetId === firstHit.targetId && e.damage === firstHit.damage
        ? { ...e, damage: totalDamage, targetHpAfter: nextHp }
        : e),
    ...killEvents,
  ];
  return {
    ...after,
    riposteUntil: undefined,
    game: { ...after.game, floors: nextFloors, eventLog: nextLog },
    publicEvents: nextPublic,
  };
}
