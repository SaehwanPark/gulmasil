import {
  findKnownPath,
  type Movement,
  GameSession,
  type PlayerObservation,
} from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import type { ContentPack } from '../src/content/schema.ts';
import {
  chebyshevDistance,
  directionBetween,
  DIRECTIONS,
  formatDeathCause,
  itemPerformanceSignature,
  MAX_INVENTORY_SIZE,
  offsetCoord,
  resolveSkillAreaAndTargets,
} from '../src/engine/index.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { isKnownHazardTile } from '../src/application/session.ts';
import { sameCoord, type Coord, type GameAction, type GameEvent, type ItemInstance } from '../src/engine/types.ts';

export type PolicyName =
  | 'aggressive'
  | 'defensive'
  | 'resource_conserving'
  | 'exploration_focused';

export interface PlaytestRunOptions {
  /** 일반 장비와 필수 관문 보상은 쓰되 건너뛸 수 있는 조우와 왕국의 곁길 두 곳은 생략한다. */
  readonly skipSideRewards?: boolean;
  /** 선택 장비를 생략할 때는 구입·교체·재련하지 않고 보상을 조각으로 전환한다. */
  readonly skipOptionalGear?: boolean;
  readonly majorRewardRepeatWeighting?: 'normal' | 'uniform' | undefined;
  readonly forgePolicy?: 'skip' | 'opportunistic' | undefined;
  readonly firstRouteNodeId?: string | undefined;
  /** 고정 분기 실험에서 원하는 다음 지역. 관문을 아직 못 봤으면 다른 편도 출구를 확정하지 않는다. */
  readonly destination?: string | undefined;
  /** 성채 공략 순서 비교용이다. 공개된 거점 관문에서만 미방문 입구를 고른다. */
  readonly citadelOrder?: readonly string[] | undefined;
}

/** 클래식에서 적을 향해 걸은 직전 경로다. 같은 칸에서 재접근할 때만 시야 밖으로 이어 간다. */
interface Approach {
  readonly floor: number;
  readonly enemyId: string;
  readonly from: Coord;
  readonly via: Coord;
  readonly goal: Coord;
  readonly attempts: number;
  readonly turn: number;
}

interface PolicyOptions extends PlaytestRunOptions {
  /** 경로 대조에서 전투 뒤에 찾아갈 공개된 조우다. */
  readonly landmark?: Coord | undefined;
  readonly pursuit?: { last?: Approach };
  readonly movement?: Movement;
  readonly visitedForges?: ReadonlySet<string>;
}

/** 탐색한 대장간을 원정 내에서 한 번만 방문하도록 지역·층과 공개 ID를 묶는다. */
export function forgeLocation(obs: PlayerObservation, id: string) {
  return (obs.currentNodeId ?? 'linear') + ':' + obs.currentFloor + ':' + id;
}

export interface RunMetric {
  readonly seed: string;
  readonly classId: string;
  readonly policy: PolicyName;
  readonly status: PlayerObservation['status'];
  readonly turns: number;
  readonly maxFloorReached: number;
  readonly relicCollected: boolean;
  readonly level: number;
  readonly gold: number;
  readonly reforgeShards: number;
  readonly visitedNodeIds: readonly string[];
  readonly collectedSealCount: number;
  readonly experience: PlaytestExperienceMetric;
  readonly deathCauseText?: string | undefined;
}

export interface PlaytestExperienceMetric {
  readonly majorRewardOffers: number;
  readonly majorRewardCandidates: number;
  readonly worthwhileMajorRewardOffers: number;
  readonly worthwhileMajorRewardCandidates: number;
  readonly worthlessMajorRewardOffers: number;
  readonly longestWorthlessRewardStreak: number;
  readonly repeatedPerformanceSignatureCandidates: number;
  readonly ownedPerformanceSignatureCandidates: number;
  readonly uniqueRewardCandidates: number;
  readonly repeatedUniqueRewardCandidates: number;
  readonly ownedUniqueRewardCandidates: number;
  readonly previouslyAcquiredUniqueRewardCandidates: number;
  readonly equipmentPickedUp: number;
  readonly equipmentRewarded: number;
  readonly rewardItemsEquippedWithin10Turns: number;
  readonly rewardItemsObservedWithin10Turns: number;
  readonly rewardItemEquippedTurns: number;
  readonly equipmentBought: number;
  readonly equipmentEquipped: number;
  readonly equippedItemTurns: number;
  readonly uniqueEffectItemTurns: number;
  readonly uniqueEffectAttackEvents: number;
  readonly uniqueEffectTriggers: number;
  readonly commonEquipmentAcquired: number;
  readonly magicEquipmentAcquired: number;
  readonly rareEquipmentAcquired: number;
  readonly uniqueEquipmentAcquired: number;
  readonly riskyEncounterOpportunities: number;
  readonly riskyEncounterAccepted: number;
  readonly riskyEncountersWithMajorReward: number;
  readonly shopsVisited: number;
  readonly shopEquipmentOffers: number;
  readonly shopPurchases: number;
  readonly inventoryCleanupActions: number;
  readonly shardsEarned: number;
  readonly shardsSpent: number;
  readonly rewardShardConversions: number;
  readonly salvagedItems: number;
  readonly forgeCrafts: number;
  readonly forgeLocationsSeen: number;
  readonly forgeLocationsVisited: number;
  readonly forgeCraftOpportunities: number;
  readonly goldSpent: number;
  readonly goldEarned: number;
}

/** 공개된 장착 전후 수치의 차이에 직업별 가중치를 적용한다. 맞지 않는 무기나 비교 정보가 없는 후보에는 -999를 준다. */
function scoreEquipmentUpgrade(
  candidate: NonNullable<PlayerObservation['player']['equippedWeapon']>,
  obs: PlayerObservation,
): number {
  if (obs.classId === 'ranger') {
    if (candidate.kind === 'weapon' && candidate.weaponType !== 'bow') return -999;
    const preview = obs.equipmentPreviews.find(
      /** 사냥꾼의 원거리 위력과 스태미나 비교에 쓸 미리보기를 찾는다. */
      (item) => item.itemId === candidate.id);
    if (!preview) return -999;
    return (
      (preview.after.rangedPower - preview.before.rangedPower) * 10 +
      (preview.after.defense - preview.before.defense) * 3 +
      (preview.after.maxStamina - preview.before.maxStamina) * 2 +
      (preview.after.maxHp - preview.before.maxHp)
    );
  }
  if (obs.classId === 'pyromancer') {
    if (candidate.kind === 'weapon' && candidate.weaponType !== 'staff') return -999;
    const preview = obs.equipmentPreviews.find(
      /** 화염술사의 주문 위력과 마나 비교에 쓸 미리보기를 찾는다. */
      (item) => item.itemId === candidate.id);
    if (!preview) return -999;
    return (
      (preview.after.spellPower - preview.before.spellPower) * 10 +
      (preview.after.maxMana - preview.before.maxMana) * 2 +
      (preview.after.defense - preview.before.defense) * 3 +
      (preview.after.maxHp - preview.before.maxHp)
    );
  }
  if (
    candidate.kind === 'weapon' &&
    (candidate.weaponType === 'bow' || candidate.weaponType === 'staff')
  ) {
    return -999;
  }
  const preview = obs.equipmentPreviews.find(
    /** 근접 위력과 방어, 성기사 주문 위력을 대조할 개체를 찾는다. */
    (item) => item.itemId === candidate.id);
  if (!preview) return -999;
  return (
    (preview.after.meleePower - preview.before.meleePower) * 10 +
    (preview.after.defense - preview.before.defense) * 5 +
    (preview.after.maxHp - preview.before.maxHp) * 2 +
    (preview.after.spellPower - preview.before.spellPower) *
      (obs.classId === 'paladin' ? 2 : 0)
  );
}

/** 가방에 자리가 있을 때 구매 가능한 장비 중 직업에 맞는 최고 개선 후보를 고른다. 없으면 null이다. */
function bestAffordableShopUpgrade(
  observation: PlayerObservation,
): NonNullable<PlayerObservation['visibleShop']>['stock'][number] | null {
  const shop = observation.visibleShop;
  if (
    !shop ||
    (!observation.unlimitedInventory && observation.player.inventory.length >= 12)
  ) {
    return null;
  }
  return (
    shop.stock
      .filter(
        /** 팔리지 않았고 감당할 수 있는 가격에 개선 점수가 양수인 장비만 남긴다. */
        (stock) =>
          !stock.sold &&
          observation.gold >= stock.price &&
          (stock.item.kind === 'weapon' || stock.item.kind === 'armor') &&
          scoreEquipmentUpgrade(stock.item, observation) > 0,
      )
      .sort(
        /** 효과가 큰 장비를 앞에 두고 동점이면 재고 순서를 보존한다. */
        (left, right) =>
          scoreEquipmentUpgrade(right.item, observation) -
          scoreEquipmentUpgrade(left.item, observation),
      )[0] ?? null
  );
}

/** 고유 등급 중 실제로 발동이나 범위·타격 변화가 있는 장비만 계측한다. */
function hasUniqueEquipmentEffect(item: ItemInstance | null): boolean {
  return Boolean(
    item?.rarity === 'unique' &&
      (item.onHitStatusId ||
        (item.onKillHealHp ?? 0) > 0 ||
        (item.onKillGainMana ?? 0) > 0 ||
        (item.extraMeleeHit ?? 0) > 0 ||
        (item.shootPierceCount ?? 0) > 0 ||
        (item.aoeRadiusBonus ?? 0) > 0),
  );
}

/** 보유 성능과 겹치지 않고 무기 역할·수치·사거리·효과 중 한 곳이라도 이점이 있으면 유용한 후보로 본다. */
function majorRewardCandidateHasValue(
  item: ItemInstance,
  observation: PlayerObservation,
  ownedSignatures: ReadonlySet<string>,
): boolean {
  if (ownedSignatures.has(itemPerformanceSignature(item))) return false;
  const preview = observation.equipmentPreviews.find(
    /** 보상 후보의 판정에 필요한 장착 미리보기를 ID로 연결한다. */
    (candidate) => candidate.itemId === item.id,
  );
  if (!preview) return false;
  const { before, after } = preview;
  const mainPowerGain = observation.classId === 'ranger'
    ? after.rangedPower - before.rangedPower
    : observation.classId === 'pyromancer'
      ? after.spellPower - before.spellPower
      : after.meleePower - before.meleePower;
  const weaponRoleChanged = before.weaponType !== after.weaponType;
  if (weaponRoleChanged) return true;
  const numericGains = [
    mainPowerGain,
    after.defense - before.defense,
    after.maxHp - before.maxHp,
    after.maxMana - before.maxMana,
    after.maxStamina - before.maxStamina,
    after.fireResist - before.fireResist,
    after.poisonResist - before.poisonResist,
  ];
  return (
    numericGains.some(/** 모든 수치의 순증을 요구하지 않고 한 지표라도 이득인지 검사한다. */ (gain) => gain > 0) ||
    after.shootRange > before.shootRange ||
    preview.effectChanges.some(/** 기존 효과의 상실만으로는 유용한 보상으로 세지 않는다. */ (effect) => effect.kind !== 'lost')
  );
}

/**
 * Counts experience observations and public GameEvents without reading game state.
 * The recorder is per run so repeated offers and equipment ownership stay scoped to that run.
 */
export class PlaytestExperienceRecorder {
  private readonly metrics = {
    majorRewardOffers: 0,
    majorRewardCandidates: 0,
    worthwhileMajorRewardOffers: 0,
    worthwhileMajorRewardCandidates: 0,
    worthlessMajorRewardOffers: 0,
    longestWorthlessRewardStreak: 0,
    repeatedPerformanceSignatureCandidates: 0,
    ownedPerformanceSignatureCandidates: 0,
    uniqueRewardCandidates: 0,
    repeatedUniqueRewardCandidates: 0,
    ownedUniqueRewardCandidates: 0,
    previouslyAcquiredUniqueRewardCandidates: 0,
    equipmentPickedUp: 0,
    equipmentRewarded: 0,
    rewardItemsEquippedWithin10Turns: 0,
    rewardItemsObservedWithin10Turns: 0,
    rewardItemEquippedTurns: 0,
    equipmentBought: 0,
    equipmentEquipped: 0,
    equippedItemTurns: 0,
    uniqueEffectItemTurns: 0,
    uniqueEffectAttackEvents: 0,
    uniqueEffectTriggers: 0,
    commonEquipmentAcquired: 0,
    magicEquipmentAcquired: 0,
    rareEquipmentAcquired: 0,
    uniqueEquipmentAcquired: 0,
    riskyEncounterOpportunities: 0,
    riskyEncounterAccepted: 0,
    riskyEncountersWithMajorReward: 0,
    shopsVisited: 0,
    shopEquipmentOffers: 0,
    shopPurchases: 0,
    inventoryCleanupActions: 0,
    shardsEarned: 0,
    shardsSpent: 0,
    rewardShardConversions: 0,
    salvagedItems: 0,
    forgeCrafts: 0,
    forgeLocationsSeen: 0,
    forgeLocationsVisited: 0,
    forgeCraftOpportunities: 0,
    goldSpent: 0,
    goldEarned: 0,
  };

  private readonly knownItems = new Map<string, ItemInstance>();
  private readonly acquiredUniqueDefs = new Set<string>();
  private readonly presentedUniqueDefs = new Set<string>();
  private readonly seenRewardOffers = new Set<string>();
  private readonly seenPerformanceSignatures = new Set<string>();
  private readonly seenEncounters = new Set<string>();
  private readonly seenShops = new Set<string>();
  private readonly seenShopEquipment = new Set<string>();
  private readonly seenForgeLocations = new Set<string>();
  private readonly visitedForgeLocations = new Set<string>();
  private readonly seenForgeCraftActions = new Set<string>();
  private readonly riskyChoicesByEncounter = new Map<string, ReadonlySet<string>>();
  private readonly rewardedRiskEncounters = new Set<string>();
  private readonly acceptedRiskEncounters = new Set<string>();
  private readonly rewardEquipDeadlines = new Map<string, number>();
  private readonly rewardItemsEquippedInWindow = new Set<string>();
  private readonly rewardWindowsObserved = new Set<string>();
  private readonly rewardItemIds = new Set<string>();
  private previousTurn: number | null = null;
  private previousEquippedIds: readonly string[] = [];
  private previousRewardEquippedCount = 0;
  private previousUniqueEffectItemCount = 0;
  private worthlessRewardStreak = 0;
  private previousObservation: PlayerObservation | null = null;

  /** 한 관찰과 그 사이 발생한 사건을 차례로 누적하고 다음 비교를 위해 이번 관찰을 보관한다. */
  public record(
    observation: PlayerObservation,
    events: readonly GameEvent[] = [],
  ): void {
    this.rememberObservedItems(observation);
    this.recordEquippedTurns(observation);
    this.recordRewardOffer(observation);
    this.recordEncounterOpportunity(observation);
    this.recordShopObservation(observation);
    this.recordForgeObservation(observation);
    this.recordEvents(observation, events, this.previousObservation);
    this.previousObservation = observation;
  }

  /** 수락한 위험 조우와 보상 발생의 교집합을 포함한 계측 사본을 반환한다. */
  public result(): PlaytestExperienceMetric {
    return {
      ...this.metrics,
      riskyEncountersWithMajorReward: [...this.rewardedRiskEncounters].filter(
        /** 실제로 선택했던 위험 조우의 보상만 집계에 남긴다. */
        (id) =>
          this.acceptedRiskEncounters.has(id),
      ).length,
    };
  }

  /** 종료 시점까지 관찰을 끝낸 보상만 반영한 뒤 최종 수치를 읽는다. */
  public finish(observation: PlayerObservation): PlaytestExperienceMetric {
    this.observeRewardWindows(observation);
    return this.result();
  }

  /** 이미 본 물품을 사건 ID로 해석할 수 있게 저장하고 보유한 고유 장비 정의를 누적한다. */
  private rememberObservedItems(observation: PlayerObservation): void {
    const ownedItems = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
      ...observation.player.inventory,
    ].filter(/** 비어 있는 장착 부위는 보유 물품에서 제외한다. */ (item): item is ItemInstance => item !== null);
    const visibleItems = [
      ...observation.itemsHere,
      ...observation.visibleGroundItems.map(/** 알려진 바닥 물품의 개체 정보를 기억한다. */ (ground) => ground.item),
      ...(observation.pendingBossReward?.choices ?? []),
      ...(observation.shopHere?.stock.map(/** 발밑 상점에서 본 상품을 가격 정보와 분리한다. */ (stock) => stock.item) ?? []),
      ...(observation.visibleShop?.stock.map(
        /** 관찰에 드러난 다른 상점의 재고에서도 개체를 읽는다. */
        (stock) => stock.item) ?? []),
    ];
    for (const item of [...ownedItems, ...visibleItems]) {
      this.knownItems.set(item.id, item);
    }
    for (const item of ownedItems) {
      if (item.rarity === 'unique') this.acquiredUniqueDefs.add(item.defId);
    }
  }

  /** 직전 장비 수에 경과 턴을 곱해 누적하고 보상의 10턴 이내 최초 착용을 개체당 한 번 기록한다. */
  private recordEquippedTurns(observation: PlayerObservation): void {
    const previousTurn = this.previousTurn;
    const elapsedTurns =
      previousTurn === null ? 0 : Math.max(0, observation.turn - previousTurn);
    if (previousTurn !== null) {
      this.metrics.equippedItemTurns += elapsedTurns * this.previousEquippedIds.length;
      this.metrics.uniqueEffectItemTurns +=
        elapsedTurns * this.previousUniqueEffectItemCount;
    }
    this.previousTurn = observation.turn;
    this.previousEquippedIds = [
      observation.player.equippedWeapon?.id,
      observation.player.equippedArmor?.id,
    ].filter(/** 실제 장착된 무기와 방어구의 ID만 유지한다. */ (id): id is string => id !== undefined);
    const equippedIds = new Set(this.previousEquippedIds);
    this.metrics.rewardItemEquippedTurns += elapsedTurns * this.previousRewardEquippedCount;
    for (const [itemId, deadline] of this.rewardEquipDeadlines) {
      if (
        equippedIds.has(itemId) &&
        observation.turn <= deadline &&
        !this.rewardItemsEquippedInWindow.has(itemId)
      ) {
        this.rewardItemsEquippedInWindow.add(itemId);
        this.metrics.rewardItemsEquippedWithin10Turns += 1;
      }
    }
    this.observeRewardWindows(observation);
    this.previousRewardEquippedCount = this.previousEquippedIds.filter(/** 다음 경과 턴에 반영할 장착 보상 수를 구한다. */ (id) =>
      this.rewardItemIds.has(id),
    ).length;
    this.previousUniqueEffectItemCount = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
    ].filter(hasUniqueEquipmentEffect).length;
  }

  /** 같은 제안은 한 번만 계측하며 성능·고유 정의의 재등장과 무가치한 제안의 연속 길이를 구분한다. */
  private recordRewardOffer(observation: PlayerObservation): void {
    const reward = observation.pendingBossReward;
    if (!reward) return;
    const offerKey = `${reward.bossId}:${reward.choices.map(
      /** 같은 보상창 재관찰을 구별할 후보 ID 목록을 만든다. */
      (item) => item.id).sort().join('|')}`;
    if (this.seenRewardOffers.has(offerKey)) return;
    this.seenRewardOffers.add(offerKey);
    this.metrics.majorRewardOffers += 1;

    const ownedDefs = new Set(
      [
        observation.player.equippedWeapon,
        observation.player.equippedArmor,
        ...observation.player.inventory,
      ]
        .filter(/** 보유 정의를 모으기 전에 빈 장착 자리를 거른다. */ (item): item is ItemInstance => item !== null)
        .map(/** 같은 고유 장비의 보유 여부를 대조할 정의 ID를 뽑는다. */ (item) => item.defId),
    );
    const ownedItems = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
      ...observation.player.inventory,
    ].filter(/** 실제로 소유한 개체만 성능 서명 비교에 포함한다. */ (item): item is ItemInstance => item !== null);
    const ownedSignatures = new Set(ownedItems.map(itemPerformanceSignature));
    const worthwhile = reward.choices.filter(/** 직업과 현재 보유 성능에 비춰 쓸모가 있는 후보를 남긴다. */ (item) =>
      majorRewardCandidateHasValue(item, observation, ownedSignatures),
    ).length;
    this.metrics.majorRewardCandidates += reward.choices.length;
    this.metrics.worthwhileMajorRewardCandidates += worthwhile;
    if (worthwhile > 0) {
      this.metrics.worthwhileMajorRewardOffers += 1;
      this.worthlessRewardStreak = 0;
    } else {
      this.metrics.worthlessMajorRewardOffers += 1;
      this.worthlessRewardStreak += 1;
      this.metrics.longestWorthlessRewardStreak = Math.max(
        this.metrics.longestWorthlessRewardStreak,
        this.worthlessRewardStreak,
      );
    }
    for (const item of reward.choices) {
      const signature = itemPerformanceSignature(item);
      if (this.seenPerformanceSignatures.has(signature)) {
        this.metrics.repeatedPerformanceSignatureCandidates += 1;
      }
      if (ownedSignatures.has(signature)) {
        this.metrics.ownedPerformanceSignatureCandidates += 1;
      }
      this.seenPerformanceSignatures.add(signature);
    }
    if (this.riskyChoicesByEncounter.has(reward.bossId)) {
      this.rewardedRiskEncounters.add(reward.bossId);
    }
    for (const item of reward.choices) {
      if (item.rarity !== 'unique') continue;
      this.metrics.uniqueRewardCandidates += 1;
      if (this.presentedUniqueDefs.has(item.defId)) {
        this.metrics.repeatedUniqueRewardCandidates += 1;
      }
      if (ownedDefs.has(item.defId)) {
        this.metrics.ownedUniqueRewardCandidates += 1;
      }
      if (this.acquiredUniqueDefs.has(item.defId)) {
        this.metrics.previouslyAcquiredUniqueRewardCandidates += 1;
      }
      this.presentedUniqueDefs.add(item.defId);
    }
  }

  /** 조우를 처음 만난 시점에 위험을 감수할 기회와 해당 선택지 ID를 저장한다. */
  private recordEncounterOpportunity(observation: PlayerObservation): void {
    const encounter = observation.encounterHere;
    if (!encounter || this.seenEncounters.has(encounter.id)) return;
    this.seenEncounters.add(encounter.id);
    const riskyChoiceIds = new Set(
      observation.encounterChoicesHere
        .filter(
          /** 무시를 제외하고 체력 대가·상태 이상·적 등장이 있는 선택을 위험으로 본다. */
          (choice) =>
            choice.id !== 'ignore' &&
            ((choice.hpCost ?? 0) > 0 ||
              Boolean(choice.inflictStatusId) ||
              Boolean(choice.spawnEnemyIds?.length)),
        )
        .map(/** 실제 선택 사건과 대조할 위험 선택지 키를 추린다. */ (choice) => choice.id),
    );
    if (riskyChoiceIds.size > 0) {
      this.metrics.riskyEncounterOpportunities += 1;
      this.riskyChoicesByEncounter.set(encounter.id, riskyChoiceIds);
    }
  }

  /** 실제 상점 방문과 화면에 드러난 미판매 장비 제시를 각각 한 번씩 센다. */
  private recordShopObservation(observation: PlayerObservation): void {
    const shop = observation.shopHere ?? observation.visibleShop;
    if (!shop) return;
    const shopKey = `${observation.currentNodeId ?? 'linear'}:${observation.currentFloor}:${shop.id}`;
    if (observation.shopHere && !this.seenShops.has(shopKey)) {
      this.seenShops.add(shopKey);
      this.metrics.shopsVisited += 1;
    }
    for (const stock of shop.stock) {
      if (
        stock.sold ||
        (stock.item.kind !== 'weapon' && stock.item.kind !== 'armor')
      ) {
        continue;
      }
      const offerKey = `${shopKey}:${stock.item.id}`;
      if (this.seenShopEquipment.has(offerKey)) continue;
      this.seenShopEquipment.add(offerKey);
      this.metrics.shopEquipmentOffers += 1;
    }
  }

  /** 대장간 발견·방문과 실제 허용된 등급별 제작 기회를 독립적으로 중복 제거한다. */
  private recordForgeObservation(observation: PlayerObservation): void {
    const forge = observation.visibleForge;
    const forgeKey = forge && forgeLocation(observation, forge.id);
    if (forgeKey && !this.seenForgeLocations.has(forgeKey)) {
      this.seenForgeLocations.add(forgeKey);
      this.metrics.forgeLocationsSeen += 1;
    }
    if (forgeKey && observation.forgeHere && !this.visitedForgeLocations.has(forgeKey)) {
      this.visitedForgeLocations.add(forgeKey);
      this.metrics.forgeLocationsVisited += 1;
    }
    for (const entry of observation.legalActions) {
      if (entry.action.type !== 'craft_forge_item') continue;
      const opportunityKey = `${forgeKey ?? 'unknown'}:${entry.action.tier}:${entry.action.itemId}`;
      if (this.seenForgeCraftActions.has(opportunityKey)) continue;
      this.seenForgeCraftActions.add(opportunityKey);
      this.metrics.forgeCraftOpportunities += 1;
    }
  }

  /** 행동 전후 관찰과 사건을 대조해 물품·재화 거래와 위험 선택, 고유 효과의 발동 근거를 누적한다. */
  private recordEvents(
    observation: PlayerObservation,
    events: readonly GameEvent[],
    previousObservation: PlayerObservation | null,
  ): void {
    const uniqueItems = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
    ].filter(
      /** 현재 착용 중인 장비에서 계측 대상 고유 효과를 추린다. */
      (item): item is ItemInstance => hasUniqueEquipmentEffect(item));
    const uniqueHitStatuses = new Set(
      uniqueItems
        .map(/** 명중 시 부여할 수 있는 상태 ID를 읽는다. */ (item) => item.onHitStatusId)
        .filter(/** 상태 부여 효과가 없는 장비의 빈 값을 제거한다. */ (id): id is string => id !== undefined),
    );
    const attackedTargetIds = new Set(
      events.flatMap(/** 플레이어가 실제로 공격한 대상 ID만 모아 상태 적용과 연결한다. */ (event) =>
        event.type === 'attacked' && event.attackerId === observation.player.id
          ? [event.targetId]
          : [],
      ),
    );
    for (const event of events) {
      switch (event.type) {
        case 'item_picked_up':
          if (this.isEquipment(event.itemId)) {
            this.metrics.equipmentPickedUp += 1;
            this.recordEquipmentAcquisition(event.itemId);
          }
          break;
        case 'boss_reward_claimed':
          if (this.isEquipment(event.itemId)) {
            this.metrics.equipmentRewarded += 1;
            this.recordEquipmentAcquisition(event.itemId);
            this.rewardItemIds.add(event.itemId);
            this.rewardEquipDeadlines.set(event.itemId, observation.turn + 10);
          }
          break;
        case 'item_bought':
          this.metrics.shopPurchases += 1;
          this.metrics.goldSpent += event.price;
          if (this.isEquipment(event.itemId)) {
            this.metrics.equipmentBought += 1;
            this.recordEquipmentAcquisition(event.itemId);
          }
          break;
        case 'item_equipped':
          this.metrics.equipmentEquipped += 1;
          break;
        case 'attacked':
          if (
            event.attackerId === observation.player.id &&
            (hasUniqueEquipmentEffect(observation.player.equippedWeapon) ||
              hasUniqueEquipmentEffect(observation.player.equippedArmor))
          ) {
            this.metrics.uniqueEffectAttackEvents += 1;
          }
          break;
        case 'status_applied':
          if (
            attackedTargetIds.has(event.targetId) &&
            uniqueHitStatuses.has(event.statusId)
          ) {
            this.metrics.uniqueEffectTriggers += 1;
          }
          break;
        case 'item_dropped':
          this.metrics.inventoryCleanupActions += 1;
          break;
        case 'item_sold':
          this.metrics.inventoryCleanupActions += 1;
          this.metrics.goldEarned += event.price;
          break;
        case 'item_salvaged':
          this.metrics.salvagedItems += 1;
          this.metrics.shardsEarned += event.amount;
          this.metrics.inventoryCleanupActions += 1;
          break;
        case 'boss_reward_converted':
          this.metrics.rewardShardConversions += 1;
          this.metrics.shardsEarned += event.amount;
          break;
        case 'forge_item_crafted':
          this.metrics.forgeCrafts += 1;
          this.metrics.shardsSpent += event.cost;
          break;
        case 'actor_died':
          if (
            event.byActorId === observation.player.id &&
            previousObservation &&
            uniqueItems.some(
              /** 처치 회복 효과와 해당 자원의 실제 증가가 함께 확인되는지 검사한다. */
              (item) =>
                ((item.onKillHealHp ?? 0) > 0 &&
                  previousObservation.player.hp < previousObservation.player.maxHp &&
                  observation.player.hp > previousObservation.player.hp) ||
                ((item.onKillGainMana ?? 0) > 0 &&
                  previousObservation.player.mana < previousObservation.player.maxMana &&
                  observation.player.mana > previousObservation.player.mana),
            )
          ) {
            this.metrics.uniqueEffectTriggers += 1;
          }
          break;
        case 'gold_gained':
          this.metrics.goldEarned += event.amount;
          break;
        case 'encounter_resolved':
          if (this.riskyChoicesByEncounter.get(event.encounterId)?.has(event.choiceId)) {
            this.metrics.riskyEncounterAccepted += 1;
            this.acceptedRiskEncounters.add(event.encounterId);
          }
          break;
        default:
          break;
      }
    }
  }

  /** 기억한 물품 중 무기와 방어구를 장비로 분류한다. */
  private isEquipment(itemId: string): boolean {
    const item = this.knownItems.get(itemId);
    return item?.kind === 'weapon' || item?.kind === 'armor';
  }

  /** 이미 관찰한 장비를 희귀도별 획득 수에 더하고 고유 정의는 보유 이력에 남긴다. */
  private recordEquipmentAcquisition(itemId: string): void {
    const item = this.knownItems.get(itemId);
    if (!item || (item.kind !== 'weapon' && item.kind !== 'armor')) return;
    switch (item.rarity) {
      case 'common':
        this.metrics.commonEquipmentAcquired += 1;
        break;
      case 'magic':
        this.metrics.magicEquipmentAcquired += 1;
        break;
      case 'rare':
        this.metrics.rareEquipmentAcquired += 1;
        break;
      case 'unique':
        this.metrics.uniqueEquipmentAcquired += 1;
        this.acquiredUniqueDefs.add(item.defId);
        break;
    }
  }

  /** 장착이 확인되거나 10턴 기한이 지난 보상만 한 번씩 장착률 분모에 추가한다. */
  private observeRewardWindows(observation: PlayerObservation): void {
    for (const [itemId, deadline] of this.rewardEquipDeadlines) {
      const windowEnded =
        this.rewardItemsEquippedInWindow.has(itemId) || observation.turn >= deadline;
      if (windowEnded && !this.rewardWindowsObserved.has(itemId)) {
        this.rewardWindowsObserved.add(itemId);
        this.metrics.rewardItemsObservedWithin10Turns += 1;
      }
    }
  }
}

const SEVEN_CITADELS_LORDS_BY_NODE: Readonly<Record<string, string>> = {
  sc_bone_2: 'sc_lord_bone',
  sc_steel_2: 'sc_lord_steel',
  sc_storm_2: 'sc_lord_storm',
  sc_viper_2: 'sc_lord_viper',
  sc_flame_2: 'sc_lord_flame',
  sc_wraith_2: 'sc_lord_wraith',
  sc_gold_2: 'sc_lord_gold',
};

/** 일곱 성채의 현재 군주 구역에서 대응하는 군주의 처치 기록이 없는지 확인한다. */
export function hasUndefeatedCitadelLord(observation: PlayerObservation): boolean {
  if (observation.scenarioId !== 'seven_citadels') return false;
  const lordId = observation.currentNodeId
    ? SEVEN_CITADELS_LORDS_BY_NODE[observation.currentNodeId]
    : undefined;
  return Boolean(
    lordId &&
      !observation.defeatedBossIds.some(
        /** 군주의 정의 ID와 접두어가 붙은 개체 ID를 모두 처치로 인정한다. */
        (id) => id === lordId || id.endsWith(`-${lordId}`),
      ),
  );
}

/** 성채 첫 구역에서 대응하는 군주 구역을 아직 방문하지 않았는지 확인한다. */
function hasUnvisitedCitadelLordStage(observation: PlayerObservation): boolean {
  const currentNodeId = observation.currentNodeId;
  if (
    observation.scenarioId !== 'seven_citadels' ||
    !currentNodeId?.endsWith('_1')
  ) {
    return false;
  }
  const lordNodeId = `${currentNodeId.slice(0, -2)}_2`;
  return !observation.visitedNodeIds.includes(lordNodeId);
}

/** 허브 밖에서 처음 가는 군주 구역이나 마왕의 옥좌로 향하는 공개 관문을 찾는다. */
function findUnvisitedCitadelForwardPortal(
  observation: PlayerObservation,
): PlayerObservation['visiblePortals'][number] | null {
  if (observation.scenarioId !== 'seven_citadels' || observation.isHub) {
    return null;
  }
  return (
    observation.visiblePortals.find(
      /** 이미 방문한 목적지와 허브 귀환로를 전진 후보에서 뺀다. */
      (portal) =>
        (portal.targetNodeId.endsWith('_2') || portal.targetNodeId === 'sc_demon_throne') &&
        !observation.visitedNodeIds.includes(portal.targetNodeId),
    ) ?? null
  );
}

/** 현재 칸을 제외한 탐색 경계까지 알려진 안전 칸으로 너비 우선 탐색한다. 갈 곳이 없으면 null이다. */
function findKnownExplorationPath(
  observation: PlayerObservation,
  movement: Movement = 'grid',
): PlayerObservation['player']['pos'][] | null {
  const start = observation.player.pos;
  const queue: Array<{
    readonly position: PlayerObservation['player']['pos'];
    readonly path: PlayerObservation['player']['pos'][];
  }> = [{ position: start, path: [] }];
  const visited = new Set([`${start.x},${start.y}`]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const touchesUnknown = DIRECTIONS.some(/** 인접 칸에 미탐색 영역이 있는지 공개 타일로만 판단한다. */ (direction) => {
      const next = offsetCoord(current.position, direction);
      return observation.tiles[next.y]?.[next.x] === 'unknown';
    });
    if (
      touchesUnknown &&
      (current.position.x !== start.x || current.position.y !== start.y)
    ) {
      return current.path;
    }

    for (const direction of DIRECTIONS) {
      const next = offsetCoord(current.position, direction);
      if (
        next.x < 0 ||
        next.x >= observation.mapWidth ||
        next.y < 0 ||
        next.y >= observation.mapHeight
      ) {
        continue;
      }
      const key = `${next.x},${next.y}`;
      if (visited.has(key)) continue;
      const tile = observation.tiles[next.y]?.[next.x];
      if (!tile || tile === 'unknown' || tile === 'wall' || isKnownHazardTile(tile)) {
        continue;
      }
      if (movement === 'body' && !groundWaypoint(observation.tiles, observation.ground, current.position, next, 0,
        observation.player.equippedArmor?.buoyant)) continue;
      if (observation.visibleEnemies.some(
        /** 경로가 현재 보이는 적의 칸을 통과하지 않게 한다. */
        (enemy) => enemy.pos.x === next.x && enemy.pos.y === next.y)) {
        continue;
      }
      visited.add(key);
      queue.push({ position: next, path: [...current.path, next] });
    }
  }

  return null;
}

/**
 * 공개 관찰로 행동·휴식·자동 탐색을 요청한다. 반환값은 선택한 경로이고 성공 여부는 세션이 결정한다.
 * 추격 기록을 제공하면 다음 결정에 쓸 접근 위치와 짧은 왕복 횟수를 갱신한다. 원정마다 새 기록을 쓴다.
 */
export function chooseActionForPolicy(
  obs: PlayerObservation,
  policy: PolicyName,
  session: {
    act(action: GameAction): { readonly ok: boolean };
    autoExplore(limit: number): { readonly stepsTaken: number };
    rest(limit: number): void;
  },
  options: PolicyOptions = {},
): 'done' | 'auto_explore' | 'rest' | 'acted' {
  if (obs.status !== 'playing') return 'done';
  /** 선택한 모드에서 실제로 이동할 수 있는 공개 경로만 요청한다. */
  const route = (goal: PlayerObservation['player']['pos']) => findKnownPath(obs, goal, options.movement);

  // 공통: 주요 보상(보스/보물함) 후보가 있으면 직업 적합도 기준으로 선택 (가방 만석 시 가방의 첫 장비를 우선 버리기)
  if (obs.pendingBossReward) {
    if (options.skipOptionalGear && obs.pendingBossReward.shardAlternative) {
      session.act({ type: 'claim_boss_reward_shards' });
      return 'acted';
    }
    if (
      options.forgePolicy === 'opportunistic' &&
      obs.reforgeEnabled &&
      obs.pendingBossReward.shardAlternative &&
      obs.player.inventory.length < 12
    ) {
      const ownedSignatures = new Set(
        [
          obs.player.equippedWeapon,
          obs.player.equippedArmor,
          ...obs.player.inventory,
        ]
          .filter(/** 이미 가진 장비의 성능과 비교할 때 비어 있는 부위를 뺀다. */ (item): item is ItemInstance => item !== null)
          .map(itemPerformanceSignature),
      );
      const hasUsefulChoice = obs.pendingBossReward.choices.some(
        /** 조각 대안을 고르기 전에 유용한 보상 선택지가 하나라도 있는지 확인한다. */
        (item) =>
          majorRewardCandidateHasValue(item, obs, ownedSignatures),
      );
      if (!hasUsefulChoice) {
        session.act({ type: 'claim_boss_reward_shards' });
        return 'acted';
      }
    }
    if (!obs.unlimitedInventory && obs.player.inventory.length >= 12) {
      const dropCandidate = obs.player.inventory.find(
        /** 가방이 찼을 때 공간 확보를 위해 첫 장비를 먼저 고른다. */
        (i) => i.kind !== 'consumable') ?? obs.player.inventory[0];
      if (dropCandidate) {
        session.act({ type: 'drop_item', itemId: dropCandidate.id });
        return 'acted';
      }
    }
    const scored = [...obs.pendingBossReward.choices].sort(
      /** 직업별 개선 점수가 가장 높은 보상을 우선한다. */
      (a, b) => scoreEquipmentUpgrade(b, obs) - scoreEquipmentUpgrade(a, obs),
    );
    const pickReward = scored[0];
    if (pickReward) {
      session.act({ type: 'claim_boss_reward', itemId: pickReward.id });
      return 'acted';
    }
  }

  const hasHealingItem = obs.player.inventory.some(
    /** 허브에서 추가 구매할 필요가 없도록 HP 회복 소모품 소지 여부를 확인한다. */
    (item) => item.kind === 'consumable' && (item.healAmount ?? 0) > 0,
  );
  const shopUpgrade = options.skipOptionalGear ? undefined : bestAffordableShopUpgrade(obs);
  const healStock = obs.visibleShop?.stock.find(
    /** 살 수 있는 미판매 회복 물품 중 첫 재고를 고른다. */
    (stock) =>
      !stock.sold &&
      stock.item.kind === 'consumable' &&
      (stock.item.healAmount ?? 0) > 0 &&
      obs.gold >= stock.price,
  );
  if (obs.isHub && !obs.visibleShop && !hasHealingItem) {
    const exploration = session.autoExplore(15);
    if (exploration.stepsTaken > 0) return 'auto_explore';
  }
  const shopPurchase = (!hasHealingItem ? healStock : undefined) ?? shopUpgrade;
  if (
    obs.shopHere &&
    shopPurchase &&
    obs.visibleEnemies.length === 0 &&
    obs.legalActions.some(
      /** 가격 조건 외에 실제 허용 목록에도 같은 구매 명령이 있는지 확인한다. */
      ({ action }) =>
        action.type === 'buy_item' && action.itemId === shopPurchase.item.id,
    )
  ) {
    session.act({ type: 'buy_item', itemId: shopPurchase.item.id });
    return 'acted';
  }

  if (!options.skipOptionalGear && options.forgePolicy === 'opportunistic' && obs.reforgeEnabled) {
    const craftActions = obs.legalActions.flatMap(/** 세션이 허용한 제작 명령만 후보로 모은다. */ (entry) =>
      entry.action.type === 'craft_forge_item' ? [entry.action] : [],
    );
    const ownedIds = new Set(
      [
        obs.player.equippedWeapon,
        obs.player.equippedArmor,
        ...obs.player.inventory,
      ]
        .filter(/** 장착과 가방 목록에서 비어 있는 부위를 제외한다. */ (item): item is ItemInstance => item !== null)
        .map(/** 기존 소유품과 제작 후보를 대조할 개체 ID를 모은다. */ (item) => item.id),
    );
    const worthwhileCraft = craftActions
      .map(/** 현재 제안에 남아 있고 아직 보유하지 않은 제작 후보에 개선 점수를 매긴다. */ (action) => {
        const item = obs.forgeHere?.offers
          .find(/** 요청한 제작 등급과 같은 제안 묶음을 찾는다. */ (offer) => offer.tier === action.tier)
          ?.choices.find(/** 해당 제안에서 명령의 물품 ID에 맞는 장비를 찾는다. */ (choice) => choice.id === action.itemId);
        if (!item || ownedIds.has(item.id)) return null;
        return { action, score: scoreEquipmentUpgrade(item, obs) };
      })
      .filter(
        /** 실제 후보 중 개선 점수가 양수인 제작만 허용한다. */
        (entry): entry is NonNullable<typeof entry> => entry !== null && entry.score > 0)
      .sort(/** 가장 큰 향상을 주는 제작을 먼저 시도한다. */ (left, right) => right.score - left.score)[0];
    if (worthwhileCraft) {
      session.act(worthwhileCraft.action);
      return 'acted';
    }

    if (obs.player.inventory.length >= 10 && (obs.reforgeShards ?? 0) < 5) {
      const salvage = obs.player.inventory.find(
        /** 고유 장비와 소모품을 보존하며 현재보다 낫지 않은 장비만 분해 후보로 삼는다. */
        (item) =>
          item.kind !== 'consumable' &&
          item.rarity !== 'unique' &&
          scoreEquipmentUpgrade(item, obs) <= 0,
      );
      if (salvage) {
        session.act({ type: 'salvage_item', itemId: salvage.id });
        return 'acted';
      }
    }
  }
  // 같은 접근을 되풀이하고 새 위협이 없을 때만 상점·계단·자동 탐색보다 먼저 마지막으로 본 적에게 한 칸 다가간다.
  const last = options.pursuit?.last;
  if (last && last.attempts >= 3 && options.pursuit && obs.turn === last.turn + 1 &&
    !obs.visibleEnemies.length && !obs.visibleTelegraphs.length &&
    last.floor === obs.currentFloor && sameCoord(last.via, obs.player.pos)) {
    const next = route(last.goal)?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir && next && session.act({ type: 'move', dir }).ok) {
      options.pursuit.last = { ...last, from: obs.player.pos, via: next, turn: obs.turn };
      return 'acted';
    }
    delete options.pursuit.last;
  }
  if (
    obs.visibleShop &&
    !obs.shopHere &&
    !hasHealingItem &&
    healStock &&
    obs.visibleEnemies.length === 0 &&
    (obs.unlimitedInventory ||
      obs.player.inventory.length < MAX_INVENTORY_SIZE)
  ) {
    const path = route(obs.visibleShop.pos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }
  }
  if (
    !options.skipOptionalGear && options.forgePolicy === 'opportunistic' &&
    obs.visibleForge &&
    !obs.forgeHere &&
    obs.visibleEnemies.length === 0 &&
    (obs.reforgeShards ?? 0) >= 5
  ) {
    const forgeKey = forgeLocation(obs, obs.visibleForge.id);
    if (!options.visitedForges?.has(forgeKey)) {
      const next = route(obs.visibleForge.pos)?.[0];
      const dir = next && directionBetween(obs.player.pos, next);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
  }

  // 공통: 조우 타일 위면 정책에 따라 선택 (aggressive는 위험 감수, 그 외는 안전 선택 우선)
  const available = obs.encounterChoicesHere.filter(/** 비용을 낼 수 없으면 같은 명령을 반복하지 않는다. */
    choice => obs.legalActions.some(/** 허용된 조우 명령과 선택지 ID를 대조한다. */
      ({ action }) => action.type === 'interact' && action.choiceId === choice.id));
  const firstEncounter = available[0];
  if (obs.encounterHere && firstEncounter) {
    const safeChoice = available.find(
      /** 체력 대가나 상태 이상·추가 적이 없는 적극적 선택을 찾는다. */
      (c) => c.id !== 'ignore' && c.hpCost === 0 && !c.inflictStatusId && !c.spawnEnemyIds?.length,
    );
    const riskyChoice = available.find(
      /** 공격적 정책에서는 무시를 제외한 첫 선택지를 우선한다. */
      (c) => c.id !== 'ignore');
    const ignoreChoice = available.find(
      /** 다른 정책에 안전한 선택이 없을 때 조우를 넘기는 대안을 찾는다. */
      (c) => c.id === 'ignore');
    const preferred = policy === 'aggressive' ? riskyChoice : safeChoice ?? ignoreChoice;
    const chosen = options.skipSideRewards && ignoreChoice ? ignoreChoice : preferred ?? firstEncounter;
    session.act({ type: 'interact', choiceId: chosen.id });
    return 'acted';
  }

  // 공통: 유물 위면 즉시 회수, 가방 여유가 있을 때만 아이템 줍기
  if (
    obs.relicHere ||
    (obs.itemsHere.length > 0 &&
      (obs.unlimitedInventory || obs.player.inventory.length < 12))
  ) {
    session.act({ type: 'pickup' });
    return 'acted';
  }

  // 공통: 목표 달성 후 탈출 계단이면 탈출 (관문 봉인 시 제외)
  if (
    obs.onStairs === 'exit' &&
    !obs.gateSealed &&
    (!obs.relicRequired || obs.relicCollected)
  ) {
    session.act({ type: 'descend' });
    return 'acted';
  }

  // 예고 공격 범위 내에 서 있으면 안전 타일로 회피 (aggressive 제외 시 우선 회피)
  if (policy !== 'aggressive' && obs.visibleTelegraphs.length > 0) {
    const inDanger = obs.visibleTelegraphs.some(
      /** 현재 칸이 공개된 공격 예고 반경에 들었는지 확인한다. */
      (t) => chebyshevDistance(obs.player.pos, t.targetPos) <= t.radius,
    );
    if (inDanger) {
      for (const dir of DIRECTIONS) {
        const dest = offsetCoord(obs.player.pos, dir);
        const tile = obs.tiles[dest.y]?.[dest.x];
        if (!tile || tile === 'unknown' || tile === 'wall') continue;
        if (obs.visibleEnemies.some(/** 적이 차지한 칸을 회피 목적지에서 뺀다. */ (e) => e.pos.x === dest.x && e.pos.y === dest.y)) {
          continue;
        }
        const safe = !obs.visibleTelegraphs.some(
          /** 다른 예고의 범위 안으로 이동하는 것을 피한다. */
          (t) => chebyshevDistance(dest, t.targetPos) <= t.radius,
        );
        if (safe) {
          const res = session.act({ type: 'move', dir });
          if (res.ok) return 'acted';
        }
      }
    }
  }

  // 방어적 정책: 적 없을 때 체력이 70% 미만이면 휴식
  if (
    policy === 'defensive' &&
    obs.visibleEnemies.length === 0 &&
    obs.player.hp < obs.player.maxHp * 0.7
  ) {
    session.rest(10);
    return 'rest';
  }

  // 체력 40% 이하이고 소모품이 있으면 사용 (resource_conserving은 25% 이하일 때만)
  const hpThreshold = policy === 'resource_conserving' ? 0.25 : 0.4;
  if (obs.player.hp <= obs.player.maxHp * hpThreshold) {
    const potion = obs.player.inventory.find(
      /** 체력이 정책 임계값 이하이면 가방의 첫 소모품을 찾는다. */
      (i) => i.kind === 'consumable');
    if (potion) {
      session.act({ type: 'use_item', itemId: potion.id });
      return 'acted';
    }
  }

  // 대기 중인 레벨업 스킬 학습 선택 (0턴)
  if (obs.pendingSkillChoices.length > 0) {
    const firstChoice = obs.pendingSkillChoices[0]?.choices[0];
    if (firstChoice) {
      session.act({ type: 'learn_skill', skillId: firstChoice.id });
    }
  }

  // 대기 중인 보스 고유 보상 수령 (0턴)
  if (obs.pendingBossReward && obs.pendingBossReward.choices.length > 0) {
    const bestReward = [...obs.pendingBossReward.choices].sort(
      /** 보류된 보상 중 현재 직업에 이득이 큰 후보부터 나열한다. */
      (a, b) => scoreEquipmentUpgrade(b, obs) - scoreEquipmentUpgrade(a, obs),
    )[0]!;
    session.act({
      type: 'claim_boss_reward',
      itemId: bestReward.id,
    });
  }

  // 가방에 현재 장착 장비보다 더 좋은 장비가 있으면 장착
  const gear = obs.player.inventory.find(
    /** 가방 순서대로 보아 처음 개선되는 장비를 고른다. */
    (i) =>
      (i.kind === 'weapon' || i.kind === 'armor') &&
      scoreEquipmentUpgrade(i, obs) > 0,
  );
  if (!options.skipOptionalGear && gear) {
    session.act({ type: 'equip_item', itemId: gear.id });
    return 'acted';
  }

  // 시야 내 적 처리
  if (obs.visibleEnemies.length > 0) {
    const nearest = [...obs.visibleEnemies].sort(
      /** 공개 적 중 체비쇼프 거리가 가장 짧은 적을 우선한다. */
      (a, b) =>
        chebyshevDistance(obs.player.pos, a.pos) -
        chebyshevDistance(obs.player.pos, b.pos),
    )[0]!;
    const dist = chebyshevDistance(obs.player.pos, nearest.pos);

    // 공격/방어 정책별 스킬 사용 (광역기 다중 적중 우선)
    if (policy !== 'resource_conserving') {
      const mapStub = {
        width: obs.mapWidth,
        height: obs.mapHeight,
        tiles: obs.tiles.map(
          /** 범위 기술 판정에 쓸 지형을 플레이어 관찰에서 복사한다. */
          (row) => row.map(
            /** 보이지 않는 타일은 벽으로 처리해 숨은 공간을 추정하지 않는다. */
            (t) => (t === 'unknown' ? 'wall' : t))),
        startPos: obs.player.pos,
      };
      const usableSkills = obs.skills.filter(/** 현재 발동할 수 있는 기술로 공격 후보를 제한한다. */ (s) => s.usableNow);
      let bestSkill: { skill: (typeof obs.skills)[number]; hits: number } | null = null;
      for (const sk of usableSkills) {
        if (sk.target === 'self' && !sk.aoe) {
          if (policy === 'defensive') {
            bestSkill = { skill: sk, hits: 1 };
            break;
          }
          continue;
        }
        const area = resolveSkillAreaAndTargets({
          map: mapStub,
          playerPos: obs.player.pos,
          skill: { target: sk.target, range: sk.range, requiresLos: true, aoe: sk.aoe },
          targetPos: sk.target === 'self' ? undefined : nearest.pos,
          enemies: obs.visibleEnemies,
        });
        const hits = area.targetEnemies.length;
        if (hits > 0 && (sk.target === 'self' || dist <= sk.range)) {
          if (!bestSkill || hits > bestSkill.hits) {
            bestSkill = { skill: sk, hits };
          }
        }
      }
      if (bestSkill) {
        const res = session.act(
          bestSkill.skill.target === 'self'
            ? { type: 'use_skill', skillId: bestSkill.skill.id }
            : {
                type: 'use_skill',
                skillId: bestSkill.skill.id,
                target: nearest.pos,
              },
        );
        if (res.ok) return 'acted';
      }
    }

    // 원거리 활 장착 시 유효한 사격 대상이 있으면 0 STA 사격 우선
    if (obs.canShoot) {
      const shootAction = obs.legalActions.find(/** 허용 행동 목록에 있는 첫 사격을 고른다. */ (a) => a.action.type === 'shoot');
      if (shootAction) {
        const res = session.act(shootAction.action);
        if (res.ok) return 'acted';
      }
    }

    if (dist === 1) {
      const dir = directionBetween(obs.player.pos, nearest.pos);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }

    if (policy === 'exploration_focused' && obs.onStairs === 'down' && !obs.portalHere && !obs.gateSealed) {
      session.act({ type: 'descend' });
      return 'acted';
    }

    const path = route(nearest.pos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        const { pursuit } = options;
        if (pursuit) {
          const last = pursuit.last;
          // 한 칸 전진·복귀와 방어 기술 한 번까지를 짧은 왕복으로 본다. 적이 움직였으면 다시 센다.
          const attempts = last && obs.turn - last.turn <= 3 && last.floor === obs.currentFloor &&
            last.enemyId === nearest.id && sameCoord(last.goal, nearest.pos) &&
            sameCoord(last.from, obs.player.pos) && sameCoord(last.via, next) ? last.attempts + 1 : 1;
          pursuit.last = { floor: obs.currentFloor, enemyId: nearest.id, goal: nearest.pos,
            from: obs.player.pos, via: next, attempts, turn: obs.turn };
        }
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }

    // 적이 시야에 있어도 아직 드러나지 않은 복도가 유일한 접근로일 수 있다.
    const frontier = findKnownExplorationPath(obs, options.movement)?.[0];
    if (frontier) {
      const dir = directionBetween(obs.player.pos, frontier);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
  }

  // 3층이고 유물이 보이면 유물로 이동
  if (obs.visibleRelicPos) {
    const path = route(obs.visibleRelicPos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }
  }

  if (options.landmark) {
    const next = route(options.landmark)?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
  }

  const firstRoute = options.destination ?? (obs.visitedNodeIds.length === 1 ? options.firstRouteNodeId : undefined);
  const firstPortal = firstRoute
    ? obs.visiblePortals.find(/** 실험에서 지정한 첫 경로와 연결된 관문을 찾는다. */ (portal) => portal.targetNodeId === firstRoute)
    : undefined;
  if (firstRoute) {
    if (firstPortal && !obs.gateSealed) {
      if (obs.isHub || obs.portalHere?.id === firstPortal.id) {
        const travel = session.act({
          type: 'travel_portal',
          portalId: firstPortal.id,
          confirmOneWay: firstPortal.bidirectional ? undefined : true,
        });
        if (travel.ok) return 'acted';
      }
      const next = route(firstPortal.pos)?.[0];
      const dir = next && directionBetween(obs.player.pos, next);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
    // 평가 경로의 반대편 출구를 먼저 발견해도 같은 시작 분기를 유지한다.
    if (session.autoExplore(15).stepsTaken > 0) return 'auto_explore';
    const frontier = findKnownExplorationPath(obs, options.movement)?.[0];
    const dir = frontier && directionBetween(obs.player.pos, frontier);
    if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    session.act({ type: 'wait' });
    return 'acted';
  }

  if (obs.isHub && obs.visiblePortals.length > 0) {
    const unlocked = obs.visiblePortals.filter(
      /** 인장 수가 충족되었거나 봉인 조건이 없는 목적지만 남긴다. */
      (p) =>
        p.requiredSealCount === undefined ||
        obs.collectedSeals.length >= p.requiredSealCount,
    );
    const demonPortal = unlocked.find(
      /** 최종 관문 진입 조건을 만족하면 마왕성으로 이어지는 길을 우선한다. */
      (p) => p.targetNodeId === 'sc_demon_gate');
    const unvisited = unlocked.find(
      /** 허브에서 아직 방문하지 않은 지역을 찾는다. */
      (p) => !obs.visitedNodeIds.includes(p.targetNodeId),
    );
    const target = options.citadelOrder?.find(
      /** 아직 시작하지 않은 다음 성채를 찾는다. */ id => !obs.visitedNodeIds.includes(id));
    const preferred = unlocked.find(
      /** 공개 관문 목록에 있고 실제로 열린 목적지만 허용한다. */ portal => portal.targetNodeId === target);
    const chosenPortal = preferred ?? demonPortal ?? unvisited ?? unlocked[0];
    if (chosenPortal) {
      session.act({
        type: 'travel_portal',
        portalId: chosenPortal.id,
        confirmOneWay: chosenPortal.bidirectional ? undefined : true,
      });
      return 'acted';
    }
  }

  if (
    obs.scenarioId === 'seven_citadels' &&
    obs.currentNodeId !== null &&
    obs.currentNodeId in SEVEN_CITADELS_LORDS_BY_NODE &&
    !hasUndefeatedCitadelLord(obs) &&
    !findUnvisitedCitadelForwardPortal(obs)
  ) {
    const hubPortal = obs.visiblePortals.find(
      /** 성채에서 봉인을 마친 뒤 거점으로 돌아갈 길을 찾는다. */
      (portal) => portal.targetNodeId === 'sc_hub',
    );
    if (hubPortal && obs.portalHere?.id !== hubPortal.id) {
      const path = route(hubPortal.pos);
      const next = path?.[0];
      if (next) {
        const dir = directionBetween(obs.player.pos, next);
        if (dir) {
          session.act({ type: 'move', dir });
          return 'acted';
        }
      }
    }
  }

  // 성채와 마왕성 외성에서는 알려진 다음 구역을 먼저 탐색한다.
  const lordPortal = findUnvisitedCitadelForwardPortal(obs);
  if (lordPortal) {
    if (obs.portalHere?.id === lordPortal.id) {
      session.act({
        type: 'travel_portal',
        portalId: lordPortal.id,
        confirmOneWay: lordPortal.bidirectional ? undefined : true,
      });
      return 'acted';
    }
    const path = route(lordPortal.pos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }
  }

  /** 왕국의 왕복 곁길은 관문에 올라섰을 때와 미리 보고 접근할 때 같은 조건으로 생략한다. */
  const skipPortal = (id: string) => options.skipSideRewards && (id === 'fk_sunken_temple' || id === 'fk_secret_vault');

  // 포탈 위이고 관문 미봉인 시 이동 (방금 도착한 귀환 포탈로 즉시 되돌아가지 않도록 미방문 목적지 우선)
  if (obs.portalHere && !obs.gateSealed) {
    const p = obs.portalHere;
    const sealOk =
      p.requiredSealCount === undefined ||
      obs.collectedSeals.length >= p.requiredSealCount;
    const isUnvisitedForward = !skipPortal(p.targetNodeId) && !obs.visitedNodeIds.includes(p.targetNodeId);
    const hasUnexploredTiles = obs.tiles.some(/** 각 행을 확인해 현재 구역에서 더 탐색할 곳이 남았는지 판단한다. */ (row) =>
      row.some(/** 미확인 칸을 탐색 여지로 간주한다. */ (t) => t === 'unknown'),
    );
    const shouldReturn =
      !isUnvisitedForward &&
      p.targetNodeId.includes('hub') &&
      (obs.scenarioId !== 'seven_citadels' ||
        (obs.currentNodeId !== null && obs.currentNodeId in SEVEN_CITADELS_LORDS_BY_NODE)) &&
      !hasUndefeatedCitadelLord(obs) &&
      !lordPortal &&
      !obs.visibleBoss &&
      obs.visibleEnemies.length === 0 &&
      (!hasUnexploredTiles || obs.collectedSeals.length > 0);
    if (sealOk && (isUnvisitedForward || shouldReturn)) {
      session.act({
        type: 'travel_portal',
        portalId: p.id,
        confirmOneWay: p.bidirectional ? undefined : true,
      });
      return 'acted';
    }
    if (
      obs.scenarioId === 'seven_citadels' &&
      (hasUndefeatedCitadelLord(obs) ||
        hasUnvisitedCitadelLordStage(obs) ||
        obs.currentNodeId === 'sc_demon_gate')
    ) {
      const path = findKnownExplorationPath(obs, options.movement);
      const next = path?.[0];
      if (next) {
        const dir = directionBetween(obs.player.pos, next);
        if (dir) {
          session.act({ type: 'move', dir });
          return 'acted';
        }
      }
    }
  }

  // 내려가는 계단 위이고 탐색 위주가 아니면 하강 (관문 봉인 시 제외)
  if (
    obs.onStairs === 'down' &&
    !obs.gateSealed &&
    !obs.portalHere
  ) {
    session.act({ type: 'descend' });
    return 'acted';
  }

  // 이미 돌아온 곁길 입구를 일반 하행 계단처럼 다시 밟지 않는다.
  if (obs.scenarioId === 'forgotten_kingdom' && !obs.gateSealed) {
    const forward = obs.visiblePortals.find(/** 잊힌 왕국에서 다녀온 곁길보다 새로운 목적지를 우선한다. */ (portal) =>
      !skipPortal(portal.targetNodeId) && !obs.visitedNodeIds.includes(portal.targetNodeId),
    );
    const next = forward && route(forward.pos)?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
  }

  // 알려진 내려가는 계단 찾기 (관문 봉인 시 제외)
  if (!obs.gateSealed) {
    for (let y = 0; y < obs.mapHeight; y += 1) {
      for (let x = 0; x < obs.mapWidth; x += 1) {
        const t = obs.tiles[y]?.[x];
        if (
          t === 'stairs_down' ||
          (t === 'stairs_exit' && (!obs.relicRequired || obs.relicCollected))
        ) {
          if (
            obs.visiblePortals.some(
              /** 같은 표시를 쓰는 관문을 일반 하행 계단 탐색에서 제외한다. */
              (portal) => portal.pos.x === x && portal.pos.y === y)
          ) {
            continue;
          }
          const path = route({ x, y });
          const next = path?.[0];
          if (next) {
            const dir = directionBetween(obs.player.pos, next);
            if (dir) {
              session.act({ type: 'move', dir });
              return 'acted';
            }
          }
        }
      }
    }
  }

  const exp = session.autoExplore(15);
  if (exp.stepsTaken > 0) return 'auto_explore';
  // 왕복 곁길은 막다른 구역이다. 탐색을 마쳤으면 알려진 귀환로로 돌아간다.
  if (
    obs.scenarioId === 'forgotten_kingdom' &&
    (obs.currentNodeId === 'fk_sunken_temple' || obs.currentNodeId === 'fk_secret_vault') &&
    obs.visibleEnemies.length === 0
  ) {
    const back = obs.visiblePortals.find(
      /** 막다른 곁길에서는 이미 방문한 지역으로 돌아갈 양방향 관문을 찾는다. */
      (portal) => portal.bidirectional && obs.visitedNodeIds.includes(portal.targetNodeId),
    );
    if (back && obs.portalHere?.id === back.id) {
      if (session.act({ type: 'travel_portal', portalId: back.id }).ok) return 'acted';
    } else if (back) {
      const next = route(back.pos)?.[0];
      const dir = next && directionBetween(obs.player.pos, next);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
  }
  session.act({ type: 'wait' });
  return 'acted';
}

/** 단일 시드, 직업, 정책으로 헤드리스 플레이테스트를 실행합니다. 정책은 PlayerObservation으로만 결정합니다. */
export function simulateRun(
  seed: string,
  classId: string,
  policy: PolicyName,
  maxSteps = 300,
  scenarioId = 'crypt_relic',
  contentPack?: ContentPack,
  options: PlaytestRunOptions = {},
): RunMetric {
  const content = contentPack ?? getNodeContentPack();
  const session = new GameSession(
    seed,
    content,
    undefined,
    scenarioId,
    classId,
    undefined,
    false,
    options.majorRewardRepeatWeighting ?? 'normal',
  );
  const experience = new PlaytestExperienceRecorder();
  const visitedForges = new Set<string>();
  const policyOptions = { ...options, visitedForges, pursuit: {} };
  let eventCursor = 0;
  let maxFloorReached = 1;
  let observation = session.observe();
  const runStartEvents = session.getEvents(eventCursor);
  experience.record(observation, runStartEvents.events);
  eventCursor = runStartEvents.nextCursor;

  for (let step = 0; step < maxSteps; step += 1) {
    maxFloorReached = Math.max(maxFloorReached, observation.currentFloor);
    if (observation.forgeHere) {
      visitedForges.add(
        `${observation.currentNodeId ?? 'linear'}:${observation.currentFloor}:${observation.forgeHere.id}`,
      );
    }
    const res = chooseActionForPolicy(observation, policy, session, policyOptions);
    const actionEvents = session.getEvents(eventCursor);
    observation = session.observe();
    experience.record(observation, actionEvents.events);
    eventCursor = actionEvents.nextCursor;
    maxFloorReached = Math.max(maxFloorReached, observation.currentFloor);
    if (res === 'done' || observation.status !== 'playing') break;
  }

  const finalObs = observation;
  return {
    seed,
    classId,
    policy,
    status: finalObs.status,
    turns: finalObs.turn,
    maxFloorReached,
    relicCollected: finalObs.relicCollected,
    level: finalObs.player.level,
    gold: finalObs.gold,
    reforgeShards: finalObs.reforgeShards ?? 0,
    visitedNodeIds: finalObs.visitedNodeIds,
    collectedSealCount: finalObs.collectedSeals.length,
    experience: experience.finish(finalObs),
    deathCauseText:
      finalObs.status === 'defeat'
        ? formatDeathCause(finalObs.deathCause)
        : undefined,
  };
}

/** 여러 실행의 장비·조우·보상 경험을 전체 누적값으로 묶는다. */
function sumExperienceMetrics(
  runs: readonly RunMetric[],
): PlaytestExperienceMetric {
  return runs.reduce(
    /** 최장 무가치 보상 연속 길이는 최댓값을 취하고 횟수와 턴은 합산한다. */
    (acc, run) => {
      for (const key of Object.keys(acc) as (keyof PlaytestExperienceMetric)[]) {
        if (key === 'longestWorthlessRewardStreak') {
          acc[key] = Math.max(acc[key], run.experience[key]);
        } else {
          acc[key] += run.experience[key];
        }
      }
      return acc;
    },
    {
      majorRewardOffers: 0,
      majorRewardCandidates: 0,
      worthwhileMajorRewardOffers: 0,
      worthwhileMajorRewardCandidates: 0,
      worthlessMajorRewardOffers: 0,
      longestWorthlessRewardStreak: 0,
      repeatedPerformanceSignatureCandidates: 0,
      ownedPerformanceSignatureCandidates: 0,
      uniqueRewardCandidates: 0,
      repeatedUniqueRewardCandidates: 0,
      ownedUniqueRewardCandidates: 0,
      previouslyAcquiredUniqueRewardCandidates: 0,
      equipmentPickedUp: 0,
      equipmentRewarded: 0,
      rewardItemsEquippedWithin10Turns: 0,
      rewardItemsObservedWithin10Turns: 0,
      rewardItemEquippedTurns: 0,
      equipmentBought: 0,
      equipmentEquipped: 0,
      equippedItemTurns: 0,
      uniqueEffectItemTurns: 0,
      uniqueEffectAttackEvents: 0,
      uniqueEffectTriggers: 0,
      commonEquipmentAcquired: 0,
      magicEquipmentAcquired: 0,
      rareEquipmentAcquired: 0,
      uniqueEquipmentAcquired: 0,
      riskyEncounterOpportunities: 0,
      riskyEncounterAccepted: 0,
      riskyEncountersWithMajorReward: 0,
      shopsVisited: 0,
      shopEquipmentOffers: 0,
      shopPurchases: 0,
      inventoryCleanupActions: 0,
      shardsEarned: 0,
      shardsSpent: 0,
      rewardShardConversions: 0,
      salvagedItems: 0,
      forgeCrafts: 0,
      forgeLocationsSeen: 0,
      forgeLocationsVisited: 0,
      forgeCraftOpportunities: 0,
      goldSpent: 0,
      goldEarned: 0,
    },
  );
}

/** 명령줄의 시드 수와 행동 한도를 적용해 직업·정책 조합별 결과와 총계를 표준 출력에 남긴다. */
function runBatchCli(): void {
  const args = process.argv.slice(2);
  let scenarioId = 'crypt_relic';
  let seedCount = 5;
  let prefix = 'bal';
  let maxSteps = 300;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--scenario' && args[i + 1]) {
      scenarioId = args[i + 1]!;
      i += 1;
    } else if (arg === '--seeds' && args[i + 1]) {
      seedCount = Math.max(1, Number(args[i + 1]) || 5);
      i += 1;
    } else if (arg === '--prefix' && args[i + 1]) {
      prefix = args[i + 1]!;
      i += 1;
    } else if (arg === '--max-steps' && args[i + 1]) {
      maxSteps = Math.max(50, Number(args[i + 1]) || 300);
      i += 1;
    }
  }

  const seeds = Array.from({ length: seedCount },
    /** 주어진 접두어에 1부터 순번을 붙여 재현 가능한 시드를 만든다. */
    (_, i) => `${prefix}-${i + 1}`);
  const policies: PolicyName[] = [
    'aggressive',
    'defensive',
    'resource_conserving',
    'exploration_focused',
  ];
  const classes = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'];
  const allResults: RunMetric[] = [];

  process.stdout.write(
    `[굴마실 헤드리스 정책 시뮬레이션] scenario=${scenarioId} | seeds=${seedCount} (${prefix}-1..${seedCount}) | maxSteps=${maxSteps}\n`,
  );
  for (const cls of classes) {
    for (const pol of policies) {
      const results = seeds.map(/** 직업과 정책을 고정하고 각 시드에서 독립된 탐험을 실행한다. */ (s) =>
        simulateRun(s, cls, pol, maxSteps, scenarioId),
      );
      allResults.push(...results);
      const wins = results.filter(/** 해당 조합으로 완주한 실행을 센다. */ (r) => r.status === 'victory').length;
      const defeats = results.filter(/** 시드 묶음에서 사망한 실행을 구분한다. */ (r) => r.status === 'defeat').length;
      const timeouts = results.filter(/** 행동 한도까지 종료하지 못한 실행을 별도로 센다. */ (r) => r.status === 'playing').length;
      const avgTurns = Math.round(
        results.reduce(/** 시드당 평균 소요 턴을 구할 누적 턴을 계산한다. */ (acc, r) => acc + r.turns, 0) / results.length,
      );
      const avgFloor = (
        results.reduce(/** 실행마다 도달한 최대 층을 더한다. */ (acc, r) => acc + r.maxFloorReached, 0) / results.length
      ).toFixed(1);
      const avgLv = (
        results.reduce(/** 시드별 종료 레벨을 평균의 분자로 모은다. */ (acc, r) => acc + r.level, 0) / results.length
      ).toFixed(1);
      const avgGold = Math.round(
        results.reduce(/** 탐험이 끝났을 때의 소지금을 누적한다. */ (acc, r) => acc + r.gold, 0) / results.length,
      );
      const experience = sumExperienceMetrics(results);
      const uniqueVisitedNodes = new Set(results.flatMap(
        /** 조합 전체에서 중복 없이 방문한 지역 수를 구하도록 방문 이력을 펼친다. */
        (r) => r.visitedNodeIds)).size;
      const maxCollectedSeals = Math.max(...results.map(
        /** 한 실행에서 최대로 모은 인장 수를 비교할 표본을 읽는다. */
        (r) => r.collectedSealCount));
      process.stdout.write(
        `- 직업=${cls.padEnd(10)} | 정책=${pol.padEnd(20)} | 승=${wins} 패=${defeats} 제한=${timeouts} | 평균턴=${avgTurns} | 평균층=${avgFloor} | Lv=${avgLv} | 골드=${avgGold}G\n`,
      );
      process.stdout.write(
        `  경험: 보상=${experience.majorRewardOffers} 고유반복=${experience.repeatedUniqueRewardCandidates}/${experience.uniqueRewardCandidates} 소유중복=${experience.ownedUniqueRewardCandidates} 기획득중복=${experience.previouslyAcquiredUniqueRewardCandidates} 장비(줍기/보상/구매/장착)=${experience.equipmentPickedUp}/${experience.equipmentRewarded}/${experience.equipmentBought}/${experience.equipmentEquipped} 희귀도(C/M/R/U)=${experience.commonEquipmentAcquired}/${experience.magicEquipmentAcquired}/${experience.rareEquipmentAcquired}/${experience.uniqueEquipmentAcquired} 장착아이템턴=${experience.equippedItemTurns} 고유효과턴/공격=${experience.uniqueEffectItemTurns}/${experience.uniqueEffectAttackEvents} 위험선택=${experience.riskyEncounterAccepted}/${experience.riskyEncounterOpportunities} 상점=${experience.shopsVisited} 장비진열=${experience.shopEquipmentOffers} 구매=${experience.shopPurchases} 정리=${experience.inventoryCleanupActions} 방문노드=${uniqueVisitedNodes} 인장최대=${maxCollectedSeals}\n`,
      );
    }
  }
  const totalExperience = sumExperienceMetrics(allResults);
  const totalWins = allResults.filter(/** 전체 직업과 정책을 합친 승리 수를 구한다. */ (run) => run.status === 'victory').length;
  const totalDefeats = allResults.filter(/** 전체 결과에서 패배로 끝난 사례를 센다. */ (run) => run.status === 'defeat').length;
  const totalLimited = allResults.filter(/** 총계에서도 한도 도달을 사망과 분리한다. */ (run) => run.status === 'playing').length;
  process.stdout.write(
    `[실행 결과 총계] 승=${totalWins}/${allResults.length} 패=${totalDefeats}/${allResults.length} 제한=${totalLimited}/${allResults.length}\n`,
  );
  process.stdout.write(
    `[경험 지표 총계] 보상=${totalExperience.majorRewardOffers} 고유반복=${totalExperience.repeatedUniqueRewardCandidates}/${totalExperience.uniqueRewardCandidates} 소유중복=${totalExperience.ownedUniqueRewardCandidates} 기획득중복=${totalExperience.previouslyAcquiredUniqueRewardCandidates} 장비획득(C/M/R/U)=${totalExperience.commonEquipmentAcquired}/${totalExperience.magicEquipmentAcquired}/${totalExperience.rareEquipmentAcquired}/${totalExperience.uniqueEquipmentAcquired} 장비(줍기/보상/구매/장착)=${totalExperience.equipmentPickedUp}/${totalExperience.equipmentRewarded}/${totalExperience.equipmentBought}/${totalExperience.equipmentEquipped} 장착아이템턴=${totalExperience.equippedItemTurns} 고유효과턴/공격=${totalExperience.uniqueEffectItemTurns}/${totalExperience.uniqueEffectAttackEvents} 위험선택=${totalExperience.riskyEncounterAccepted}/${totalExperience.riskyEncounterOpportunities} 상점=${totalExperience.shopsVisited} 장비진열=${totalExperience.shopEquipmentOffers} 구매=${totalExperience.shopPurchases} 정리=${totalExperience.inventoryCleanupActions}\n`,
  );
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('playtest.ts');

if (isEntryPoint) {
  runBatchCli();
}
