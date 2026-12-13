import type { ContentPack, SkillAoe, SkillDefinition } from '../content/schema.ts';
import { getLineCoords, hasLineOfSight } from './fov.ts';
import type {
  ActiveStatus,
  Actor,
  ActorStats,
  ActorTier,
  AttackDelivery,
  Coord,
  DamageType,
  DeathCause,
  DungeonMap,
  EquipmentItemInstance,
  FloorState,
  GameEvent,
  ItemInstance,
  RejectionReason,
  StatusSource,
  TileKind,
} from './types.ts';
import { chebyshevDistance, DIRECTIONS, inBounds, offsetCoord, sameCoord } from './types.ts';

export const DEFAULT_BOW_RANGE = 5;

export function isEquipmentItemInstance(
  item: ItemInstance,
): item is EquipmentItemInstance {
  return item.kind === 'weapon' || item.kind === 'armor';
}

export function effectiveStats(actor: Actor): ActorStats {
  const base = actor.stats ?? { str: 0, dex: 0, int: 0 };
  return {
    str:
      base.str +
      (actor.equippedWeapon?.strBonus ?? 0) +
      (actor.equippedArmor?.strBonus ?? 0),
    dex:
      base.dex +
      (actor.equippedWeapon?.dexBonus ?? 0) +
      (actor.equippedArmor?.dexBonus ?? 0),
    int:
      base.int +
      (actor.equippedWeapon?.intBonus ?? 0) +
      (actor.equippedArmor?.intBonus ?? 0),
  };
}

function weaponMeleeBonus(weapon: ItemInstance | null): number {
  if (!weapon) return 0;
  if (weapon.weaponType === 'bow' || weapon.weaponType === 'staff') {
    return weapon.meleePowerBonus ?? 0;
  }
  return weapon.meleePowerBonus ?? weapon.attackBonus ?? 0;
}

function weaponRangedBonus(weapon: ItemInstance | null): number {
  if (!weapon) return 0;
  if (weapon.weaponType === 'bow') {
    return weapon.rangedPowerBonus ?? weapon.attackBonus ?? 0;
  }
  return weapon.rangedPowerBonus ?? 0;
}

function weaponSpellBonus(weapon: ItemInstance | null): number {
  if (!weapon) return 0;
  if (weapon.weaponType === 'staff') {
    return weapon.spellPowerBonus ?? weapon.attackBonus ?? 0;
  }
  return weapon.spellPowerBonus ?? 0;
}

export function effectiveMeleePower(actor: Actor): number {
  if (!actor.stats) {
    return actor.attack + (actor.equippedWeapon?.attackBonus ?? 0);
  }
  const stats = effectiveStats(actor);
  const statContrib =
    actor.equippedWeapon?.weaponType === 'dagger'
      ? Math.floor(Math.max(stats.str, stats.dex) / 2)
      : Math.floor(stats.str / 2);
  return (
    actor.attack +
    statContrib +
    weaponMeleeBonus(actor.equippedWeapon) +
    (actor.equippedArmor?.meleePowerBonus ?? 0)
  );
}

export const HEAVY_ARMOR_POWER_PENALTY = 2;

export function effectiveRangedPower(actor: Actor): number {
  const heavyPenalty =
    actor.equippedArmor?.armorWeight === 'heavy' ? HEAVY_ARMOR_POWER_PENALTY : 0;
  if (!actor.stats) {
    return Math.max(0, actor.attack + weaponRangedBonus(actor.equippedWeapon) - heavyPenalty);
  }
  const stats = effectiveStats(actor);
  return Math.max(
    0,
    actor.attack +
      Math.floor(stats.dex / 2) +
      weaponRangedBonus(actor.equippedWeapon) +
      (actor.equippedArmor?.rangedPowerBonus ?? 0) -
      heavyPenalty,
  );
}

export function effectiveSpellPower(actor: Actor): number {
  const heavyPenalty =
    actor.equippedArmor?.armorWeight === 'heavy' ? HEAVY_ARMOR_POWER_PENALTY : 0;
  if (!actor.stats) {
    return Math.max(0, actor.attack + weaponSpellBonus(actor.equippedWeapon) - heavyPenalty);
  }
  const stats = effectiveStats(actor);
  return Math.max(
    0,
    actor.attack +
      Math.floor(stats.int / 2) +
      weaponSpellBonus(actor.equippedWeapon) +
      (actor.equippedArmor?.spellPowerBonus ?? 0) -
      heavyPenalty,
  );
}

export function effectiveAttack(actor: Actor): number {
  return effectiveMeleePower(actor);
}

export function computeDerivedResourceCaps(actor: Actor): {
  readonly maxHp: number;
  readonly maxStamina: number;
  readonly maxMana: number;
} {
  const stats = effectiveStats(actor);
  const baseHp = actor.baseMaxHp ?? actor.maxHp;
  const baseSta = actor.baseMaxStamina ?? actor.maxStamina;
  const baseMana = actor.baseMaxMana ?? actor.maxMana;
  const equipHp =
    (actor.equippedWeapon?.maxHpBonus ?? 0) +
    (actor.equippedArmor?.maxHpBonus ?? 0);
  const equipSta =
    (actor.equippedWeapon?.maxStaminaBonus ?? 0) +
    (actor.equippedArmor?.maxStaminaBonus ?? 0);
  const equipMana =
    (actor.equippedWeapon?.maxManaBonus ?? 0) +
    (actor.equippedArmor?.maxManaBonus ?? 0);
  return {
    maxHp: Math.max(1, baseHp + (actor.stats ? Math.floor(stats.str / 2) : 0) + equipHp),
    maxStamina: Math.max(
      0,
      baseSta + (actor.stats ? Math.floor(stats.dex / 2) : 0) + equipSta,
    ),
    maxMana: Math.max(
      0,
      baseMana + (actor.stats ? Math.floor(stats.int / 2) : 0) + equipMana,
    ),
  };
}

/**
 * Returns the player state immediately after a legal equipment swap.
 * Resource caps are recalculated from base values, and current resources only clamp down.
 */
export function equipEquipmentOnActor(
  actor: Actor,
  item: EquipmentItemInstance,
): Actor {
  const withEquipment =
    item.kind === 'weapon'
      ? { ...actor, equippedWeapon: item }
      : { ...actor, equippedArmor: item };
  const caps = computeDerivedResourceCaps(withEquipment);
  return {
    ...withEquipment,
    maxHp: caps.maxHp,
    hp: Math.min(actor.hp, caps.maxHp),
    maxMana: caps.maxMana,
    mana: Math.min(actor.mana, caps.maxMana),
    maxStamina: caps.maxStamina,
    stamina: Math.min(actor.stamina, caps.maxStamina),
  };
}

/** 가방 속 장비를 장착하고 기존 장비를 가방으로 돌려보낸다. */
export function equipFromBag(actor: Actor, item: EquipmentItemInstance): Actor {
  const previous = item.kind === 'weapon' ? actor.equippedWeapon : actor.equippedArmor;
  const inventory = actor.inventory.filter(entry => entry.id !== item.id);
  if (previous) inventory.push(previous);
  return { ...equipEquipmentOnActor(actor, item), inventory };
}

export function effectiveDefense(actor: Actor, content: ContentPack): number {
  let bonus = actor.equippedArmor?.defenseBonus ?? 0;
  bonus += actor.equippedWeapon?.defenseBonus ?? 0;
  for (const st of actor.statuses) {
    const def = content.statuses.get(st.statusId);
    if (def) {
      bonus += def.defenseBonus;
    }
  }
  return actor.defense + bonus;
}

export function effectivePoisonResist(actor: Actor): number {
  return (
    (actor.poisonResist ?? 0) +
    (actor.equippedArmor?.poisonResist ?? 0) +
    (actor.equippedWeapon?.poisonResist ?? 0)
  );
}

export function effectiveFireResist(actor: Actor): number {
  return (
    (actor.fireResist ?? 0) +
    (actor.equippedArmor?.fireResist ?? 0) +
    (actor.equippedWeapon?.fireResist ?? 0)
  );
}

export function inferSkillDelivery(skill: SkillDefinition): AttackDelivery {
  if (skill.delivery) return skill.delivery;
  if (skill.target === 'adjacent_enemy') return 'melee';
  const dmgEffect = skill.effects.find((e) => e.type === 'damage');
  if (dmgEffect && dmgEffect.type === 'damage' && dmgEffect.damageType === 'fire') {
    return 'spell';
  }
  return 'ranged';
}

export function computeCombatDamage(options: {
  readonly attacker: Actor;
  readonly defender: Actor;
  readonly content: ContentPack;
  readonly delivery: AttackDelivery;
  readonly damageType: DamageType;
  readonly powerMultiplier?: number | undefined;
  readonly flatDamage?: number | undefined;
  readonly bonusVsStatusId?: string | undefined;
  readonly bonusVsStatusMultiplier?: number | undefined;
}): number {
  const {
    attacker,
    defender,
    content,
    delivery,
    damageType,
    powerMultiplier,
    flatDamage,
    bonusVsStatusId,
    bonusVsStatusMultiplier,
  } = options;
  const power =
    delivery === 'melee'
      ? effectiveMeleePower(attacker)
      : delivery === 'ranged'
        ? effectiveRangedPower(attacker)
        : effectiveSpellPower(attacker);
  let raw =
    flatDamage !== undefined && powerMultiplier !== undefined
      ? Math.round(flatDamage + power * powerMultiplier)
      : flatDamage !== undefined
        ? flatDamage
        : Math.round(power * (powerMultiplier ?? 1));
  if (
    bonusVsStatusId &&
    bonusVsStatusMultiplier &&
    defender.statuses.some((s) => s.statusId === bonusVsStatusId)
  ) {
    raw = Math.round(raw * bonusVsStatusMultiplier);
  }
  const mitigation =
    damageType === 'physical'
      ? effectiveDefense(defender, content)
      : damageType === 'fire'
        ? effectiveFireResist(defender)
        : effectivePoisonResist(defender);
  return Math.max(1, raw - mitigation);
}

export type ShootValidationResult =
  | { readonly ok: true; readonly enemyIndex: number; readonly range: number }
  | { readonly ok: false; readonly reason: RejectionReason; readonly message: string };

export function canPlayerShoot(player: Actor): boolean {
  return player.equippedWeapon?.weaponType === 'bow';
}

export function getPlayerShootRange(player: Actor): number {
  if (!canPlayerShoot(player)) return 0;
  return player.equippedWeapon?.range ?? DEFAULT_BOW_RANGE;
}

/** 미리보기는 공개된 위치·생존 여부와 정렬용 ID만 필요하다. */
type AreaActor = Pick<Actor, 'id' | 'pos' | 'hp'>;

export interface SkillAreaResult<T extends AreaActor = Actor> {
  readonly areaTiles: readonly Coord[];
  readonly targetEnemies: readonly T[];
}

function sortEnemiesDeterministically<T extends AreaActor>(
  origin: Coord,
  list: readonly T[],
): T[] {
  return [...list].sort((a, b) => {
    const da = chebyshevDistance(origin, a.pos);
    const db = chebyshevDistance(origin, b.pos);
    if (da !== db) return da - db;
    if (a.pos.y !== b.pos.y) return a.pos.y - b.pos.y;
    if (a.pos.x !== b.pos.x) return a.pos.x - b.pos.x;
    return a.id.localeCompare(b.id);
  });
}

export function skillAllowsEmptyTile(
  skill: Pick<SkillDefinition, 'aoe'>,
): boolean {
  const aoe: SkillAoe | undefined = skill.aoe;
  if (!aoe) return false;
  if (aoe.shape === 'burst' || aoe.shape === 'cleave' || aoe.shape === 'line_pierce') {
    return aoe.allowEmptyTile ?? true;
  }
  return false;
}

/**
 * 장착 무기의 광역 반경 보너스를 반영한 유효 SkillAoe를 반환합니다.
 * burst 및 around_self 반경만 확장하며, 실행과 UI 프리뷰가 동일한 계약을 공유합니다.
 */
export function getEffectiveSkillAoe(
  aoe: SkillAoe | undefined,
  equippedWeapon?: Pick<import('./types.ts').ItemInstance, 'aoeRadiusBonus'> | null,
): SkillAoe | undefined {
  if (!aoe) return undefined;
  const bonus = equippedWeapon?.aoeRadiusBonus ?? 0;
  if (bonus <= 0) return aoe;
  if (aoe.shape === 'burst' || aoe.shape === 'around_self') {
    return { ...aoe, radius: aoe.radius + bonus };
  }
  return aoe;
}

/**
 * 스킬의 효과 범위 타일과 적중 대상 목록을 결정론적으로 계산합니다.
 * 엔진 실행과 UI/관찰 미리보기가 동일한 좌표 계산을 공유합니다.
 */
export function resolveSkillAreaAndTargets<T extends AreaActor>(options: {
  readonly map: DungeonMap;
  readonly playerPos: Coord;
  readonly skill: Pick<SkillDefinition, 'target' | 'range' | 'requiresLos' | 'aoe'>;
  readonly targetPos?: Coord | undefined;
  readonly enemies: readonly T[];
}): SkillAreaResult<T> {
  const { map, playerPos, skill, targetPos, enemies } = options;
  const living = enemies.filter((e) => e.hp > 0);
  const aoe = skill.aoe;

  if (!aoe) {
    if (skill.target === 'self' || !targetPos) {
      return { areaTiles: [playerPos], targetEnemies: [] };
    }
    const matched = living.filter((e) => sameCoord(e.pos, targetPos));
    return { areaTiles: [targetPos], targetEnemies: matched };
  }

  if (aoe.shape === 'around_self') {
    const areaTiles: Coord[] = [];
    for (let dy = -aoe.radius; dy <= aoe.radius; dy += 1) {
      for (let dx = -aoe.radius; dx <= aoe.radius; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const pos = { x: playerPos.x + dx, y: playerPos.y + dy };
        if (!inBounds(map, pos)) continue;
        if (map.tiles[pos.y]?.[pos.x] === 'wall') continue;
        if (aoe.radius > 1 && !hasLineOfSight(map, playerPos, pos)) continue;
        areaTiles.push(pos);
      }
    }
    const matched = living.filter((e) =>
      areaTiles.some((t) => sameCoord(t, e.pos)),
    );
    return {
      areaTiles,
      targetEnemies: sortEnemiesDeterministically(playerPos, matched),
    };
  }

  if (aoe.shape === 'visible_multi') {
    const inRange = living.filter((e) => {
      const dist = chebyshevDistance(playerPos, e.pos);
      if (dist === 0 || dist > skill.range) return false;
      if (skill.requiresLos && !hasLineOfSight(map, playerPos, e.pos)) return false;
      return true;
    });
    const sorted = sortEnemiesDeterministically(playerPos, inRange).slice(
      0,
      aoe.maxTargets,
    );
    return {
      areaTiles: sorted.map((e) => e.pos),
      targetEnemies: sorted,
    };
  }

  if (!targetPos) {
    return { areaTiles: [], targetEnemies: [] };
  }

  if (aoe.shape === 'cleave') {
    const dirIdx = DIRECTIONS.findIndex((d) =>
      sameCoord(offsetCoord(playerPos, d), targetPos),
    );
    if (dirIdx === -1) {
      return { areaTiles: [], targetEnemies: [] };
    }
    const offsets =
      aoe.width >= 3
        ? [(dirIdx + 7) % 8, dirIdx, (dirIdx + 1) % 8]
        : [dirIdx];
    const areaTiles: Coord[] = [];
    for (const i of offsets) {
      const pos = offsetCoord(playerPos, DIRECTIONS[i]!);
      if (inBounds(map, pos) && map.tiles[pos.y]?.[pos.x] !== 'wall') {
        areaTiles.push(pos);
      }
    }
    const matched = living.filter((e) =>
      areaTiles.some((t) => sameCoord(t, e.pos)),
    );
    return {
      areaTiles,
      targetEnemies: sortEnemiesDeterministically(playerPos, matched),
    };
  }

  if (aoe.shape === 'line_pierce') {
    const line = getLineCoords(playerPos, targetPos);
    const areaTiles: Coord[] = [];
    for (const pos of line) {
      if (!inBounds(map, pos)) break;
      if (map.tiles[pos.y]?.[pos.x] === 'wall') break;
      if (chebyshevDistance(playerPos, pos) > skill.range) break;
      areaTiles.push(pos);
    }
    const matched = living.filter((e) =>
      areaTiles.some((t) => sameCoord(t, e.pos)),
    );
    const sorted = sortEnemiesDeterministically(playerPos, matched);
    return {
      areaTiles,
      targetEnemies:
        aoe.maxTargets !== undefined ? sorted.slice(0, aoe.maxTargets) : sorted,
    };
  }

  // burst
  const areaTiles: Coord[] = [];
  for (let dy = -aoe.radius; dy <= aoe.radius; dy += 1) {
    for (let dx = -aoe.radius; dx <= aoe.radius; dx += 1) {
      const pos = { x: targetPos.x + dx, y: targetPos.y + dy };
      if (!inBounds(map, pos)) continue;
      if (map.tiles[pos.y]?.[pos.x] === 'wall') continue;
      if (!hasLineOfSight(map, targetPos, pos)) continue;
      areaTiles.push(pos);
    }
  }
  const matched = living.filter((e) =>
    areaTiles.some((t) => sameCoord(t, e.pos)),
  );
  return {
    areaTiles,
    targetEnemies: sortEnemiesDeterministically(targetPos, matched),
  };
}

/**
 * 기본 사격 대상의 유효성(활 장착, 사거리, 시야, 벽/앞선 적 차단, 대상 존재)을 검증합니다.
 * 사격 실행과 UI/관찰 프리뷰가 동일한 판정을 공유합니다.
 */
export function validateShootTarget(
  player: Actor,
  floor: FloorState,
  target: Coord,
): ShootValidationResult {
  if (!canPlayerShoot(player)) {
    return {
      ok: false,
      reason: 'no_ranged_weapon',
      message: '원거리 무기(활)를 장착해야 사격할 수 있습니다.',
    };
  }
  if (!inBounds(floor.map, target)) {
    return {
      ok: false,
      reason: 'out_of_bounds',
      message: '던전 경계 밖은 사격할 수 없습니다.',
    };
  }
  const range = getPlayerShootRange(player);
  const dist = chebyshevDistance(player.pos, target);
  if (dist === 0 || dist > range) {
    return {
      ok: false,
      reason: 'out_of_range',
      message: `사거리 밖입니다 (최대 사거리: ${range}).`,
    };
  }
  if (!hasLineOfSight(floor.map, player.pos, target)) {
    return {
      ok: false,
      reason: 'no_line_of_sight',
      message: '벽에 시야가 가로막혀 있습니다.',
    };
  }
  const line = getLineCoords(player.pos, target);
  for (let i = 0; i < line.length - 1; i += 1) {
    const stepPos = line[i]!;
    const blocker = floor.enemies.find(
      (e) => e.hp > 0 && sameCoord(e.pos, stepPos),
    );
    if (blocker) {
      return {
        ok: false,
        reason: 'no_line_of_sight',
        message: `앞선 적(${blocker.name})에 사선이 가로막혀 있습니다.`,
      };
    }
  }
  const enemyIndex = floor.enemies.findIndex(
    (e) => e.hp > 0 && sameCoord(e.pos, target),
  );
  if (enemyIndex === -1) {
    return {
      ok: false,
      reason: 'no_target',
      message: '지정한 위치에 적이 없습니다.',
    };
  }
  return { ok: true, enemyIndex, range };
}

export function applyEquipmentOnKill(actor: Actor): Actor {
  const healHp =
    (actor.equippedWeapon?.onKillHealHp ?? 0) +
    (actor.equippedArmor?.onKillHealHp ?? 0);
  const gainMana =
    (actor.equippedWeapon?.onKillGainMana ?? 0) +
    (actor.equippedArmor?.onKillGainMana ?? 0);
  if (healHp <= 0 && gainMana <= 0) return actor;
  return {
    ...actor,
    hp: Math.min(actor.maxHp, actor.hp + healHp),
    mana: Math.min(actor.maxMana, actor.mana + gainMana),
  };
}

export function getActorTier(actor: Actor): ActorTier {
  if (actor.tier) return actor.tier;
  if (actor.isBoss) return 'boss';
  if (actor.eliteTrait) return 'elite';
  return 'minion';
}

export function isActorStunned(actor: Actor, content: ContentPack): boolean {
  return actor.statuses.some((st) => {
    const def = content.statuses.get(st.statusId);
    return Boolean(def?.preventsAction);
  });
}

export function applyStatusToActor(
  actor: Actor,
  statusId: string,
  duration: number,
  events: GameEvent[],
  source?: StatusSource,
): Actor {
  const existing = actor.statuses.find((s) => s.statusId === statusId);
  let nextStatuses: ActiveStatus[];
  if (existing) {
    nextStatuses = actor.statuses.map((s) =>
      s.statusId === statusId
        ? {
            statusId,
            remainingTurns: Math.max(s.remainingTurns, duration),
            source:
              duration >= s.remainingTurns && source
                ? source
                : (s.source ?? source),
          }
        : s,
    );
  } else {
    nextStatuses = [
      ...actor.statuses,
      { statusId, remainingTurns: duration, source },
    ];
  }
  events.push({
    type: 'status_applied',
    targetId: actor.id,
    targetName: actor.name,
    statusId,
    duration,
  });
  return { ...actor, statuses: nextStatuses };
}

export interface ActorTickOutcome {
  readonly actor: Actor;
  readonly lethalCause?: DeathCause | undefined;
}

export function tickActorStatusesDetailed(
  actor: Actor,
  content: ContentPack,
  events: GameEvent[],
  selectedStatusIds?: ReadonlySet<string>,
): ActorTickOutcome {
  if (actor.statuses.length === 0) return { actor };

  let hp = actor.hp;
  let lethalCause: DeathCause | undefined;
  const remaining: ActiveStatus[] = [];

  for (const st of actor.statuses) {
    if (selectedStatusIds && !selectedStatusIds.has(st.statusId)) {
      remaining.push(st);
      continue;
    }
    const def = content.statuses.get(st.statusId);
    if (def && def.damagePerTurn > 0 && hp > 0) {
      const resist =
        st.statusId === 'poisoned'
          ? effectivePoisonResist(actor)
          : st.statusId === 'burning'
            ? effectiveFireResist(actor)
            : 0;
      const dmg = Math.max(0, def.damagePerTurn - resist);
      const nextHp = Math.max(0, hp - dmg);
      events.push({
        type: 'status_ticked',
        targetId: actor.id,
        targetName: actor.name,
        statusId: st.statusId,
        damage: dmg,
      });
      if (nextHp <= 0 && !lethalCause) {
        lethalCause = {
          kind: 'status_effect',
          statusId: st.statusId,
          statusName: def.name,
          damage: dmg,
          source: st.source ?? { kind: 'unknown' },
        };
      }
      hp = nextHp;
    }
    const nextTurns = st.remainingTurns - 1;
    if (nextTurns > 0) {
      remaining.push({
        statusId: st.statusId,
        remainingTurns: nextTurns,
        source: st.source,
      });
    } else {
      events.push({
        type: 'status_expired',
        targetId: actor.id,
        statusId: st.statusId,
      });
    }
  }

  return { actor: { ...actor, hp, statuses: remaining }, lethalCause };
}

export function tickActorStatuses(
  actor: Actor,
  content: ContentPack,
  events: GameEvent[],
): Actor {
  return tickActorStatusesDetailed(actor, content, events).actor;
}

/** 선택한 쿨다운만 한 단위 감소시킨다. */
export function tickSelectedCooldowns(actor: Actor, skillIds: ReadonlySet<string>): Actor {
  const nextCooldowns: Record<string, number> = {};
  for (const [skillId, cd] of Object.entries(actor.cooldowns)) {
    if (!skillIds.has(skillId)) nextCooldowns[skillId] = cd;
    else if (cd > 1) nextCooldowns[skillId] = cd - 1;
  }
  return { ...actor, cooldowns: nextCooldowns };
}

/** 자원 회복은 쿨다운·상태 틱과 독립적으로 호출할 수 있다. */
export function regenerateTurnResources(actor: Actor): Actor {
  return {
    ...actor,
    stamina: Math.min(actor.maxStamina, actor.stamina + 1),
    mana: Math.min(actor.maxMana, actor.mana + 1),
  };
}

export function tickCooldownsAndResources(actor: Actor): Actor {
  return regenerateTurnResources(tickSelectedCooldowns(actor, new Set(Object.keys(actor.cooldowns))));
}

export function applyTerrainEffectDetailed(
  actor: Actor,
  tile: TileKind,
  events: GameEvent[],
): ActorTickOutcome {
  if (actor.hp <= 0) return { actor };
  if (tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap') {
    const rawDamage = tile === 'fire_trap' ? 5 : tile === 'poison_cloud' ? 2 : 4;
    const resist =
      tile === 'fire_trap'
        ? effectiveFireResist(actor)
        : tile === 'poison_cloud'
          ? effectivePoisonResist(actor)
          : 0;
    const damage = Math.max(0, rawDamage - resist);
    const statusId =
      tile === 'fire_trap'
        ? 'burning'
        : tile === 'poison_cloud'
          ? 'poisoned'
          : 'stunned';
    const duration = tile === 'fire_trap' ? 2 : tile === 'poison_cloud' ? 3 : 1;
    const nextHp = Math.max(0, actor.hp - damage);
    events.push({
      type: 'terrain_triggered',
      actorId: actor.id,
      actorName: actor.name,
      terrain: tile,
      damage,
    });
    const updated = { ...actor, hp: nextHp };
    if (nextHp <= 0) {
      return {
        actor: updated,
        lethalCause: { kind: 'terrain', terrain: tile, damage },
      };
    }
    return {
      actor: applyStatusToActor(updated, statusId, duration, events, {
        kind: 'terrain',
        terrain: tile,
      }),
    };
  }
  return { actor };
}

export function applyTerrainEffect(
  actor: Actor,
  tile: TileKind,
  events: GameEvent[],
): Actor {
  return applyTerrainEffectDetailed(actor, tile, events).actor;
}

export function resolveKnockback(
  originPos: Coord,
  target: Actor,
  distance: number,
  floor: FloorState,
  blockedPositions: readonly Coord[],
  events: GameEvent[],
): Actor {
  if (target.hp <= 0 || distance <= 0) return target;
  const dx = Math.sign(target.pos.x - originPos.x);
  const dy = Math.sign(target.pos.y - originPos.y);
  if (dx === 0 && dy === 0) return target;

  let currentPos = target.pos;
  for (let step = 0; step < distance; step += 1) {
    const nextPos: Coord = { x: currentPos.x + dx, y: currentPos.y + dy };
    if (!inBounds(floor.map, nextPos)) break;
    const tile = floor.map.tiles[nextPos.y]?.[nextPos.x];
    if (!tile || tile === 'wall') break;
    if (blockedPositions.some((p) => sameCoord(p, nextPos))) break;
    currentPos = nextPos;
  }

  if (sameCoord(currentPos, target.pos)) {
    return target;
  }

  events.push({
    type: 'knocked_back',
    targetId: target.id,
    targetName: target.name,
    from: target.pos,
    to: currentPos,
  });

  const movedTarget: Actor = { ...target, pos: currentPos };
  const landedTile = floor.map.tiles[currentPos.y]?.[currentPos.x] ?? 'floor';
  return applyTerrainEffect(movedTarget, landedTile, events);
}
