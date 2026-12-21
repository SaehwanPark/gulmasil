import type { SkillDefinition } from '../content/schema.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { computeDerivedResourceCaps, resolveKnockback } from '../engine/tactics.ts';
import type { Actor, Coord, GameEvent, GameState } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { isStrongEnemy } from './guard.ts';
import { staggerMs } from './pressure.ts';

export const rebalanceConstants = {
  rogueStats: { str: 5, dex: 9, int: 4 },
  rogueStealthMultiplier: 1.25,
  rangerMoveBonusWindowMs: 600,
  rangerPrecisionMultiplier: 1.15,
  pyromancerHitManaRefund: 1,
  pyromancerKillManaRefund: 2,
  arcaneBarrierPushRadius: 1.4,
  paladinStrikeManaRefund: 1,
} as const;

/** 규칙 88 이상 모험 시작 시 직업 정체성 분리를 위한 능력치 조정을 적용한다. */
export function applyAdventureClassStats(game: GameState, rules: number): GameState {
  if (rules < 88 || game.classId !== 'rogue') return game;
  const stats = rebalanceConstants.rogueStats;
  const updated: Actor = { ...game.player, stats };
  const caps = computeDerivedResourceCaps(updated);
  return {
    ...game,
    player: {
      ...updated,
      maxHp: caps.maxHp,
      hp: Math.min(caps.maxHp, updated.hp),
      maxStamina: caps.maxStamina,
      stamina: Math.min(caps.maxStamina, updated.stamina),
      maxMana: caps.maxMana,
      mana: Math.min(caps.maxMana, updated.mana),
    },
  };
}

/** 지정 배율만큼 첫 유효 플레이어 타격의 피해를 증폭한다. */
function boostFirstPlayerHit(
  before: ExperimentalClockState,
  after: ExperimentalClockState,
  totalMultiplier: number,
): ExperimentalClockState {
  const delta = after.game.eventLog.slice(before.game.eventLog.length);
  const firstHit = delta.find(
    /** 보너스 피해를 얹을 첫 유효 플레이어 타격을 찾는다. */
    e => e.type === 'attacked' && e.attackerId === before.game.player.id && e.damage > 0);
  if (firstHit?.type !== 'attacked') return after;

  const floor = getCurrentFloorState(after.game);
  const target = floor.enemies.find(/** 추가 피해를 적용할 생존 대상을 찾는다. */ e => e.id === firstHit.targetId);
  if (!target || target.hp <= 0) return after;

  const extra = Math.max(1, Math.round(firstHit.damage * totalMultiplier) - firstHit.damage);
  const applied = Math.min(target.hp, extra);
  const nextHp = target.hp - applied;
  const totalDamage = firstHit.damage + applied;
  const killEvents: GameEvent[] = nextHp <= 0
    ? [{ type: 'actor_died', actorId: target.id, actorName: target.name, byActorId: before.game.player.id }]
    : [];
  const nextFloors = after.game.floors.map(/** 대상 적의 갱신된 체력을 반영한다. */ f =>
    f === floor ? { ...floor, enemies: floor.enemies.map(e => e.id === target.id ? { ...e, hp: nextHp } : e) } : f);
  return {
    ...after,
    game: {
      ...after.game,
      floors: nextFloors,
      eventLog: [...after.game.eventLog.map(e => e === firstHit ? { ...e, damage: totalDamage, targetHpAfter: nextHp } : e), ...killEvents],
    },
    publicEvents: [
      ...after.publicEvents.map(e =>
        e.type === 'attacked' && e.attackerId === firstHit.attackerId && e.targetId === firstHit.targetId && e.damage === firstHit.damage
          ? { ...e, damage: totalDamage, targetHpAfter: nextHp }
          : e),
      ...killEvents,
    ],
  };
}

/**
 * 규칙 88부터 기존 직업의 액션 정체성(독살자 잠행 기습, 사냥꾼 이동 정밀 사격, 화염 술사 MP 환급·열파 반격, 성기사 MP 순환)을 적용한다.
 */
export function applyClassActionSynergy(
  before: ExperimentalClockState,
  after: ExperimentalClockState,
  skill: SkillDefinition | undefined,
  kind: 'melee' | 'shoot' | 'skill',
  canPush?: (target: Actor, from: Coord, to: Coord) => boolean,
): ExperimentalClockState {
  if (before.rules < 88) return after;
  let next = after;
  const classId = before.game.classId;
  const delta = after.game.eventLog.slice(before.game.eventLog.length);
  const hitAny = delta.some(/** 플레이어가 유효 피해를 줬는지 확인한다. */ e =>
    e.type === 'attacked' && e.attackerId === before.game.player.id && e.damage > 0);
  const killedAny = delta.some(/** 플레이어가 적을 처치했는지 확인한다. */ e =>
    e.type === 'actor_died' && e.byActorId === before.game.player.id);

  // 1. 독살자: 잠행 중 기습 공격 +25%
  if (classId === 'rogue' && hitAny && before.sneakHeld && before.timeMs >= (before.revealedUntil ?? 0)) {
    next = boostFirstPlayerHit(before, next, rebalanceConstants.rogueStealthMultiplier);
  }

  // 2. 사냥꾼: 이동 직후(600ms 이내) 사격 정밀 보너스 +15%
  if ((classId === 'ranger' || classId === 'goblin_archer') &&
    (kind === 'shoot' || skill?.delivery === 'ranged') &&
    hitAny &&
    before.lastMovedAt !== undefined &&
    before.timeMs - before.lastMovedAt <= rebalanceConstants.rangerMoveBonusWindowMs) {
    next = boostFirstPlayerHit(before, next, rebalanceConstants.rangerPrecisionMultiplier);
  }

  // 3. 화염 술사: 주문 적중/처치 시 MP 소량 환급
  if ((classId === 'pyromancer' || classId === 'fire_elemental') &&
    skill?.delivery === 'spell' &&
    hitAny) {
    const allDelta = next.game.eventLog.slice(before.game.eventLog.length);
    const killed = killedAny || allDelta.some(e => e.type === 'actor_died' && e.byActorId === before.game.player.id);
    const refund = killed ? rebalanceConstants.pyromancerKillManaRefund : rebalanceConstants.pyromancerHitManaRefund;
    const player = next.game.player;
    next = {
      ...next,
      game: {
        ...next.game,
        player: { ...player, mana: Math.min(player.maxMana, player.mana + refund) },
      },
    };
  }

  // 4. 화염 술사 비전 방벽: 주변 1.4칸 일반 적 밀침 + 경직
  if (skill?.id === 'arcane_barrier') {
    const floor = getCurrentFloorState(next.game);
    const events: GameEvent[] = [];
    let enemies = next.enemies;
    let floorEnemies = floor.enemies;
    for (const enemy of floor.enemies) {
      if (enemy.hp <= 0) continue;
      if (Math.hypot(enemy.pos.x - next.game.player.pos.x, enemy.pos.y - next.game.player.pos.y) > rebalanceConstants.arcaneBarrierPushRadius) continue;
      if (!clearPath(floor.map.tiles, next.game.player.pos, enemy.pos)) continue;
      const entry = enemies.find(e => e.id === enemy.id);
      if (isStrongEnemy(enemy, entry)) continue;
      let pushed = enemy;
      if (canPush) {
        pushed = resolveKnockback(next.game.player.pos, enemy, 1, { ...floor, enemies: floorEnemies }, [], events, canPush);
      }
      floorEnemies = floorEnemies.map(e => e.id === enemy.id ? pushed : e);
      enemies = enemies.map(step =>
        step.id !== enemy.id ? step : {
          ...step, phase: 'ready', at: next.timeMs + staggerMs, staggerAt: next.timeMs, windup: undefined,
          from: pushed.pos !== enemy.pos ? enemy.pos : step.from,
        });
    }
    if (events.length || enemies !== next.enemies) {
      const nextFloors = next.game.floors.map(f => f === floor ? { ...floor, enemies: floorEnemies } : f);
      next = {
        ...next,
        enemies,
        game: { ...next.game, floors: nextFloors, eventLog: [...next.game.eventLog, ...events] },
        publicEvents: [...next.publicEvents, ...events],
      };
    }
  }

  // 5. 성기사: 신성한 일격/빛의 일격 적중 시 MP +1 환급 (공격-회복-방어 순환)
  if (classId === 'paladin' && (skill?.id === 'holy_smite' || skill?.id === 'radiant_strike') && hitAny) {
    const player = next.game.player;
    next = {
      ...next,
      game: {
        ...next.game,
        player: { ...player, mana: Math.min(player.maxMana, player.mana + rebalanceConstants.paladinStrikeManaRefund) },
      },
    };
  }

  return next;
}
