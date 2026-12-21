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

/** 소모품을 제외해 착용 슬롯에 넣을 수 있는 물품으로 좁힌다. */
export function isEquipmentItemInstance(
  item: ItemInstance,
): item is EquipmentItemInstance {
  return item.kind === 'weapon' || item.kind === 'armor';
}

/** 기본 능력치에 현재 무기와 방어구 보정을 한 번씩 합산한다. */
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

/** 활과 지팡이는 명시한 근접 보너스만 쓰고 다른 무기는 기존 공격 보너스도 인정한다. */
function weaponMeleeBonus(weapon: ItemInstance | null): number {
  if (!weapon) return 0;
  if (weapon.weaponType === 'bow' || weapon.weaponType === 'staff') {
    return weapon.meleePowerBonus ?? 0;
  }
  return weapon.meleePowerBonus ?? weapon.attackBonus ?? 0;
}

/** 원거리 전용 보너스가 없는 활은 일반 공격 보너스를 대신 쓴다. */
function weaponRangedBonus(weapon: ItemInstance | null): number {
  if (!weapon) return 0;
  if (weapon.weaponType === 'bow') {
    return weapon.rangedPowerBonus ?? weapon.attackBonus ?? 0;
  }
  return weapon.rangedPowerBonus ?? 0;
}

/** 주문 전용 보너스가 없는 지팡이는 일반 공격 보너스를 대신 쓴다. */
function weaponSpellBonus(weapon: ItemInstance | null): number {
  if (!weapon) return 0;
  if (weapon.weaponType === 'staff') {
    return weapon.spellPowerBonus ?? weapon.attackBonus ?? 0;
  }
  return weapon.spellPowerBonus ?? 0;
}

/** 단검은 힘·민첩 중 큰 값, 카타나는 이중 보정을 쓰며 능력치가 없는 개체는 기존 공식을 유지한다. */
export function effectiveMeleePower(actor: Actor): number {
  if (!actor.stats) {
    return actor.attack + (actor.equippedWeapon?.attackBonus ?? 0);
  }
  const stats = effectiveStats(actor);
  const weaponType = actor.equippedWeapon?.weaponType;
  const statContrib =
    weaponType === 'katana'
      ? Math.floor(Math.max(stats.str, stats.dex) / 2) + Math.floor(Math.min(stats.str, stats.dex) / 4)
      : weaponType === 'dagger'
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

/** 민첩과 장비를 반영한 사격 위력에서 중갑 불이익을 빼되 0 아래로 내리지 않는다. */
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

/** 지능과 장비를 반영한 주문 위력에서 중갑 불이익을 빼되 0 아래로 내리지 않는다. */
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

/** 공격 방식을 구분하지 않는 호출에는 근접 위력을 제공한다. */
export function effectiveAttack(actor: Actor): number {
  return effectiveMeleePower(actor);
}

/** 기본 상한과 유효 능력치·장비에서 최대 자원을 구한다. 현재 자원은 변경하지 않는다. */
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
  const inventory = actor.inventory.filter(/** 착용할 장비 개체만 가방에서 뺀다. */ entry => entry.id !== item.id);
  if (previous) inventory.push(previous);
  return { ...equipEquipmentOnActor(actor, item), inventory };
}

/** 장착한 두 슬롯과 활성 상태의 방어 보너스를 기본 방어력에 더한다. */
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

/** 기본 독 저항과 장비 보정을 합쳐 독 피해 감소량을 정한다. */
export function effectivePoisonResist(actor: Actor): number {
  return (
    (actor.poisonResist ?? 0) +
    (actor.equippedArmor?.poisonResist ?? 0) +
    (actor.equippedWeapon?.poisonResist ?? 0)
  );
}

/** 기본 화염 저항과 장비 보정을 합쳐 불 피해 감소량을 정한다. */
export function effectiveFireResist(actor: Actor): number {
  return (
    (actor.fireResist ?? 0) +
    (actor.equippedArmor?.fireResist ?? 0) +
    (actor.equippedWeapon?.fireResist ?? 0)
  );
}

/** 명시한 공격 방식을 우선하며 누락됐으면 인접 표적과 첫 피해 효과로 추론한다. */
export function inferSkillDelivery(skill: SkillDefinition): AttackDelivery {
  if (skill.delivery) return skill.delivery;
  if (skill.target === 'adjacent_enemy') return 'melee';
  const dmgEffect = skill.effects.find(
    /** 여러 효과 중 처음 주는 피해의 속성으로 주문 여부를 판단한다. */
    (e) => e.type === 'damage');
  if (dmgEffect && dmgEffect.type === 'damage' && dmgEffect.damageType === 'fire') {
    return 'spell';
  }
  return 'ranged';
}

/** 발사 원점에서 충돌점 또는 폭발 중심까지의 수평 칸 수다. */
export function distanceFactor(distance: number) {
  return 1 - Math.max(0, Math.min(10, distance - 4)) * .025;
}

/** 명중한 공격만 넘긴다. 방어·약점·거리를 합친 뒤 한 번만 반올림한다. */
export function rangedDamage(power: number, mitigation: number, distance: number, scale = 1) {
  if (power <= 0 || scale <= 0) return 0;
  return Math.max(1, Math.round((power - mitigation) * scale * distanceFactor(distance)));
}

/** 공개 사건에는 감쇠 적용 여부만 남긴다. 반올림 후 정수 피해가 같을 수도 있다. */
export function attenuation(distance?: number) {
  return distance !== undefined && distanceFactor(distance) < 1 ? { attenuated: true as const } : {};
}

/** 공격 방식별 위력과 상태 보너스를 적용한다. 수평 거리가 없는 과거 판정은 단계별 반올림을 보존한다. */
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
  readonly distance?: number | undefined;
  readonly scale?: number | undefined;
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
  const round = (n: number) => options.distance === undefined ? Math.round(n) : n;
  let raw = flatDamage !== undefined && powerMultiplier === undefined
    ? flatDamage : round((flatDamage ?? 0) + power * (powerMultiplier ?? 1));
  if (
    bonusVsStatusId &&
    bonusVsStatusMultiplier &&
    defender.statuses.some(/** 지정 상태가 실제 방어자에게 있어야 추가 배율을 적용한다. */ (s) => s.statusId === bonusVsStatusId)
  ) {
    raw = round(raw * bonusVsStatusMultiplier);
  }
  const mitigation =
    damageType === 'physical'
      ? effectiveDefense(defender, content)
      : damageType === 'fire'
        ? effectiveFireResist(defender)
        : effectivePoisonResist(defender);
  if (options.distance !== undefined) return rangedDamage(raw, mitigation, options.distance, options.scale);
  const damage = Math.max(1, raw - mitigation);
  return options.scale === undefined ? damage : Math.max(1, Math.round(damage * options.scale));
}

export type ShootValidationResult =
  | { readonly ok: true; readonly enemyIndex: number; readonly range: number }
  | { readonly ok: false; readonly reason: RejectionReason; readonly message: string };

/** 기본 사격은 활을 장착한 경우에만 허용한다. */
export function canPlayerShoot(player: Actor): boolean {
  return player.equippedWeapon?.weaponType === 'bow';
}

/** 활의 사거리를 칸 단위로 구하고 사격 불가 시 0을 반환한다. */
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

/** 원본을 보존하며 거리 순으로 정렬해 다중 표적 선택을 재현한다. */
function sortEnemiesDeterministically<T extends AreaActor>(
  origin: Coord,
  list: readonly T[],
): T[] {
  return [...list].sort(/** 체비쇼프 거리가 같으면 행·열·개체 ID 순으로 결정한다. */ (a, b) => {
    const da = chebyshevDistance(origin, a.pos);
    const db = chebyshevDistance(origin, b.pos);
    if (da !== db) return da - db;
    if (a.pos.y !== b.pos.y) return a.pos.y - b.pos.y;
    if (a.pos.x !== b.pos.x) return a.pos.x - b.pos.x;
    return a.id.localeCompare(b.id);
  });
}

/** 폭발·부채꼴·관통 형태는 명시적으로 금지하지 않는 한 빈칸도 조준할 수 있다. */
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
  const living = enemies.filter(/** 범위 판정 전에 사망한 적을 제외한다. */ (e) => e.hp > 0);
  const aoe = skill.aoe;

  if (!aoe) {
    if (skill.target === 'self' || !targetPos) {
      return { areaTiles: [playerPos], targetEnemies: [] };
    }
    const matched = living.filter(/** 범위가 없는 기술은 지정 좌표의 적만 맞힌다. */ (e) => sameCoord(e.pos, targetPos));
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
    const matched = living.filter(/** 자신 주변 효과에 들어온 적을 선별한다. */ (e) =>
      areaTiles.some(/** 시전자 주변 칸과 적의 현재 위치가 일치하는지 확인한다. */ (t) => sameCoord(t, e.pos)),
    );
    return {
      areaTiles,
      targetEnemies: sortEnemiesDeterministically(playerPos, matched),
    };
  }

  if (aoe.shape === 'visible_multi') {
    const inRange = living.filter(/** 다중 표적을 고를 때 자기 칸과 사거리 밖을 제외하고 필요 시 시선을 검사한다. */ (e) => {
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
      areaTiles: sorted.map(/** 선택된 적의 칸만 다중 공격 범위로 알린다. */ (e) => e.pos),
      targetEnemies: sorted,
    };
  }

  if (!targetPos) {
    return { areaTiles: [], targetEnemies: [] };
  }

  if (aoe.shape === 'cleave') {
    const dirIdx = DIRECTIONS.findIndex(/** 인접 조준 칸으로부터 휘두를 방향의 기준 인덱스를 찾는다. */ (d) =>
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
    const matched = living.filter(/** 휘두르는 방향에 포함된 적을 추린다. */ (e) =>
      areaTiles.some(/** 휘두름이 덮는 칸 중 표적 위치를 찾는다. */ (t) => sameCoord(t, e.pos)),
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
    const matched = living.filter(/** 관통 경로와 겹치는 적을 가려낸다. */ (e) =>
      areaTiles.some(/** 해당 적의 칸을 관통선이 지나는지 확인한다. */ (t) => sameCoord(t, e.pos)),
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
  const matched = living.filter(/** 폭발 지점 주위에서 피해를 받을 적을 찾는다. */ (e) =>
    areaTiles.some(/** 폭발 범위에 표적 칸이 실제 포함되는지 확인한다. */ (t) => sameCoord(t, e.pos)),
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
      /** 목표 전에 사선을 가로막는 살아 있는 적을 찾는다. */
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
    /** 목표 칸에서 사격 판정을 이어갈 적의 배열 위치를 구한다. */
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

/** 처치 시 양쪽 장비의 체력·마나 회복을 합쳐 각 상한까지만 채운다. */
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

/** 명시한 등급이 없으면 보스 표시와 정예 특성 순으로 추론한다. */
export function getActorTier(actor: Actor): ActorTier {
  if (actor.tier) return actor.tier;
  if (actor.isBoss) return 'boss';
  if (actor.eliteTrait) return 'elite';
  return 'minion';
}

/** 현재 상태 중 행동을 막는 효과가 하나라도 있는지 확인한다. */
export function isActorStunned(actor: Actor, content: ContentPack): boolean {
  return actor.statuses.some(/** 알 수 없는 상태 정의는 행동을 막지 않는다. */ (st) => {
    const def = content.statuses.get(st.statusId);
    return Boolean(def?.preventsAction);
  });
}

/** 같은 상태는 남은 턴을 줄이지 않고 갱신하며 적용 이벤트를 추가한다. */
export function applyStatusToActor(
  actor: Actor,
  statusId: string,
  duration: number,
  events: GameEvent[],
  source?: StatusSource,
): Actor {
  const existing = actor.statuses.find(/** 이미 걸린 상태인지 ID로 찾아 중복 부여를 피한다. */ (s) => s.statusId === statusId);
  let nextStatuses: ActiveStatus[];
  if (existing) {
    nextStatuses = actor.statuses.map(/** 지속 시간이 같거나 더 긴 효과가 출처를 제공하면 새 출처를 기록한다. */ (s) =>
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

/** 장벽에 닿은 효과는 명중·피해와 구분한다. 가려진 공격자의 식별자는 기록하지 않는다. */
export function barrierBlock(target: Actor, source: 'player' | 'enemy' | 'status'): GameEvent {
  return { type: 'barrier_blocked', targetId: target.id, targetName: target.name, source };
}

/** 지정한 상태만 한 틱 진행하며 피해와 만료를 기록하고 처음 치명상을 준 출처를 보존한다. */
export function tickActorStatusesDetailed(
  actor: Actor,
  content: ContentPack,
  events: GameEvent[],
  selectedStatusIds?: ReadonlySet<string>,
  barrier = false,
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
    if (barrier && def && def.damagePerTurn > 0 && hp > 0) {
      // 지속 시간은 흘러도 장벽을 통과한 피해나 사망 사건은 만들지 않는다.
      events.push(barrierBlock(actor, 'status'));
    } else if (def && def.damagePerTurn > 0 && hp > 0) {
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

/** 모든 활성 상태의 피해·만료 이벤트를 추가하고 갱신된 개체만 반환한다. */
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

/** 모든 기술의 대기 시간을 한 턴 줄이고 턴 자원을 회복한다. */
export function tickCooldownsAndResources(actor: Actor): Actor {
  return regenerateTurnResources(tickSelectedCooldowns(actor, new Set(Object.keys(actor.cooldowns))));
}

/** 살아 있는 개체에 지형 효과를 적용하고 이벤트와 직접적인 사망 원인을 구분한다. */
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

/** 지형 이벤트를 누적하되 별도 사망 원인이 필요 없는 호출에 결과 개체만 돌려준다. */
export function applyTerrainEffect(
  actor: Actor,
  tile: TileKind,
  events: GameEvent[],
): Actor {
  return applyTerrainEffectDetailed(actor, tile, events).actor;
}

/** 공격 원점에서 멀어지도록 칸 단위로 밀고 막히기 전 착지한 칸의 지형 효과만 적용한다. */
export function resolveKnockback(
  originPos: Coord,
  target: Actor,
  distance: number,
  floor: FloorState,
  blockedPositions: readonly Coord[],
  events: GameEvent[],
  canStep?: (target: Actor, from: Coord, to: Coord) => boolean,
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
    if (!tile || tile === 'wall' || canStep && !canStep(target, currentPos, nextPos)) break;
    if (blockedPositions.some(/** 다음 칸에 다른 개체가 있으면 그 앞에서 멈춘다. */ (p) => sameCoord(p, nextPos))) break;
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
