import type {
  AffixDefinition,
  ContentItemDefinition,
  ContentPack,
  MajorRewardOption,
} from '../content/schema.ts';
import { previewEquipmentChange } from './equipmentPreview.ts';
import { nextFloat, nextInt, type RngState } from './rng.ts';
import { isEquipmentItemInstance } from './tactics.ts';
import type {
  Actor,
  EquipmentItemInstance,
  ItemInstance,
  ItemRarity,
  MajorRewardHistory,
  PendingBossReward,
} from './types.ts';

export const RARITY_LABELS: Record<ItemRarity, string> = {
  common: '일반',
  magic: '마법',
  rare: '희귀',
  unique: '고유',
};

export const MAX_MAJOR_REWARD_HISTORY_ENTRIES = 64;

export type MajorRewardSource = 'floor' | 'elite' | 'chest' | 'encounter' | 'quest' | 'boss';
export type MajorRewardRepeatWeighting = 'normal' | 'uniform';

const SOURCE_REPEAT_STRENGTH: Record<MajorRewardSource, number> = {
  floor: 0.35,
  elite: 0.65,
  chest: 0.7,
  encounter: 1,
  quest: 1.1,
  boss: 1.2,
};

/** 새 런의 획득·제시·거절 이력을 서로 독립된 빈 목록으로 시작한다. */
export function createEmptyMajorRewardHistory(): MajorRewardHistory {
  return { acquired: [], presentedSignatures: [], declinedSignatures: [] };
}

/** 표시명과 런타임 인스턴스 ID를 제외한 안정적인 게임플레이 성능 서명을 만듭니다. */
export function itemPerformanceSignature(item: ItemInstance): string {
  return JSON.stringify([
    item.defId,
    item.kind,
    item.weaponType ?? null,
    item.armorWeight ?? null,
    item.range ?? null,
    [...(item.affixIds ?? [])].sort(),
    item.healAmount ?? null,
    item.manaAmount ?? null,
    item.cleansesStatuses ?? null,
    item.attackBonus ?? null,
    item.meleePowerBonus ?? null,
    item.rangedPowerBonus ?? null,
    item.spellPowerBonus ?? null,
    item.strBonus ?? null,
    item.dexBonus ?? null,
    item.intBonus ?? null,
    item.defenseBonus ?? null,
    item.maxHpBonus ?? null,
    item.maxManaBonus ?? null,
    item.maxStaminaBonus ?? null,
    item.onHitStatusId ?? null,
    item.onHitStatusDuration ?? null,
    item.onHitStatusChance ?? null,
    item.onKillHealHp ?? null,
    item.onKillGainMana ?? null,
    item.poisonResist ?? null,
    item.fireResist ?? null,
    item.extraMeleeHit ?? null,
    item.shootPierceCount ?? null,
    item.aoeRadiusBonus ?? null,
  ]);
}

/** 같은 값을 최신 위치로 옮기고 보존 한도 밖의 오래된 항목을 버린다. */
function appendDistinctRecent<T>(items: readonly T[], item: T): readonly T[] {
  return [...items.filter(/** 다시 들어온 이력은 예전 위치에서 먼저 제거한다. */ (existing) => existing !== item), item].slice(
    -MAX_MAJOR_REWARD_HISTORY_ENTRIES,
  );
}

/** 선택한 후보와 선택하지 않은 후보를 런 이력에 기록합니다. */
export function recordMajorRewardClaim(
  history: MajorRewardHistory,
  offer: PendingBossReward,
  chosen: ItemInstance,
): MajorRewardHistory {
  const presentedHistory = recordMajorRewardOffer(history, offer);
  const signature = itemPerformanceSignature(chosen);
  const isUnique = chosen.rarity === 'unique';
  const acquired = presentedHistory.acquired.filter(
    /** 선택한 장비와 같은 성능의 이전 획득 기록을 최신 기록으로 대체한다. */
    (entry) => entry.signature !== signature,
  );
  acquired.push({ defId: chosen.defId, signature, isUnique });

  let declinedSignatures = [...presentedHistory.declinedSignatures];
  for (const choice of offer.choices) {
    if (choice.id !== chosen.id) {
      declinedSignatures = [...appendDistinctRecent(
        declinedSignatures,
        itemPerformanceSignature(choice),
      )];
    }
  }

  return {
    acquired: acquired.slice(-MAX_MAJOR_REWARD_HISTORY_ENTRIES),
    presentedSignatures: presentedHistory.presentedSignatures,
    declinedSignatures,
  };
}

/** Marks every candidate as declined when a player takes the shard alternative. */
export function recordMajorRewardDecline(
  history: MajorRewardHistory,
  offer: PendingBossReward,
): MajorRewardHistory {
  const presentedHistory = recordMajorRewardOffer(history, offer);
  let declinedSignatures = [...presentedHistory.declinedSignatures];
  for (const choice of offer.choices) {
    declinedSignatures = [...appendDistinctRecent(
      declinedSignatures,
      itemPerformanceSignature(choice),
    )];
  }
  return { ...presentedHistory, declinedSignatures };
}

/** Adds a crafted item to the run's reward history for later duplicate checks. */
export function recordEquipmentAcquisition(
  history: MajorRewardHistory,
  item: ItemInstance,
): MajorRewardHistory {
  const signature = itemPerformanceSignature(item);
  const acquired = history.acquired.filter(
    /** 제작 등으로 다시 얻은 장비의 성능 서명을 한 번만 남긴다. */
    (entry) => entry.signature !== signature);
  acquired.push({
    defId: item.defId,
    signature,
    isUnique: item.rarity === 'unique',
  });
  return { ...history, acquired: acquired.slice(-MAX_MAJOR_REWARD_HISTORY_ENTRIES) };
}

/**
 * 선택지가 플레이어에게 공개된 시점을 기록해 나중의 미선택 보상도 억제할 수 있게 합니다.
 */
export function recordMajorRewardOffer(
  history: MajorRewardHistory,
  offer: PendingBossReward,
): MajorRewardHistory {
  let presentedSignatures = [...history.presentedSignatures];
  for (const choice of offer.choices) {
    presentedSignatures = [...appendDistinctRecent(
      presentedSignatures,
      itemPerformanceSignature(choice),
    )];
  }
  return { ...history, presentedSignatures };
}

export interface EquipmentComparison {
  readonly attackDiff: number;
  readonly meleePowerDiff: number;
  readonly rangedPowerDiff: number;
  readonly spellPowerDiff: number;
  readonly strDiff: number;
  readonly dexDiff: number;
  readonly intDiff: number;
  readonly defenseDiff: number;
  readonly maxHpDiff: number;
  readonly maxManaDiff: number;
  readonly maxStaminaDiff: number;
  readonly poisonResistDiff: number;
  readonly fireResistDiff: number;
  readonly specialNotes: readonly string[];
}

/** 기본 정의에서 일반(common) 아이템 인스턴스를 생성합니다. */
export function createBaseItemInstance(
  def: ContentItemDefinition,
  instanceId: string,
): ItemInstance {
  return {
    id: instanceId,
    defId: def.id,
    name: def.name,
    kind: def.kind,
    weaponType: def.weaponType,
    ...(def.buoyant && { buoyant: def.buoyant }),
    armorWeight: def.armorWeight,
    range: def.range,
    rarity: def.isUnique ? 'unique' : 'common',
    healAmount: def.healAmount,
    manaAmount: def.manaAmount,
    cleansesStatuses: def.cleansesStatuses,
    attackBonus: def.attackBonus,
    meleePowerBonus: def.meleePowerBonus,
    rangedPowerBonus: def.rangedPowerBonus,
    spellPowerBonus: def.spellPowerBonus,
    strBonus: def.strBonus,
    dexBonus: def.dexBonus,
    intBonus: def.intBonus,
    defenseBonus: def.defenseBonus,
    maxHpBonus: def.maxHpBonus,
    maxManaBonus: def.maxManaBonus,
    maxStaminaBonus: def.maxStaminaBonus,
    onHitStatusId: def.onHitStatusId,
    onHitStatusDuration: def.onHitStatusDuration,
    onHitStatusChance: def.onHitStatusChance,
    onKillHealHp: def.onKillHealHp,
    onKillGainMana: def.onKillGainMana,
    poisonResist: def.poisonResist,
    fireResist: def.fireResist,
    extraMeleeHit: def.extraMeleeHit,
    shootPierceCount: def.shootPierceCount,
    aoeRadiusBonus: def.aoeRadiusBonus,
    description: def.description,
  };
}

/** 접사 가중치의 누적 구간에서 하나를 뽑는다. 후보나 양의 가중치가 없으면 난수 상태를 보존한다. */
function pickWeightedAffix(
  initialRng: RngState,
  candidates: readonly AffixDefinition[],
): { readonly affix: AffixDefinition | null; readonly nextRng: RngState } {
  if (candidates.length === 0) {
    return { affix: null, nextRng: initialRng };
  }
  const totalWeight = candidates.reduce(/** 추첨할 정수 구간의 상한을 구한다. */ (acc, a) => acc + a.weight, 0);
  if (totalWeight <= 0) {
    return { affix: null, nextRng: initialRng };
  }
  const roll = nextInt(initialRng, 1, totalWeight);
  let cursor = 0;
  for (const cand of candidates) {
    cursor += cand.weight;
    if (roll.value <= cursor) {
      return { affix: cand, nextRng: roll.next };
    }
  }
  return { affix: candidates[candidates.length - 1]!, nextRng: roll.next };
}

/** 범위가 지정된 경우에만 난수 한 개를 쓰며 고정값과 기본 0은 상태를 유지한다. */
function rollRangeOrFlat(
  initialRng: RngState,
  flat: number | undefined,
  range: readonly [number, number] | undefined,
): { readonly value: number; readonly nextRng: RngState } {
  if (range) {
    const res = nextInt(initialRng, range[0], range[1]);
    return { value: res.value, nextRng: res.next };
  }
  return { value: flat ?? 0, nextRng: initialRng };
}

interface WeaponPowerContributions {
  readonly melee: number;
  readonly ranged: number;
  readonly spell: number;
}

/** 기존 공격 보너스를 해당 무기의 주 공격 유형에만 적용해 세 종류의 위력으로 나눈다. */
function weaponPowerContributions(
  item:
    | Pick<
        ItemInstance,
        | 'weaponType'
        | 'attackBonus'
        | 'meleePowerBonus'
        | 'rangedPowerBonus'
        | 'spellPowerBonus'
      >
    | null,
): WeaponPowerContributions {
  if (!item) return { melee: 0, ranged: 0, spell: 0 };
  return {
    melee:
      item.weaponType === 'bow' || item.weaponType === 'staff'
        ? (item.meleePowerBonus ?? 0)
        : (item.meleePowerBonus ?? item.attackBonus ?? 0),
    ranged:
      item.weaponType === 'bow'
        ? (item.rangedPowerBonus ?? item.attackBonus ?? 0)
        : (item.rangedPowerBonus ?? 0),
    spell:
      item.weaponType === 'staff'
        ? (item.spellPowerBonus ?? item.attackBonus ?? 0)
        : (item.spellPowerBonus ?? 0),
  };
}

/** 활은 원거리, 지팡이는 주문, 그 외에는 근접 위력으로 대표값을 고른다. */
function primaryWeaponPower(item: ItemInstance | null): number {
  const powers = weaponPowerContributions(item);
  if (item?.weaponType === 'bow') return powers.ranged;
  if (item?.weaponType === 'staff') return powers.spell;
  return powers.melee;
}

/** 장비의 실제 수치와 발동 효과를 설명에 반영하고 상태 ID를 이름으로 해석한다. */
function formatItemDescription(
  item: Omit<ItemInstance, 'description'>,
  content: ContentPack,
): string {
  const parts: string[] = [];
  const powers = weaponPowerContributions(item);
  if (item.weaponType === 'bow') {
    if (powers.ranged) parts.push(`원거리 위력 +${powers.ranged}`);
    if (item.range) parts.push(`사거리 ${item.range}`);
  } else if (item.weaponType === 'staff') {
    if (powers.spell) parts.push(`주문 위력 +${powers.spell}`);
  } else {
    if (powers.melee) parts.push(`근접 위력 +${powers.melee}`);
  }
  if (item.strBonus) parts.push(`힘 +${item.strBonus}`);
  if (item.dexBonus) parts.push(`민첩 +${item.dexBonus}`);
  if (item.intBonus) parts.push(`지능 +${item.intBonus}`);
  if (item.defenseBonus) parts.push(`방어 +${item.defenseBonus}`);
  if (item.maxHpBonus) parts.push(`최대 HP +${item.maxHpBonus}`);
  if (item.maxManaBonus) parts.push(`최대 MP +${item.maxManaBonus}`);
  if (item.maxStaminaBonus) parts.push(`최대 ST +${item.maxStaminaBonus}`);
  if (item.poisonResist) parts.push(`독 저항 +${item.poisonResist}`);
  if (item.fireResist) parts.push(`화염 저항 +${item.fireResist}`);
  if (item.onHitStatusId) {
    const statusName =
      content.statuses.get(item.onHitStatusId)?.name ?? item.onHitStatusId;
    const pct = Math.round((item.onHitStatusChance ?? 1) * 100);
    parts.push(
      `적중 시 ${pct}% ${statusName}(${item.onHitStatusDuration ?? 2}턴)`,
    );
  }
  if (item.onKillHealHp) parts.push(`처치 시 HP +${item.onKillHealHp}`);
  if (item.onKillGainMana) parts.push(`처치 시 MP +${item.onKillGainMana}`);
  if (item.extraMeleeHit) parts.push(`근접 부가 타격 +${item.extraMeleeHit}회`);
  if (item.shootPierceCount) parts.push(`사격 관통 +${item.shootPierceCount}`);
  if (item.aoeRadiusBonus) parts.push(`광역 반경 +${item.aoeRadiusBonus}`);
  return parts.length > 0 ? parts.join(', ') : '기본 장비';
}

/**
 * 시드 기반 RNG로 장비 인스턴스(희귀도·접두/접미 옵션·수치)를 확정 생성합니다.
 * 소비 아이템은 기본 인스턴스로 생성됩니다.
 */
export function rollEquipmentInstance(
  initialRng: RngState,
  content: ContentPack,
  def: ContentItemDefinition,
  depth: number,
  instanceId: string,
  forcedRarity?: ItemRarity,
): { readonly item: ItemInstance; readonly nextRng: RngState } {
  const { kind } = def;
  if (kind === 'consumable') {
    return {
      item: createBaseItemInstance(def, instanceId),
      nextRng: initialRng,
    };
  }

  let rng = initialRng;
  let rarity: ItemRarity = forcedRarity ?? 'common';
  if (!forcedRarity) {
    const roll = nextFloat(rng);
    rng = roll.next;
    if (roll.value < 0.1) {
      rarity = 'rare';
    } else if (roll.value < 0.45) {
      rarity = 'magic';
    } else {
      rarity = 'common';
    }
  }

  const compatible = [...content.affixes.values()].filter(
    /** 진행 깊이와 장비 종류·무기 유형에 허용된 접사만 남긴다. */
    (a) =>
      a.minDepth <= depth &&
      a.appliesTo.includes(kind) &&
      (!a.weaponTypes || (def.weaponType && a.weaponTypes.includes(def.weaponType))),
  );
  const prefixes = compatible.filter(/** 앞쪽 접사 추첨에 쓸 후보를 모은다. */ (a) => a.slot === 'prefix');
  const suffixes = compatible.filter(/** 뒤쪽 접사는 별도 풀로 뽑는다. */ (a) => a.slot === 'suffix');

  const chosen: AffixDefinition[] = [];
  if (rarity === 'magic') {
    const pickPrefixFirst = nextFloat(rng);
    rng = pickPrefixFirst.next;
    const primaryPool =
      pickPrefixFirst.value < 0.5 && prefixes.length > 0
        ? prefixes
        : suffixes.length > 0
          ? suffixes
          : prefixes;
    const picked = pickWeightedAffix(rng, primaryPool);
    rng = picked.nextRng;
    if (picked.affix) chosen.push(picked.affix);
  } else if (rarity === 'rare') {
    const pickedPrefix = pickWeightedAffix(rng, prefixes);
    rng = pickedPrefix.nextRng;
    if (pickedPrefix.affix) chosen.push(pickedPrefix.affix);

    const eligibleSuffixes = suffixes.filter(
      /** 먼저 고른 앞쪽 접사와 같은 배타 그룹은 조합하지 않는다. */
      (s) =>
        !pickedPrefix.affix?.exclusiveGroup ||
        s.exclusiveGroup !== pickedPrefix.affix.exclusiveGroup,
    );
    const pickedSuffix = pickWeightedAffix(rng, eligibleSuffixes);
    rng = pickedSuffix.nextRng;
    if (pickedSuffix.affix) chosen.push(pickedSuffix.affix);
  }

  if (chosen.length === 0 && rarity !== 'unique') {
    rarity = 'common';
  }

  let attackBonus = def.attackBonus ?? 0;
  let meleePowerBonus =
    def.meleePowerBonus ??
    (def.weaponType === 'melee' || def.weaponType === 'dagger' || def.weaponType === 'katana'
      ? attackBonus
      : 0);
  let rangedPowerBonus =
    def.rangedPowerBonus ?? (def.weaponType === 'bow' ? attackBonus : 0);
  let spellPowerBonus =
    def.spellPowerBonus ?? (def.weaponType === 'staff' ? attackBonus : 0);
  let affixLegacyPowerBonus = 0;
  let strBonus = def.strBonus ?? 0;
  let dexBonus = def.dexBonus ?? 0;
  let intBonus = def.intBonus ?? 0;
  let defenseBonus = def.defenseBonus ?? 0;
  let maxHpBonus = def.maxHpBonus ?? 0;
  let maxManaBonus = def.maxManaBonus ?? 0;
  let maxStaminaBonus = def.maxStaminaBonus ?? 0;
  let poisonResist = def.poisonResist ?? 0;
  let fireResist = def.fireResist ?? 0;
  let onKillHealHp = def.onKillHealHp ?? 0;
  let onKillGainMana = def.onKillGainMana ?? 0;
  let onHitStatusId: string | undefined = def.onHitStatusId;
  let onHitStatusDuration: number | undefined = def.onHitStatusDuration;
  let onHitStatusChance: number | undefined = def.onHitStatusChance;

  for (const affix of chosen) {
    const atkRoll = rollRangeOrFlat(rng, affix.attackBonus, affix.attackBonusRange);
    rng = atkRoll.nextRng;
    attackBonus += atkRoll.value;
    affixLegacyPowerBonus += atkRoll.value;

    meleePowerBonus += affix.meleePowerBonus ?? 0;
    rangedPowerBonus += affix.rangedPowerBonus ?? 0;
    spellPowerBonus += affix.spellPowerBonus ?? 0;
    strBonus += affix.strBonus ?? 0;
    dexBonus += affix.dexBonus ?? 0;
    intBonus += affix.intBonus ?? 0;

    const defRoll = rollRangeOrFlat(
      rng,
      affix.defenseBonus,
      affix.defenseBonusRange,
    );
    rng = defRoll.nextRng;
    defenseBonus += defRoll.value;

    const hpRoll = rollRangeOrFlat(rng, affix.maxHpBonus, affix.maxHpBonusRange);
    rng = hpRoll.nextRng;
    maxHpBonus += hpRoll.value;

    maxManaBonus += affix.maxManaBonus ?? 0;
    maxStaminaBonus += affix.maxStaminaBonus ?? 0;
    poisonResist += affix.poisonResist ?? 0;
    fireResist += affix.fireResist ?? 0;
    onKillHealHp += affix.onKillHealHp ?? 0;
    onKillGainMana += affix.onKillGainMana ?? 0;

    if (affix.onHitStatusId && !onHitStatusId) {
      onHitStatusId = affix.onHitStatusId;
      onHitStatusDuration = affix.onHitStatusDuration;
      onHitStatusChance = affix.onHitStatusChance;
    }
  }

  if (def.kind === 'weapon' && affixLegacyPowerBonus > 0) {
    if (def.weaponType === 'bow') rangedPowerBonus += affixLegacyPowerBonus;
    else if (def.weaponType === 'staff') spellPowerBonus += affixLegacyPowerBonus;
    else meleePowerBonus += affixLegacyPowerBonus;
  }

  const prefixName = chosen.find(/** 이름 앞에 붙일 접사를 추첨 결과에서 찾는다. */ (a) => a.slot === 'prefix')?.name;
  const suffixName = chosen.find(/** 이름 뒤에 표시할 접사를 선택한다. */ (a) => a.slot === 'suffix')?.name;
  let displayName = def.name;
  if (prefixName) displayName = `${prefixName} ${displayName}`;
  if (suffixName) displayName = `${displayName} (${suffixName})`;

  const baseObj: Omit<ItemInstance, 'description'> = {
    id: instanceId,
    defId: def.id,
    name: displayName,
    kind: def.kind,
    weaponType: def.weaponType,
    ...(def.buoyant && { buoyant: def.buoyant }),
    armorWeight: def.armorWeight,
    range: def.range,
    rarity,
    affixIds: chosen.map(/** 구성된 장비가 참조할 접사 ID를 추첨 순서대로 보존한다. */ (a) => a.id),
    attackBonus: attackBonus > 0 ? attackBonus : undefined,
    meleePowerBonus: meleePowerBonus > 0 ? meleePowerBonus : undefined,
    rangedPowerBonus: rangedPowerBonus > 0 ? rangedPowerBonus : undefined,
    spellPowerBonus: spellPowerBonus > 0 ? spellPowerBonus : undefined,
    strBonus: strBonus > 0 ? strBonus : undefined,
    dexBonus: dexBonus > 0 ? dexBonus : undefined,
    intBonus: intBonus > 0 ? intBonus : undefined,
    defenseBonus: defenseBonus > 0 ? defenseBonus : undefined,
    maxHpBonus: maxHpBonus > 0 ? maxHpBonus : undefined,
    maxManaBonus: maxManaBonus > 0 ? maxManaBonus : undefined,
    maxStaminaBonus: maxStaminaBonus > 0 ? maxStaminaBonus : undefined,
    poisonResist: poisonResist > 0 ? poisonResist : undefined,
    fireResist: fireResist > 0 ? fireResist : undefined,
    onKillHealHp: onKillHealHp > 0 ? onKillHealHp : undefined,
    onKillGainMana: onKillGainMana > 0 ? onKillGainMana : undefined,
    onHitStatusId,
    onHitStatusDuration,
    onHitStatusChance,
  };

  return {
    item: {
      ...baseObj,
      description: formatItemDescription(baseObj, content),
    },
    nextRng: rng,
  };
}

/** 근접 위력에 힘 보너스 두 점당 한 점을 더한 비교값을 구한다. */
function itemMeleeContrib(item: ItemInstance | null): number {
  if (!item) return 0;
  return weaponPowerContributions(item).melee + Math.floor((item.strBonus ?? 0) / 2);
}

/** 민첩 기여분과 중갑 감점을 반영한 원거리 장비 비교값을 구한다. */
function itemRangedContrib(item: ItemInstance | null): number {
  if (!item) return 0;
  const heavyPenalty = item.armorWeight === 'heavy' ? 2 : 0;
  return (
    weaponPowerContributions(item).ranged +
    Math.floor((item.dexBonus ?? 0) / 2) -
    heavyPenalty
  );
}

/** 지능 기여분과 중갑 감점을 반영한 주문 장비 비교값을 구한다. */
function itemSpellContrib(item: ItemInstance | null): number {
  if (!item) return 0;
  const heavyPenalty = item.armorWeight === 'heavy' ? 2 : 0;
  return (
    weaponPowerContributions(item).spell +
    Math.floor((item.intBonus ?? 0) / 2) -
    heavyPenalty
  );
}

/** 후보 장비를 현재 장착 장비와 비교해 수치 차이와 특수 효과 요약을 반환합니다. */
export function compareEquipment(
  candidate: ItemInstance,
  equipped: ItemInstance | null,
): EquipmentComparison {
  const attackDiff = primaryWeaponPower(candidate) - primaryWeaponPower(equipped);
  const meleePowerDiff = itemMeleeContrib(candidate) - itemMeleeContrib(equipped);
  const rangedPowerDiff = itemRangedContrib(candidate) - itemRangedContrib(equipped);
  const spellPowerDiff = itemSpellContrib(candidate) - itemSpellContrib(equipped);
  const strDiff = (candidate.strBonus ?? 0) - (equipped?.strBonus ?? 0);
  const dexDiff = (candidate.dexBonus ?? 0) - (equipped?.dexBonus ?? 0);
  const intDiff = (candidate.intBonus ?? 0) - (equipped?.intBonus ?? 0);
  const defenseDiff =
    (candidate.defenseBonus ?? 0) - (equipped?.defenseBonus ?? 0);
  const maxHpDiff = (candidate.maxHpBonus ?? 0) - (equipped?.maxHpBonus ?? 0);
  const maxManaDiff =
    (candidate.maxManaBonus ?? 0) - (equipped?.maxManaBonus ?? 0);
  const maxStaminaDiff =
    (candidate.maxStaminaBonus ?? 0) - (equipped?.maxStaminaBonus ?? 0);
  const poisonResistDiff =
    (candidate.poisonResist ?? 0) - (equipped?.poisonResist ?? 0);
  const fireResistDiff =
    (candidate.fireResist ?? 0) - (equipped?.fireResist ?? 0);

  const specialNotes: string[] = [];
  if (candidate.weaponType && candidate.weaponType !== equipped?.weaponType) {
    const label =
      candidate.weaponType === 'bow'
        ? `원거리 활(사거리 ${candidate.range ?? 5})`
        : candidate.weaponType === 'staff'
          ? '주문 지팡이'
          : candidate.weaponType === 'dagger'
            ? '경량 단검(STR/DEX)'
            : candidate.weaponType === 'katana'
              ? '카타나(STR/DEX 이중)'
              : '근접 무기';
    specialNotes.push(`무기 유형: ${label}`);
  }
  if (candidate.armorWeight === 'heavy' && equipped?.armorWeight !== 'heavy') {
    specialNotes.push('중갑 페널티: 원거리/주문 위력 -2');
  } else if (
    candidate.armorWeight &&
    candidate.armorWeight !== 'heavy' &&
    equipped?.armorWeight === 'heavy'
  ) {
    specialNotes.push('중갑 페널티 해제: 원거리/주문 위력 +2');
  }
  if (candidate.onHitStatusId && candidate.onHitStatusId !== equipped?.onHitStatusId) {
    specialNotes.push(`적중 효과 추가: ${candidate.onHitStatusId}`);
  } else if (!candidate.onHitStatusId && equipped?.onHitStatusId) {
    specialNotes.push(`적중 효과 상실: ${equipped.onHitStatusId}`);
  }
  if ((candidate.onKillHealHp ?? 0) !== (equipped?.onKillHealHp ?? 0)) {
    const d = (candidate.onKillHealHp ?? 0) - (equipped?.onKillHealHp ?? 0);
    specialNotes.push(`처치 시 HP ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.onKillGainMana ?? 0) !== (equipped?.onKillGainMana ?? 0)) {
    const d = (candidate.onKillGainMana ?? 0) - (equipped?.onKillGainMana ?? 0);
    specialNotes.push(`처치 시 MP ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.extraMeleeHit ?? 0) !== (equipped?.extraMeleeHit ?? 0)) {
    const d = (candidate.extraMeleeHit ?? 0) - (equipped?.extraMeleeHit ?? 0);
    specialNotes.push(`근접 부가 타격 ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.shootPierceCount ?? 0) !== (equipped?.shootPierceCount ?? 0)) {
    const d = (candidate.shootPierceCount ?? 0) - (equipped?.shootPierceCount ?? 0);
    specialNotes.push(`사격 관통 ${d > 0 ? `+${d}` : d}`);
  }
  if ((candidate.aoeRadiusBonus ?? 0) !== (equipped?.aoeRadiusBonus ?? 0)) {
    const d = (candidate.aoeRadiusBonus ?? 0) - (equipped?.aoeRadiusBonus ?? 0);
    specialNotes.push(`광역 반경 ${d > 0 ? `+${d}` : d}`);
  }

  return {
    attackDiff,
    meleePowerDiff,
    rangedPowerDiff,
    spellPowerDiff,
    strDiff,
    dexDiff,
    intDiff,
    defenseDiff,
    maxHpDiff,
    maxManaDiff,
    maxStaminaDiff,
    poisonResistDiff,
    fireResistDiff,
    specialNotes,
  };
}

/** 아이템의 정수 구매 가격을 계산합니다. */
export function getItemBuyPrice(item: ItemInstance): number {
  if (item.kind === 'consumable') {
    if (item.defId === 'greater_healing_potion') return 45;
    if (item.defId === 'antidote_herb') return 20;
    return 25;
  }
  const powers = weaponPowerContributions(item);
  const baseValue =
    60 +
    (powers.melee + powers.ranged + powers.spell) * 12 +
    (item.defenseBonus ?? 0) * 15 +
    (item.maxHpBonus ?? 0) * 4 +
    (item.maxManaBonus ?? 0) * 4 +
    (item.maxStaminaBonus ?? 0) * 4 +
    (item.onKillHealHp ?? 0) * 10 +
    (item.onKillGainMana ?? 0) * 10 +
    (item.poisonResist ?? 0) * 10 +
    (item.fireResist ?? 0) * 10 +
    (item.onHitStatusId ? 25 : 0);
  const mult =
    item.rarity === 'unique'
      ? 2.0
      : item.rarity === 'rare'
        ? 1.5
        : item.rarity === 'magic'
          ? 1.25
          : 1.0;
  return Math.max(15, Math.round(baseValue * mult));
}

/** 아이템의 정수 판매 가격을 계산합니다 (항상 구매가보다 낮음). */
export function getItemSellPrice(item: ItemInstance): number {
  const buy = getItemBuyPrice(item);
  return Math.max(1, Math.min(buy - 1, Math.floor(buy * 0.4)));
}

/** 보상 후보와 자동 장착에서 같은 직업 선호를 사용한다. */
export function isClassPreferredItem(def: Pick<ContentItemDefinition, 'kind' | 'weaponType' | 'armorWeight'>, classId: string): boolean {
  if (def.kind === 'consumable') return true;
  if (def.kind === 'weapon') {
    if (classId === 'ranger') return def.weaponType === 'bow';
    if (classId === 'pyromancer') return def.weaponType === 'staff';
    if (classId === 'rogue') return def.weaponType === 'dagger' || def.weaponType === 'bow';
    if (classId === 'swordsman') return def.weaponType === 'katana';
    return def.weaponType === 'melee' || def.weaponType === 'dagger';
  }
  if (def.kind === 'armor') {
    if (classId === 'pyromancer') return def.armorWeight === 'robe' || def.armorWeight === 'light';
    if (classId === 'ranger' || classId === 'rogue' || classId === 'swordsman') return def.armorWeight !== 'heavy';
    return true;
  }
  return false;
}

/** 기술·사격·특수 효과가 동등할 때에만 교체 후 수치가 엄격하게 열세인지 비교한다. */
function isStrictlyInferiorEquipment(
  candidate: EquipmentItemInstance,
  alternative: EquipmentItemInstance,
  player: Actor,
  content: ContentPack,
): boolean {
  if (candidate.kind !== alternative.kind) return false;

  const candidateAfter = previewEquipmentChange(player, candidate, content).after;
  const alternativeAfter = previewEquipmentChange(player, alternative, content).after;
  if (
    candidateAfter.weaponType !== alternativeAfter.weaponType ||
    candidateAfter.canShoot !== alternativeAfter.canShoot ||
    candidateAfter.shootRange !== alternativeAfter.shootRange ||
    JSON.stringify(candidateAfter.skills) !== JSON.stringify(alternativeAfter.skills) ||
    JSON.stringify(candidateAfter.effects) !== JSON.stringify(alternativeAfter.effects)
  ) {
    return false;
  }

  const candidateValues = [
    candidateAfter.stats.str,
    candidateAfter.stats.dex,
    candidateAfter.stats.int,
    candidateAfter.meleePower,
    candidateAfter.rangedPower,
    candidateAfter.spellPower,
    candidateAfter.defense,
    candidateAfter.fireResist,
    candidateAfter.poisonResist,
    candidateAfter.maxHp,
    candidateAfter.maxMana,
    candidateAfter.maxStamina,
  ];
  const alternativeValues = [
    alternativeAfter.stats.str,
    alternativeAfter.stats.dex,
    alternativeAfter.stats.int,
    alternativeAfter.meleePower,
    alternativeAfter.rangedPower,
    alternativeAfter.spellPower,
    alternativeAfter.defense,
    alternativeAfter.fireResist,
    alternativeAfter.poisonResist,
    alternativeAfter.maxHp,
    alternativeAfter.maxMana,
    alternativeAfter.maxStamina,
  ];
  return (
    candidateValues.every(
      /** 한 항목이라도 후보가 앞서면 열세로 분류하지 않는다. */
      (value, idx) => value <= alternativeValues[idx]!) &&
    candidateValues.some(/** 수치까지 전부 같으면 엄격한 열세에서 제외한다. */ (value, idx) => value < alternativeValues[idx]!)
  );
}

/** 소지·획득·거절 이력과 장착 효과를 반영해 공급처별 추첨 가중치를 구한다. 난수는 소비하지 않는다. */
export function getMajorRewardCandidateWeight(params: {
  readonly candidate: ItemInstance;
  readonly player: Actor;
  readonly content: ContentPack;
  readonly rewardHistory: MajorRewardHistory;
  readonly source: MajorRewardSource;
  readonly repeatWeighting?: MajorRewardRepeatWeighting | undefined;
}): number {
  const {
    candidate,
    player,
    content,
    rewardHistory,
    source,
    repeatWeighting = 'normal',
  } = params;
  const signature = itemPerformanceSignature(candidate);
  const owned = [
    player.equippedWeapon,
    player.equippedArmor,
    ...player.inventory,
  ].filter(/** 비어 있는 장비 슬롯은 소지품 비교에서 제외한다. */ (item): item is ItemInstance => item !== null);
  const candidateIsUnique =
    candidate.rarity === 'unique' ||
    content.items.get(candidate.defId)?.isUnique === true;
  const sameUniqueWasAcquired =
    candidateIsUnique &&
    rewardHistory.acquired.some(
      /** 지금은 버렸더라도 과거에 얻은 같은 고유 장비를 찾는다. */
      (entry) => entry.isUnique && entry.defId === candidate.defId,
    );
  const sameUniqueIsOwned =
    candidateIsUnique &&
    owned.some(
      /** 장착 중이거나 가방에 있는 동일한 고유 장비를 찾는다. */
      (item) =>
        item.defId === candidate.defId &&
        (item.rarity === 'unique' || content.items.get(item.defId)?.isUnique === true),
    );

  const sameSignatureIsOwned = owned.some(
    /** 이름과 인스턴스 ID가 달라도 같은 성능이면 반복 후보로 센다. */
    (item) => itemPerformanceSignature(item) === signature,
  );
  const isStrictlyInferiorToOwned =
    isEquipmentItemInstance(candidate) &&
    owned.some(
      /** 이미 소지한 장비에 비해 확실히 손해인 선택지를 찾는다. */
      (item) =>
        isEquipmentItemInstance(item) &&
        isStrictlyInferiorEquipment(candidate, item, player, content),
    );
  const wasDeclined = rewardHistory.declinedSignatures.includes(signature);
  const wasPresented = rewardHistory.presentedSignatures.includes(signature);
  const isRepeat =
    sameUniqueWasAcquired ||
    sameUniqueIsOwned ||
    sameSignatureIsOwned ||
    isStrictlyInferiorToOwned ||
    wasDeclined ||
    wasPresented;

  if (repeatWeighting === 'uniform') {
    return Math.pow(isRepeat ? 1 : candidateIsUnique ? 1.5 : 1, SOURCE_REPEAT_STRENGTH[source]);
  }

  let baseWeight = 1;
  if (sameUniqueWasAcquired || sameUniqueIsOwned) {
    baseWeight = 0.05;
  } else if (sameSignatureIsOwned) {
    baseWeight = 0.1;
  } else if (isStrictlyInferiorToOwned) {
    baseWeight = 0.25;
  } else if (wasDeclined || wasPresented) {
    baseWeight = 0.6;
  } else if (candidateIsUnique) {
    baseWeight = 1.5;
  }

  return Math.pow(baseWeight, SOURCE_REPEAT_STRENGTH[source]);
}

/** 이미 뽑은 장비와 다른 역할의 보상을 우선할 때 쓸 분류 키를 구한다. */
function rewardRole(item: ItemInstance): string {
  if (item.kind === 'weapon') return `weapon:${item.weaponType ?? 'unknown'}`;
  if (item.kind === 'armor') return `armor:${item.armorWeight ?? 'unknown'}`;
  return 'consumable';
}

/** 후보가 있으면 난수 한 개로 가중 추첨하고 다음 상태를 돌려준다. 빈 풀에서는 선택하지 않는다. */
function pickWeightedCandidate<T>(
  rng: RngState,
  candidates: readonly T[],
  weightOf: (candidate: T) => number,
): { readonly candidate: T; readonly nextRng: RngState } | undefined {
  if (candidates.length === 0) return undefined;
  const weights = candidates.map(weightOf);
  const totalWeight = weights.reduce(/** 실수 난수를 누적 가중치 구간에 맞춰 늘릴 총합이다. */ (sum, weight) => sum + weight, 0);
  const roll = nextFloat(rng);
  let cursor = roll.value * totalWeight;
  for (let idx = 0; idx < candidates.length; idx += 1) {
    cursor -= weights[idx]!;
    if (cursor < 0 || idx === candidates.length - 1) {
      return { candidate: candidates[idx]!, nextRng: roll.next };
    }
  }
  return { candidate: candidates[candidates.length - 1]!, nextRng: roll.next };
}

/** 주요 보상 정의의 희귀도와 해당 공급 단계로 최종 아이템 인스턴스를 확정합니다. */
export function createMajorRewardInstance(
  initialRng: RngState,
  content: ContentPack,
  def: ContentItemDefinition,
  progressionStage: number,
  instanceId: string,
  rarity: ItemRarity,
): { readonly item: ItemInstance; readonly nextRng: RngState } {
  if (rarity === 'unique') {
    return {
      item: createBaseItemInstance(def, instanceId),
      nextRng: initialRng,
    };
  }
  return rollEquipmentInstance(
    initialRng,
    content,
    def,
    progressionStage,
    instanceId,
    rarity,
  );
}

/**
 * 주요 보상 풀에서 시드 결정론적으로 최대 count(2~3)개 후보를 선택합니다.
 * 풀에 현재 직업에 적합한 후보가 있으면 최소 1개를 우선 보장합니다.
 */
export function selectMajorRewardCandidates(params: {
  readonly rng: RngState;
  readonly content: ContentPack;
  readonly poolIds?: readonly string[] | undefined;
  readonly majorRewardOptions?: readonly MajorRewardOption[] | undefined;
  readonly progressionStage: number;
  readonly count: number;
  readonly classId: string;
  readonly idPrefix: string;
  readonly player: Actor;
  readonly rewardHistory: MajorRewardHistory;
  readonly source: MajorRewardSource;
  readonly repeatWeighting?: MajorRewardRepeatWeighting | undefined;
}): { readonly choices: ItemInstance[]; readonly nextRng: RngState } {
  let nextRng = params.rng;
  const candidates: Array<{
    readonly def: ContentItemDefinition;
    readonly rarity: ItemRarity;
  }> = params.majorRewardOptions
    ? params.majorRewardOptions
        .flatMap(/** 명시된 공급 단계와 일반 장비의 최소 깊이를 만족하는 정의만 후보로 바꾼다. */ (option) => {
          const def = params.content.items.get(option.itemId);
          if (
            option.minStage > params.progressionStage ||
            !def ||
            (!def.isUnique && def.minDepth > params.progressionStage)
          ) {
            return [];
          }
          return [{ def, rarity: option.rarity }];
        })
    : (params.poolIds ?? [])
        .flatMap(/** 이전 형식의 풀은 존재하는 정의만 고유·일반으로 구분해 읽는다. */ (id) => {
          const def = params.content.items.get(id);
          if (!def) return [];
          return [{ def, rarity: def.isUnique ? 'unique' as const : 'common' as const }];
        });
  const uniqueCandidates = candidates.filter(
    /** 같은 정의는 가장 먼저 지정된 후보만 유지한다. */
    (candidate, idx) =>
      candidates.findIndex(
        /** 같은 원본 ID의 최초 위치를 찾아 제시 순서를 지킨다. */
        (other) => other.def.id === candidate.def.id) === idx,
  );
  if (uniqueCandidates.length === 0) {
    return { choices: [], nextRng };
  }

  const preparedCandidates: ItemInstance[] = [];
  for (const candidate of uniqueCandidates) {
    const reward = createMajorRewardInstance(
      nextRng,
      params.content,
      candidate.def,
      params.progressionStage,
      `${params.idPrefix}-${candidate.def.id}`,
      candidate.rarity,
    );
    nextRng = reward.nextRng;
    if (
      preparedCandidates.some(
        /** 접사를 확정한 뒤 성능까지 같은 보상은 다시 제시하지 않는다. */
        (item) => itemPerformanceSignature(item) === itemPerformanceSignature(reward.item),
      )
    ) {
      continue;
    }
    preparedCandidates.push(reward.item);
  }

  const weights = new Map(
    preparedCandidates.map(/** 추첨 전의 소지품과 이력으로 모든 후보의 가중치를 한 번만 평가한다. */ (item) => [
      item,
      getMajorRewardCandidateWeight({
        candidate: item,
        player: params.player,
        content: params.content,
        rewardHistory: params.rewardHistory,
        source: params.source,
        repeatWeighting: params.repeatWeighting,
      }),
    ]),
  );
  const remaining = [...preparedCandidates];
  const selected: ItemInstance[] = [];
  const preferred = remaining.filter(/** 첫 선택에서 우선할 직업 선호 장비를 모은다. */ (item) => {
    const def = params.content.items.get(item.defId);
    return Boolean(def && isClassPreferredItem(def, params.classId));
  });
  const firstPick = pickWeightedCandidate(
    nextRng,
    preferred.length > 0 ? preferred : remaining,
    /** 첫 후보도 반복 감점을 적용하고 가중치가 없을 때만 기본값을 쓴다. */
    (item) => weights.get(item) ?? 1,
  );
  if (firstPick && params.count > 0) {
    nextRng = firstPick.nextRng;
    selected.push(firstPick.candidate);
    remaining.splice(remaining.indexOf(firstPick.candidate), 1);
  }

  while (selected.length < params.count && remaining.length > 0) {
    const roles = new Set(selected.map(rewardRole));
    const diverse = remaining.filter(
      /** 이미 고른 장비와 역할이 겹치지 않는 후보를 먼저 시도한다. */
      (item) => !roles.has(rewardRole(item)));
    const nextPick = pickWeightedCandidate(
      nextRng,
      diverse.length > 0 ? diverse : remaining,
      /** 남은 후보는 최초 계산한 가중치를 재사용한다. */
      (item) => weights.get(item) ?? 1,
    );
    if (!nextPick) break;
    nextRng = nextPick.nextRng;
    selected.push(nextPick.candidate);
    remaining.splice(remaining.indexOf(nextPick.candidate), 1);
  }

  return {
    choices: selected,
    nextRng,
  };
}
