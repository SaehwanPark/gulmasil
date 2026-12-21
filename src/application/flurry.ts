import type { ContentPack, SkillDefinition } from '../content/schema.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { effectiveDefense, effectiveMeleePower, isActorStunned } from '../engine/tactics.ts';
import type { Actor, GameEvent, GameState } from '../engine/types.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

export interface MultiHitSpec {
  readonly multipliers: readonly number[];
  readonly armorPierce: number;
  readonly finisherArmorPierce: number;
}

/** 스킬 데이터에서 다단 연속베기 사양을 읽는다. */
export function multiHitSpecOf(skill: Pick<SkillDefinition, 'effects'> | undefined): MultiHitSpec | undefined {
  if (!skill) return undefined;
  const effect = skill.effects.find(/** 데이터로 선언한 multi_hit 효과만 읽는다. */ entry => entry.type === 'multi_hit');
  return effect?.type === 'multi_hit'
    ? {
        multipliers: effect.multipliers,
        armorPierce: effect.armorPierce,
        finisherArmorPierce: effect.finisherArmorPierce,
      }
    : undefined;
}

/** 스킬 피해 효과의 방어 무시 비율을 읽는다. */
export function armorPierceOf(skill: Pick<SkillDefinition, 'effects'> | undefined): number {
  if (!skill) return 0;
  const effect = skill.effects.find(/** damage 효과에 명시된 방어 무시 비율을 읽는다. */ entry => entry.type === 'damage');
  return effect?.type === 'damage' ? (effect.armorPierce ?? 0) : 0;
}

/** 처치 시 쿨다운 초기화 여부를 읽는다. */
export function resetsCooldownOnKill(skill: Pick<SkillDefinition, 'effects'> | undefined): boolean {
  if (!skill) return false;
  return skill.effects.some(
    /** damage 효과에 resetCooldownOnKill이 지정됐는지 확인한다. */
    entry => entry.type === 'damage' && entry.resetCooldownOnKill === true);
}

/**
 * 다단 연속베기 각 타격을 독립 사건으로 처리한다. 대상 사망 시 남은 타격은 안전하게 중단된다.
 */
export function executeMultiHitSkill(
  state: ExperimentalClockState,
  skill: SkillDefinition,
  targetId: string,
  content: ContentPack,
): { readonly state: ExperimentalClockState; readonly outcome: 'hit' | 'miss' | 'interrupted' } {
  const spec = multiHitSpecOf(skill);
  if (!spec || isActorStunned(state.game.player, content)) {
    return { state, outcome: 'interrupted' };
  }
  const player = state.game.player;
  if (player.stamina < skill.cost.stamina || player.mana < skill.cost.mana || (player.cooldowns[skill.id] ?? 0) > 0) {
    return { state, outcome: 'miss' };
  }
  const floor = getCurrentFloorState(state.game);
  const initialTarget = floor.enemies.find(/** 살아 있는 지정 대상을 찾는다. */ e => e.id === targetId && e.hp > 0);
  if (!initialTarget) return { state, outcome: 'miss' };

  const power = effectiveMeleePower(player);
  const def = effectiveDefense(initialTarget, content);
  const events: GameEvent[] = [{
    type: 'skill_used',
    actorId: player.id,
    skillId: skill.id,
    skillName: skill.name,
    targetPos: initialTarget.pos,
  }];

  let hp = initialTarget.hp;
  for (let i = 0; i < spec.multipliers.length; i += 1) {
    if (hp <= 0) break;
    const mult = spec.multipliers[i] ?? 1;
    const isFinisher = i === spec.multipliers.length - 1;
    const pierce = isFinisher ? spec.finisherArmorPierce : spec.armorPierce;
    const mitigated = Math.round(def * (1 - pierce));
    const damage = Math.max(1, Math.round(power * mult) - mitigated);
    hp = Math.max(0, hp - damage);
    events.push({
      type: 'attacked',
      attackerId: player.id,
      attackerName: player.name,
      targetId: initialTarget.id,
      targetName: initialTarget.name,
      damage,
      targetHpAfter: hp,
    });
    if (hp <= 0) {
      events.push({
        type: 'actor_died',
        actorId: initialTarget.id,
        actorName: initialTarget.name,
        byActorId: player.id,
      });
      break;
    }
  }

  const nextCooldowns = { ...player.cooldowns };
  if (skill.cooldown > 0) nextCooldowns[skill.id] = skill.cooldown;
  const nextPlayer: Actor = {
    ...player,
    stamina: Math.max(0, player.stamina - skill.cost.stamina),
    mana: Math.max(0, player.mana - skill.cost.mana),
    cooldowns: nextCooldowns,
  };
  const nextFloors = state.game.floors.map(/** 다단 타격 결과를 현재 층에 반영한다. */ f =>
    f === floor ? {
      ...floor,
      enemies: floor.enemies.map(e => e.id === initialTarget.id ? { ...e, hp } : e),
    } : f);
  const game: GameState = {
    ...state.game,
    player: nextPlayer,
    turn: state.game.turn + 1,
    floors: nextFloors,
    eventLog: [...state.game.eventLog, ...events],
  };
  return {
    state: {
      ...state,
      game,
      lastRangedOutcome: { outcome: 'hit', timeMs: state.timeMs },
      publicEvents: [...state.publicEvents, ...events],
    },
    outcome: 'hit',
  };
}

/**
 * 모험 모드 기본 근접 공격에 무기 extraMeleeHit(백철의 발도검·거인 도끼·해골왕의 낫)을 연결한다.
 */
export function applyExtraMeleeHit(
  before: ExperimentalClockState,
  after: ExperimentalClockState,
  content: ContentPack,
): ExperimentalClockState {
  if (before.rules < 87) return after;
  const extraCount = before.game.player.equippedWeapon?.extraMeleeHit ?? 0;
  if (extraCount <= 0) return after;
  const delta = after.game.eventLog.slice(before.game.eventLog.length);
  const firstHit = delta.find(
    /** 추가 타격을 잇기 위한 플레이어의 첫 유효 근접 타격을 찾는다. */
    e => e.type === 'attacked' && e.attackerId === before.game.player.id && e.damage > 0);
  if (firstHit?.type !== 'attacked') return after;

  const floor = getCurrentFloorState(after.game);
  const target = floor.enemies.find(/** 첫 타격 이후에도 살아 있는 대상을 찾는다. */ e => e.id === firstHit.targetId && e.hp > 0);
  if (!target) return after;

  const power = effectiveMeleePower(after.game.player);
  const def = effectiveDefense(target, content);
  const extraDamage = Math.max(1, Math.round(power * 0.6) - def);
  let hp = target.hp;
  const extraEvents: GameEvent[] = [];
  for (let i = 0; i < extraCount; i += 1) {
    if (hp <= 0) break;
    hp = Math.max(0, hp - extraDamage);
    extraEvents.push({
      type: 'attacked',
      attackerId: after.game.player.id,
      attackerName: after.game.player.name,
      targetId: target.id,
      targetName: target.name,
      damage: extraDamage,
      targetHpAfter: hp,
    });
    if (hp <= 0) {
      extraEvents.push({
        type: 'actor_died',
        actorId: target.id,
        actorName: target.name,
        byActorId: after.game.player.id,
      });
      break;
    }
  }
  if (!extraEvents.length) return after;
  const nextFloors = after.game.floors.map(/** 부가 타격으로 감소한 적 체력을 반영한다. */ f =>
    f === floor ? { ...floor, enemies: floor.enemies.map(e => e.id === target.id ? { ...e, hp } : e) } : f);
  return {
    ...after,
    game: { ...after.game, floors: nextFloors, eventLog: [...after.game.eventLog, ...extraEvents] },
    publicEvents: [...after.publicEvents, ...extraEvents],
  };
}

/**
 * 방어 무시 비율(heavy_draw 등)을 첫 적중 피해에 반영하고, 처치 시 쿨다운 초기화(final_iaido 등)를 적용한다.
 */
export function applySkillDamageModifiers(
  before: ExperimentalClockState,
  after: ExperimentalClockState,
  skill: SkillDefinition | undefined,
  content: ContentPack,
): ExperimentalClockState {
  if (before.rules < 87 || !skill) return after;
  const pierce = armorPierceOf(skill);
  const resetOnKill = resetsCooldownOnKill(skill);
  if (pierce <= 0 && !resetOnKill) return after;

  let next = after;
  const delta = after.game.eventLog.slice(before.game.eventLog.length);
  const hit = delta.find(
    /** 방어 무시와 처치 판정을 적용할 첫 플레이어 공격 사건을 찾는다. */
    e => e.type === 'attacked' && e.attackerId === before.game.player.id && e.damage > 0);
  if (pierce > 0 && hit?.type === 'attacked') {
    const floor = getCurrentFloorState(next.game);
    const target = floor.enemies.find(/** 방어력을 무시할 대상 적을 찾는다. */ e => e.id === hit.targetId);
    if (target) {
      const ignored = Math.round(effectiveDefense(target, content) * pierce);
      if (ignored > 0 && target.hp > 0) {
        const applied = Math.min(target.hp, ignored);
        const hp = target.hp - applied;
        const totalDamage = hit.damage + applied;
        const killEvents: GameEvent[] = hp <= 0
          ? [{ type: 'actor_died', actorId: target.id, actorName: target.name, byActorId: before.game.player.id }]
          : [];
        const nextFloors = next.game.floors.map(/** 방어 무시 추가 피해를 반영한다. */ f =>
          f === floor ? { ...floor, enemies: floor.enemies.map(e => e.id === target.id ? { ...e, hp } : e) } : f);
        next = {
          ...next,
          game: {
            ...next.game,
            floors: nextFloors,
            eventLog: [...next.game.eventLog.map(e => e === hit ? { ...e, damage: totalDamage, targetHpAfter: hp } : e), ...killEvents],
          },
          publicEvents: [
            ...next.publicEvents.map(e =>
              e.type === 'attacked' && e.attackerId === hit.attackerId && e.targetId === hit.targetId && e.damage === hit.damage
                ? { ...e, damage: totalDamage, targetHpAfter: hp }
                : e),
            ...killEvents,
          ],
        };
      }
    }
  }

  if (resetOnKill) {
    const allDelta = next.game.eventLog.slice(before.game.eventLog.length);
    const killed = allDelta.some(
      /** 이번 기술로 적이 쓰러졌는지 확인한다. */
      e => e.type === 'actor_died' && e.byActorId === before.game.player.id);
    if (killed && next.game.player.cooldowns[skill.id]) {
      const cooldowns = { ...next.game.player.cooldowns };
      delete cooldowns[skill.id];
      next = {
        ...next,
        game: { ...next.game, player: { ...next.game.player, cooldowns } },
      };
    }
  }
  return next;
}
