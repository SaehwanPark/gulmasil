import type { ContentPack, SkillAoe, SkillDefinition } from '../content/schema.ts';
import {
  canPlayerShoot,
  effectiveDefense,
  effectiveFireResist,
  effectiveMeleePower,
  effectivePoisonResist,
  effectiveRangedPower,
  effectiveSpellPower,
  effectiveStats,
  equipEquipmentOnActor,
  getEffectiveSkillAoe,
  getPlayerShootRange,
} from './tactics.ts';
import type {
  Actor,
  ActorStats,
  EquipmentItemInstance,
  WeaponType,
} from './types.ts';

export interface EquipmentEffectSummary {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

export interface EquipmentEffectChange {
  readonly key: string;
  readonly label: string;
  readonly kind: 'gained' | 'lost' | 'changed';
  readonly beforeValue: string | null;
  readonly afterValue: string | null;
}

export interface EquipmentSkillPreview {
  readonly id: string;
  readonly name: string;
  readonly target: SkillDefinition['target'];
  readonly range: number;
  readonly staminaCost: number;
  readonly manaCost: number;
  readonly hasResources: boolean;
  readonly aoe?: SkillAoe | undefined;
}

export interface EquipmentPreviewSnapshot {
  readonly stats: ActorStats;
  readonly meleePower: number;
  readonly rangedPower: number;
  readonly spellPower: number;
  readonly defense: number;
  readonly fireResist: number;
  readonly poisonResist: number;
  readonly maxHp: number;
  readonly maxMana: number;
  readonly maxStamina: number;
  readonly hp: number;
  readonly mana: number;
  readonly stamina: number;
  readonly canShoot: boolean;
  readonly shootRange: number;
  readonly weaponType: WeaponType | null;
  readonly skills: readonly EquipmentSkillPreview[];
  readonly effects: readonly EquipmentEffectSummary[];
}

export interface EquipmentChangePreview {
  readonly itemId: string;
  readonly slot: EquipmentItemInstance['kind'];
  readonly before: EquipmentPreviewSnapshot;
  readonly after: EquipmentPreviewSnapshot;
  readonly effectChanges: readonly EquipmentEffectChange[];
}

/** 현재 장비의 발동 효과와 합산 보너스를 비교용 키와 표시값으로 정리한다. */
function equipmentEffects(
  actor: Actor,
  content: ContentPack,
): EquipmentEffectSummary[] {
  const effects: EquipmentEffectSummary[] = [];
  const weapon = actor.equippedWeapon;
  if (weapon?.onHitStatusId) {
    const statusName =
      content.statuses.get(weapon.onHitStatusId)?.name ?? weapon.onHitStatusId;
    const chance = Math.round((weapon.onHitStatusChance ?? 1) * 100);
    const duration = weapon.onHitStatusDuration ?? 2;
    effects.push({
      key: 'weapon.onHitStatus',
      label: '적중 시 상태 이상',
      value: `${statusName} ${chance}%, ${duration}턴`,
    });
  }

  const healOnKill =
    (actor.equippedWeapon?.onKillHealHp ?? 0) +
    (actor.equippedArmor?.onKillHealHp ?? 0);
  if (healOnKill > 0) {
    effects.push({
      key: 'onKillHealHp',
      label: '처치 시 회복',
      value: `HP +${healOnKill}`,
    });
  }
  const manaOnKill =
    (actor.equippedWeapon?.onKillGainMana ?? 0) +
    (actor.equippedArmor?.onKillGainMana ?? 0);
  if (manaOnKill > 0) {
    effects.push({
      key: 'onKillGainMana',
      label: '처치 시 회복',
      value: `MP +${manaOnKill}`,
    });
  }
  const extraMeleeHit = weapon?.extraMeleeHit ?? 0;
  if (extraMeleeHit > 0) {
    effects.push({
      key: 'weapon.extraMeleeHit',
      label: '기본 근접 공격',
      value: `추가 타격 ${extraMeleeHit}회 (대상 생존 시)`,
    });
  }
  const shootPierceCount = weapon?.shootPierceCount ?? 0;
  if (shootPierceCount > 0) {
    effects.push({
      key: 'weapon.shootPierceCount',
      label: '사격',
      value: `관통 ${shootPierceCount}명`,
    });
  }
  const aoeRadiusBonus = weapon?.aoeRadiusBonus ?? 0;
  if (aoeRadiusBonus > 0) {
    effects.push({
      key: 'weapon.aoeRadiusBonus',
      label: '광역 스킬',
      value: `반경 +${aoeRadiusBonus}`,
    });
  }
  return effects;
}

/** 같은 키의 수치 변경과 사라진 효과를 먼저 기록하고 새 효과를 덧붙인다. */
function effectChanges(
  before: readonly EquipmentEffectSummary[],
  after: readonly EquipmentEffectSummary[],
): EquipmentEffectChange[] {
  const beforeByKey = new Map(before.map(/** 새로 생긴 효과를 판별할 교체 전 기준을 만든다. */ (effect) => [effect.key, effect]));
  const afterByKey = new Map(after.map(
    /** 사라지거나 값이 바뀐 효과를 찾도록 교체 후 값을 묶는다. */
    (effect) => [effect.key, effect]));
  const changes: EquipmentEffectChange[] = [];

  for (const effect of before) {
    const next = afterByKey.get(effect.key);
    if (!next) {
      changes.push({
        key: effect.key,
        label: effect.label,
        kind: 'lost',
        beforeValue: effect.value,
        afterValue: null,
      });
    } else if (next.value !== effect.value) {
      changes.push({
        key: effect.key,
        label: next.label,
        kind: 'changed',
        beforeValue: effect.value,
        afterValue: next.value,
      });
    }
  }
  for (const effect of after) {
    if (!beforeByKey.has(effect.key)) {
      changes.push({
        key: effect.key,
        label: effect.label,
        kind: 'gained',
        beforeValue: null,
        afterValue: effect.value,
      });
    }
  }
  return changes;
}

/** 현재 자원과 장비를 기준으로 능력치와 기술의 실제 범위를 함께 포착한다. */
function snapshotEquipmentResult(
  actor: Actor,
  content: ContentPack,
): EquipmentPreviewSnapshot {
  const skills = actor.skills.flatMap(/** 정의가 남은 기술만 장착 순서대로 비용·범위 비교에 포함한다. */ (skillId) => {
    const definition = content.skills.get(skillId);
    if (!definition) return [];
    const aoe = getEffectiveSkillAoe(definition.aoe, actor.equippedWeapon);
    return [
      {
        id: definition.id,
        name: definition.name,
        target: definition.target,
        range: definition.range,
        staminaCost: definition.cost.stamina,
        manaCost: definition.cost.mana,
        hasResources:
          actor.stamina >= definition.cost.stamina &&
          actor.mana >= definition.cost.mana,
        aoe,
      },
    ];
  });
  return {
    stats: effectiveStats(actor),
    meleePower: effectiveMeleePower(actor),
    rangedPower: effectiveRangedPower(actor),
    spellPower: effectiveSpellPower(actor),
    defense: effectiveDefense(actor, content),
    fireResist: effectiveFireResist(actor),
    poisonResist: effectivePoisonResist(actor),
    maxHp: actor.maxHp,
    maxMana: actor.maxMana,
    maxStamina: actor.maxStamina,
    hp: actor.hp,
    mana: actor.mana,
    stamina: actor.stamina,
    canShoot: canPlayerShoot(actor),
    shootRange: getPlayerShootRange(actor),
    weaponType: actor.equippedWeapon?.weaponType ?? null,
    skills,
    effects: equipmentEffects(actor, content),
  };
}

/**
 * Computes the immediate, side-effect-free result of swapping one equipment slot.
 * The same slot and resource-cap transition is used by the equip command; no turn, RNG,
 * inventory, status duration, or actor state is changed by previewing.
 */
export function previewEquipmentChange(
  player: Actor,
  candidate: EquipmentItemInstance,
  content: ContentPack,
): EquipmentChangePreview {
  const before = snapshotEquipmentResult(player, content);
  const after = snapshotEquipmentResult(
    equipEquipmentOnActor(player, candidate),
    content,
  );
  return {
    itemId: candidate.id,
    slot: candidate.kind,
    before,
    after,
    effectChanges: effectChanges(before.effects, after.effects),
  };
}
