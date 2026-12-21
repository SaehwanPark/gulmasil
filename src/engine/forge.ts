import type {
  AffixDefinition,
  ContentItemDefinition,
  ContentPack,
} from '../content/schema.ts';
import { createRng, pick, type RngState } from './rng.ts';
import { rollEquipmentInstance } from './loot.ts';
import type {
  FloorForge,
  ForgeTier,
  ForgeTierOffer,
  ItemInstance,
  ItemRarity,
} from './types.ts';

const FORGE_COSTS: Readonly<Record<ForgeTier, number>> = {
  magic: 5,
  rare: 10,
  unique: 18,
};

const RARITY_SHARD_YIELD: Readonly<Record<ItemRarity, number>> = {
  common: 1,
  magic: 2,
  rare: 4,
  unique: 8,
};

/** 진행 단계와 장비 종류를 확인하고 무기 전용 접사의 사용 가능 유형을 제한한다. */
function isApplicableAffix(
  def: ContentItemDefinition,
  affix: AffixDefinition,
  stage: number,
): boolean {
  const itemKind = def.kind === 'consumable' ? undefined : def.kind;
  return (
    affix.minDepth <= stage &&
    itemKind !== undefined &&
    affix.appliesTo.includes(itemKind) &&
    (!affix.weaponTypes ||
      (def.weaponType !== undefined && affix.weaponTypes.includes(def.weaponType)))
  );
}

/** 고유는 대장간 전용 정의, 마법은 접사 하나, 희귀는 양쪽 접사 풀이 필요하다. */
function canRollTier(
  def: ContentItemDefinition,
  tier: ForgeTier,
  stage: number,
  content: ContentPack,
): boolean {
  if (tier === 'unique') return Boolean(def.isUnique && def.forgeOnly);
  const applicable = [...content.affixes.values()].filter(/** 현 단계에서 이 장비에 실제로 부여할 수 있는 접사만 센다. */ (affix) =>
    isApplicableAffix(def, affix, stage),
  );
  if (tier === 'magic') return applicable.length > 0;
  return (
    applicable.some(/** 희귀 장비의 앞쪽 접사 후보가 있는지 확인한다. */ (affix) => affix.slot === 'prefix') &&
    applicable.some(/** 뒤쪽 접사까지 있어야 희귀 등급을 완성할 수 있다. */ (affix) => affix.slot === 'suffix')
  );
}

/** 빈 후보군은 난수를 소비하지 않고 건너뛴다. 후보가 있으면 하나를 뽑고 다음 상태를 넘긴다. */
function pickDefinition(
  rng: RngState,
  pool: readonly ContentItemDefinition[],
): { readonly chosen: ContentItemDefinition | undefined; readonly rng: RngState } {
  if (pool.length === 0) return { chosen: undefined, rng };
  const result = pick(rng, pool);
  return { chosen: result.value, rng: result.next };
}

/** 직업별 선호 무기·방어구·다른 무기에서 고른 뒤 중복 없이 최대 세 가지를 채운다. 대장간별 시드를 쓴다. */
function selectForgeDefinitions(
  seed: string,
  forgeId: string,
  tier: ForgeTier,
  stage: number,
  classId: string,
  content: ContentPack,
): readonly ContentItemDefinition[] {
  const allowKatana = classId === 'swordsman';
  const pool = [...content.items.values()].filter(
    /** 단계와 등급에 맞게 제작할 수 있는 무기와 방어구로 풀을 제한한다. */
    (def) =>
      (def.kind === 'weapon' || def.kind === 'armor') &&
      (allowKatana || def.weaponType !== 'katana') &&
      def.minDepth <= stage &&
      (tier === 'unique' ? Boolean(def.isUnique && def.forgeOnly) : !def.isUnique) &&
      canRollTier(def, tier, stage, content),
  );
  const classDef = content.classes.get(classId) ?? content.courtHeroes?.get(classId);
  const preferredWeaponType = classDef?.startingItemIds
    .map(/** 초기 지급 순서대로 직업의 장비 정의를 찾는다. */ (itemId) => content.items.get(itemId))
    .find(/** 첫 시작 무기의 유형을 직업 선호로 사용한다. */ (item) => item?.kind === 'weapon')?.weaponType;
  const preferredWeapons = pool.filter(
    /** 직업 선호 무기를 우선 제안할 후보군이다. */
    (def) => def.kind === 'weapon' && def.weaponType === preferredWeaponType,
  );
  const armor = pool.filter(/** 무기 제안과 별도로 방어구 한 자리를 확보한다. */ (def) => def.kind === 'armor');
  const otherWeapons = pool.filter(
    /** 다른 무기 유형도 선택지에 남긴다. */
    (def) => def.kind === 'weapon' && def.weaponType !== preferredWeaponType,
  );
  const groups = [
    preferredWeapons.length > 0 ? preferredWeapons : pool.filter(
      /** 선호 유형을 고를 수 없을 때 전체 무기 중에서 뽑는다. */
      (def) => def.kind === 'weapon'),
    armor,
    otherWeapons,
  ];

  let rng = createRng(`${seed}::forge::${forgeId}::${stage}::${classId}::${tier}`);
  const selected: ContentItemDefinition[] = [];
  for (const group of groups) {
    const remaining = group.filter(
      /** 이미 채운 제안과 겹치지 않도록 이번 그룹을 좁힌다. */
      (def) => !selected.some(/** 같은 정의 ID는 다른 그룹에서도 중복으로 센다. */ (entry) => entry.id === def.id),
    );
    const result = pickDefinition(rng, remaining);
    rng = result.rng;
    if (result.chosen) selected.push(result.chosen);
  }
  while (selected.length < 3) {
    const remaining = pool.filter(
      /** 남은 자리는 전체 풀에서 아직 고르지 않은 정의로 채운다. */
      (def) => !selected.some(/** 접사 추첨 전이므로 원본 아이템 ID로 기선정 여부를 가린다. */ (entry) => entry.id === def.id),
    );
    if (remaining.length === 0) break;
    const result = pickDefinition(rng, remaining);
    rng = result.rng;
    if (!result.chosen) break;
    selected.push(result.chosen);
  }
  return selected;
}

/** 동일 대장간에서 다시 열어도 비용과 후보가 유지되도록 등급별 제안을 확정한다. */
function createTierOffer(
  seed: string,
  forgeId: string,
  stage: number,
  classId: string,
  content: ContentPack,
  tier: ForgeTier,
): ForgeTierOffer {
  const definitions = selectForgeDefinitions(
    seed,
    forgeId,
    tier,
    stage,
    classId,
    content,
  );
  const choices: ItemInstance[] = definitions.map(/** 정의별 독립 시드로 접사를 굴려 다른 후보의 난수 소비와 분리한다. */ (def) =>
    rollEquipmentInstance(
      createRng(`${seed}::forge-item::${forgeId}::${stage}::${tier}::${def.id}`),
      content,
      def,
      stage,
      `forge-${forgeId}-${tier}-${def.id}`,
      tier,
    ).item,
  );
  return { tier, cost: FORGE_COSTS[tier], choices };
}

/** 장비 희귀도로 분해 시 지급할 조각 수를 구한다. */
export function getReforgeShardValue(item: Pick<ItemInstance, 'rarity'>): number {
  return RARITY_SHARD_YIELD[item.rarity ?? 'common'];
}

/** Creates fixed station offers without advancing the run's combat RNG. */
export function createFloorForge(
  seed: string,
  forgeId: string,
  pos: FloorForge['pos'],
  stage: number,
  classId: string,
  content: ContentPack,
): FloorForge {
  const offers: readonly ForgeTierOffer[] = (['magic', 'rare', 'unique'] as const).map(
    /** 각 등급의 제안을 같은 층·직업 조건으로 미리 고정한다. */
    (tier) => createTierOffer(seed, forgeId, stage, classId, content, tier),
  );
  return { id: forgeId, pos, stage, remainingUses: 1, offers };
}

/** One alternative value is fixed from the strongest candidate in that offer. */
export function getRewardShardAlternative(
  choices: readonly ItemInstance[],
): number {
  return choices.reduce(
    /** 보상 장비 중 가장 큰 분해량을 대체 지급의 기준으로 삼는다. */
    (best, item) => Math.max(best, getReforgeShardValue(item)),
    0,
  );
}
