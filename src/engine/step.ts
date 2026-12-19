import { heroFor } from '../content/heroes.ts';
import { safeReturns } from './settlements.ts';
import type {
  ContentPack,
  EncounterChoiceDefinition,
  ScenarioDefinition,
  ScenarioNodeDefinition,
} from '../content/schema.ts';
import { regenerateFungalQueen, tickEnemyEffects, tickEnemyTurn } from './enemyTurn.ts';
import { computeFov, getLineCoords, hasLineOfSight, mergeExplored } from './fov.ts';
import { generateFloor } from './mapgen.ts';
import { findPath } from './pathfinding.ts';
import { tickPlayerTurn } from './playerTurn.ts';
import { createRng, nextFloat, nextInt, pick, type RngState } from './rng.ts';
import {
  createBaseItemInstance,
  createEmptyMajorRewardHistory,
  getItemSellPrice,
  recordEquipmentAcquisition,
  recordMajorRewardClaim,
  recordMajorRewardDecline,
  recordMajorRewardOffer,
  rollEquipmentInstance,
  selectMajorRewardCandidates,
  type MajorRewardRepeatWeighting,
} from './loot.ts';
import { getReforgeShardValue, getRewardShardAlternative } from './forge.ts';
import {
  applyEquipmentOnKill,
  applyStatusToActor,
  barrierBlock,
  applyTerrainEffectDetailed,
  attenuation,
  rangedDamage,
  computeCombatDamage,
  computeDerivedResourceCaps,
  effectiveDefense,
  equipFromBag,
  getEffectiveSkillAoe,
  getPlayerShootRange,
  inferSkillDelivery,
  isEquipmentItemInstance,
  isActorStunned,
  resolveKnockback,
  resolveSkillAreaAndTargets,
  skillAllowsEmptyTile,
  validateShootTarget,
} from './tactics.ts';
import type {
  Actor,
  BiomeKind,
  Coord,
  DeathCause,
  FloorPortal,
  FloorState,
  GameAction,
  GameEvent,
  GameRejection,
  GameState,
  GameStepResult,
  GroundItem,
  ItemInstance,
  MajorRewardHistory,
  ObservedBossSnapshot,
  PendingBossReward,
  QueuedMajorReward,
} from './types.ts';
import {
  chebyshevDistance,
  inBounds,
  offsetCoord,
  sameCoord,
} from './types.ts';

export const ENGINE_VERSION = '2.109.0';
export const SAVE_SCHEMA_VERSION = 7;
export const MAX_INVENTORY_SIZE = 12;
export const MAX_EQUIPPED_SKILLS = 4;
const ELITE_RARE_DROP_CHANCE = 0.35;

export interface PendingMajorRewardState {
  readonly current: PendingBossReward | undefined;
  readonly queued: readonly QueuedMajorReward[];
}

/** 현재 제시한 보상과 대기열을 분리하고 옛 저장에 없는 대기열은 빈 배열로 본다. */
function pendingMajorRewardsFromState(state: GameState): PendingMajorRewardState {
  return {
    current: state.pendingBossReward,
    queued: state.pendingMajorRewards ?? [],
  };
}

/** 보상을 상태에 저장할 때 비어 있는 대기열은 생략한다. */
function pendingMajorRewardFields(
  pending: PendingMajorRewardState,
): Pick<GameState, 'pendingBossReward' | 'pendingMajorRewards'> {
  return {
    pendingBossReward: pending.current,
    pendingMajorRewards: pending.queued.length > 0 ? pending.queued : undefined,
  };
}

/** 제시 중인 보상이나 선행 처치 조건이 있으면 새 보상을 대기열 끝에 넣는다. */
function enqueueMajorReward(
  pending: PendingMajorRewardState,
  reward: PendingBossReward,
  requiredEnemyIds: readonly string[] = [],
): PendingMajorRewardState {
  if (!pending.current && requiredEnemyIds.length === 0) {
    return { ...pending, current: reward };
  }
  return {
    ...pending,
    queued: [
      ...pending.queued,
      {
        reward,
        ...(requiredEnemyIds.length > 0 ? { requiredEnemyIds } : {}),
      },
    ],
  };
}

/** 선택 창이 비면 조건을 충족한 첫 보상을 공개하고 제시 이력과 턴 이벤트를 갱신한다. */
function promoteAvailableMajorReward(
  pending: PendingMajorRewardState,
  floors: readonly FloorState[],
  rewardHistory: MajorRewardHistory,
  turnEvents: GameEvent[],
): {
  readonly pending: PendingMajorRewardState;
  readonly rewardHistory: MajorRewardHistory;
} {
  if (pending.current) return { pending, rewardHistory };
  // 새 보상 후보가 있을 때만 필요한 적을 확인한다. 적 한 명의 행동마다 원정 전체를 복사하지 않는다.
  const index = pending.queued.findIndex(/** 선행 처치가 끝난 가장 이른 항목부터 승격한다. */ (entry) =>
    (entry.requiredEnemyIds ?? []).every(
      /** 선행 적이 모두 사라지거나 죽어야 보상을 연다. */
      (enemyId) =>
        !floors.some(
          /** 다른 층에 남은 선행 적도 진행을 막는다. */
          floor => floor.enemies.some(
            /** 동일 ID의 생존 개체만 선행 조건을 유지한다. */
            enemy => enemy.id === enemyId && enemy.hp > 0)),
    ),
  );
  if (index === -1) return { pending, rewardHistory };

  const [next] = pending.queued.slice(index, index + 1);
  if (!next) return { pending, rewardHistory };
  turnEvents.push({
    type: 'boss_reward_offered',
    bossId: next.reward.bossId,
    bossName: next.reward.bossName,
  });
  return {
    pending: {
      current: next.reward,
      queued: [...pending.queued.slice(0, index), ...pending.queued.slice(index + 1)],
    },
    rewardHistory: recordMajorRewardOffer(rewardHistory, next.reward),
  };
}

/** 보상 이력을 저장하지 않던 실행은 빈 이력에서 이어간다. */
function rewardHistoryFromState(state: GameState): MajorRewardHistory {
  return state.rewardHistory ?? createEmptyMajorRewardHistory();
}

/** 무제한 가방 설정을 우선 적용한 뒤 소지품 수를 한도와 비교한다. */
export function isInventoryFull(state: GameState, player: Actor): boolean {
  return !state.unlimitedInventory && player.inventory.length >= MAX_INVENTORY_SIZE;
}

/** 조우의 체력 비용은 생존할 여유가 있어야 하고 스태미나는 모두 소진해도 된다. 지불 가능하면 사유가 없다. */
export function encounterCostError(
  player: Pick<Actor, 'hp' | 'stamina'>,
  choice: Pick<EncounterChoiceDefinition, 'hpCost' | 'staminaCost'>,
): string | undefined {
  if (choice.hpCost > 0 && player.hp <= choice.hpCost) {
    return `체력이 부족합니다 (필요 HP > ${choice.hpCost}).`;
  }
  if (choice.staminaCost > 0 && player.stamina < choice.staminaCost) {
    return `스태미나가 부족합니다 (필요: ${choice.staminaCost}).`;
  }
  return undefined;
}

/** 명시적 보스 표시와 기존 심연 감시자 분류를 모두 인정한다. */
function isBossActor(actor: Actor): boolean {
  return Boolean(actor.isBoss || actor.kind === 'abyss_warden');
}

/** 같은 깊이의 다른 지역이 생기면 물품에 지역 번호를 붙인다. 이전 입력의 재생은 원래 번호를 유지한다. */
function sharedDepth(state: GameState, node: string, depth: number) {
  return !state.replayDepthItems && state.floors.some(/** 현재 지역의 재방문 자체는 충돌이 아니다. */
    floor => floor.depth === depth && floor.nodeId !== node);
}

/** 처치 보상을 추첨해 바닥 아이템과 이벤트를 추가하고 다음 난수·선택 상태를 돌려준다. 공개 보상 ID는 보스 순번으로 만든다. */
function handleEnemyDefeated(
  dead: Actor,
  bossOrdinal: number,
  player: Actor,
  state: GameState,
  content: ContentPack,
  groundItems: GroundItem[],
  rng: RngState,
  pendingRewards: PendingMajorRewardState,
  rewardHistory: MajorRewardHistory,
  repeatWeighting: MajorRewardRepeatWeighting,
  turnEvents: GameEvent[],
): {
  readonly rng: RngState;
  readonly pendingRewards: PendingMajorRewardState;
  readonly rewardHistory: MajorRewardHistory;
} {
  let nextRng = rng;
  let nextPendingRewards = pendingRewards;
  let nextRewardHistory = rewardHistory;
  const { classId, reforgeEnabled } = state;
  const floor = getCurrentFloorState(state);
  const equipmentStage = getEquipmentStage(floor);

  if (isBossActor(dead)) {
    const def = content.enemies.get(dead.kind);
    const selection = selectMajorRewardCandidates({
      rng: nextRng,
      content,
      poolIds: def?.bossRewardIds,
      majorRewardOptions: def?.majorRewardOptions,
      progressionStage: equipmentStage,
      count: 3,
      classId,
      // 보상과 장비 비교에 공개되는 ID에 시야 밖에서 사망한 보스의 식별자를 넣지 않는다.
      idPrefix: `boss-loot-${bossOrdinal}`,
      player,
      rewardHistory,
      source: 'boss',
      repeatWeighting,
    });
    nextRng = selection.nextRng;
    if (selection.choices.length > 0) {
      const reward: PendingBossReward = {
        bossId: dead.id,
        bossName: dead.name,
        choices: selection.choices,
        ...(reforgeEnabled
          ? { shardAlternative: getRewardShardAlternative(selection.choices) }
          : {}),
      };
      const hadCurrent = nextPendingRewards.current !== undefined;
      nextPendingRewards = enqueueMajorReward(nextPendingRewards, reward);
      if (!hadCurrent && nextPendingRewards.current) {
        nextRewardHistory = recordMajorRewardOffer(nextRewardHistory, reward);
        turnEvents.push({
          type: 'boss_reward_offered',
          bossId: dead.id,
          bossName: dead.name,
        });
      }
    }
  } else if (dead.eliteTrait && !dead.isSummoned && !dead.isRespawned) {
    const gearDefs = [...content.items.values()].filter(
      /** 단계에 맞는 일반 무기·방어구로 드롭 후보를 한정한다. */
      (i) =>
        (i.kind === 'weapon' || i.kind === 'armor') &&
        !i.isUnique &&
        i.minDepth <= equipmentStage,
    );
    if (gearDefs.length > 0) {
      const idxRoll = nextFloat(nextRng);
      nextRng = idxRoll.next;
      const pickedDef =
        gearDefs[Math.floor(idxRoll.value * gearDefs.length) % gearDefs.length]!;
      const rarityRoll = nextFloat(nextRng);
      nextRng = rarityRoll.next;
      const rolled = rollEquipmentInstance(
        nextRng,
        content,
        pickedDef,
        equipmentStage,
        (floor.nodeId && sharedDepth(state, floor.nodeId, floor.depth) ? floor.nodeId + '-' : '') + 'elite-drop-' + dead.id,
        rarityRoll.value < ELITE_RARE_DROP_CHANCE ? 'rare' : 'magic',
      );
      nextRng = rolled.nextRng;
      groundItems.push({ item: rolled.item, pos: dead.pos });
    }
  }

  return {
    rng: nextRng,
    pendingRewards: nextPendingRewards,
    rewardHistory: nextRewardHistory,
  };
}

/** 처치한 보스의 ID를 첫 처치 순서로 한 번만 기록한다. */
function appendDefeatedBoss(
  defeatedBossIds: readonly string[],
  actor: Actor,
): readonly string[] {
  if (!isBossActor(actor) || defeatedBossIds.includes(actor.id)) {
    return defeatedBossIds;
  }
  return [...defeatedBossIds, actor.id];
}

/** 직접 또는 유도 처치의 사망·보상·성장 결과를 계산하고 턴 이벤트와 바닥 전리품에 추가한다. */
function resolveEnemyKill(ctx: {
  byEnemy?: string;
  dead: Actor;
  player: Actor;
  enemies: readonly Actor[];
  groundItems: GroundItem[];
  rng: RngState;
  defeatedBossIds: readonly string[];
  pendingRewards: PendingMajorRewardState;
  rewardHistory: MajorRewardHistory;
  content: ContentPack;
  state: GameState;
  repeatWeighting: MajorRewardRepeatWeighting;
  turnEvents: GameEvent[];
}): {
  readonly player: Actor;
  readonly enemies: Actor[];
  readonly rng: RngState;
  readonly defeatedBossIds: readonly string[];
  readonly pendingRewards: PendingMajorRewardState;
  readonly rewardHistory: MajorRewardHistory;
} {
  const { dead, content, groundItems, state, turnEvents } = ctx;
  const { classId, scenarioId } = state;
  turnEvents.push({
    type: 'actor_died',
    actorId: dead.id,
    actorName: dead.name,
    byActorId: ctx.byEnemy ?? ctx.player.id,
  });
  const defeatedBossIds = appendDefeatedBoss(ctx.defeatedBossIds, dead);
  const dropRes = handleEnemyDefeated(
    dead,
    defeatedBossIds.length,
    ctx.player,
    state,
    content,
    groundItems,
    ctx.rng,
    ctx.pendingRewards,
    ctx.rewardHistory,
    ctx.repeatWeighting,
    turnEvents,
  );
  const scenario = content.scenarios.get(scenarioId);
  const goldMult = scenario?.goldMultiplier ?? 1;
  const xpMult = scenario?.xpMultiplier ?? 1;
  const enemies = ctx.enemies.filter(/** 처리 후 전장에 남길 생존 적만 추린다. */ (e) => e.hp > 0);
  let player = dead.isRespawned || ctx.byEnemy !== undefined ? ctx.player : applyEquipmentOnKill(ctx.player);
  player = awardGold(player, dead, turnEvents, goldMult);
  const baseXp = dead.isRespawned
    ? Math.max(1, Math.round((dead.xpValue ?? 10) * 0.35))
    : (dead.xpValue ?? 10);
  const xpAmount = scenario?.adventureCourse === 'court' ? 0 : Math.max(1, Math.round(baseXp * xpMult));
  player = awardXp(player, xpAmount, turnEvents, content, classId);
  return {
    player,
    enemies,
    rng: dropRes.rng,
    defeatedBossIds,
    pendingRewards: dropRes.pendingRewards,
    rewardHistory: dropRes.rewardHistory,
  };
}

/** 명중 효과가 있는 무기만 난수를 한 번 쓰며 발동 시 대상 상태와 이벤트에 출처를 남긴다. */
function applyEquippedWeaponOnHit(
  player: Actor,
  target: Actor,
  rng: RngState,
  turnEvents: GameEvent[],
): { readonly target: Actor; readonly rng: RngState } {
  if (!player.equippedWeapon?.onHitStatusId) {
    return { target, rng };
  }
  const roll = nextFloat(rng);
  const chance = player.equippedWeapon.onHitStatusChance ?? 1;
  if (roll.value > chance) {
    return { target, rng: roll.next };
  }
  return {
    target: applyStatusToActor(
      target,
      player.equippedWeapon.onHitStatusId,
      player.equippedWeapon.onHitStatusDuration ?? 2,
      turnEvents,
      {
        kind: 'actor',
        actorId: player.id,
        actorName: player.name,
      },
    ),
    rng: roll.next,
  };
}

/** 현재 보이는 보스 한 명의 체력만 기록하고 시야 밖 정보는 반환하지 않는다. */
function findObservedBoss(
  enemies: readonly Actor[],
  visible: readonly (readonly boolean[])[],
): ObservedBossSnapshot | undefined {
  const boss = enemies.find(
    /** 생존·보스 여부·시야를 동시에 만족하는 첫 개체를 찾는다. */
    (e) =>
      e.hp > 0 &&
      isBossActor(e) &&
      Boolean(visible[e.pos.y]?.[e.pos.x]),
  );
  if (!boss) return undefined;
  return {
    id: boss.id,
    name: boss.name,
    hp: boss.hp,
    maxHp: boss.maxHp,
  };
}

/** 상태 전이를 적용하지 않고 호출자에게 거절 사유와 안내를 반환한다. */
function reject(
  reason: GameRejection['reason'],
  message: string,
): GameRejection {
  return { ok: false, reason, message };
}

/** 기본 공격을 공통 근접 물리 피해 규칙으로 계산한다. */
function computeDamage(
  attacker: Actor,
  defender: Actor,
  content: ContentPack,
): number {
  return computeCombatDamage({
    attacker,
    defender,
    content,
    delivery: 'melee',
    damageType: 'physical',
  });
}

/** 새 층 크기에 맞춰 모든 칸이 미탐색인 격자를 만든다. */
function createEmptyExplored(width: number, height: number): boolean[][] {
  return Array.from({ length: height }, /** 한 행을 탐색해도 다른 행이 바뀌지 않게 새로 할당한다. */ () =>
    Array.from({ length: width }, /** 처음 방문하기 전에는 칸을 공개하지 않는다. */ () => false),
  );
}

/**
 * 1부터 세는 현재 층 번호로 층 상태를 조회한다.
 * @throws 층 번호에 해당하는 상태가 없을 때.
 */
export function getCurrentFloorState(state: GameState): FloorState {
  const floor = state.floors[state.currentFloor - 1];
  if (!floor) {
    throw new Error(`Invalid floor index: ${state.currentFloor}`);
  }
  return floor;
}

/** 명시한 장비 단계를 우선하고 기존 성채 저장은 성채 단계, 그 외에는 깊이를 쓴다. */
function getEquipmentStage(floor: FloorState): number {
  if (floor.equipmentStage !== undefined) return floor.equipmentStage;
  if (floor.citadelId) return floor.citadelStage ?? floor.depth;
  return floor.depth;
}

/** 현재 층만 교체한 게임 상태를 만들고 다른 층은 공유한다. */
function replaceCurrentFloor(
  state: GameState,
  updatedFloor: FloorState,
): readonly FloorState[] {
  return state.floors.map(/** 배열 인덱스를 현재 층 번호와 맞춰 교체할 대상을 고른다. */ (f, idx) =>
    idx === state.currentFloor - 1 ? updatedFloor : f,
  );
}

/** 분해·재련 관련 명령의 비용과 조건을 검사한다. 다른 명령은 null로 다음 처리에 넘긴다. */
function resolveReforgeAction(
  state: GameState,
  action: GameAction,
): GameStepResult | null {
  if (action.type === 'salvage_item') {
    if (!state.reforgeEnabled) {
      return reject('invalid_command', '이 캠페인에서는 재련 조각을 사용할 수 없습니다.');
    }
    const equipped = [state.player.equippedWeapon, state.player.equippedArmor];
    if (equipped.some(/** 착용하는 동안에는 같은 개체를 분해할 수 없다. */ (item) => item?.id === action.itemId)) {
      return reject('item_not_salvageable', '착용 중인 장비는 먼저 교체해야 분해할 수 있습니다.');
    }
    const item = state.player.inventory.find(
      /** 가방에서 명령이 지정한 장비 한 점을 찾는다. */
      (entry) => entry.id === action.itemId);
    if (!item) return reject('item_not_found', '가방에서 분해할 아이템을 찾을 수 없습니다.');
    if (item.kind === 'consumable') {
      return reject('item_not_salvageable', '무기와 방어구만 분해할 수 있습니다.');
    }
    const amount = getReforgeShardValue(item);
    const totalShards = (state.reforgeShards ?? 0) + amount;
    const event: GameEvent = {
      type: 'item_salvaged',
      itemId: item.id,
      itemName: item.name,
      amount,
      totalShards,
    };
    return {
      ok: true,
      state: {
        ...state,
        reforgeShards: totalShards,
        player: {
          ...state.player,
          inventory: state.player.inventory.filter(/** 분해한 개체만 가방에서 제거한다. */ (entry) => entry.id !== item.id),
        },
        eventLog: [...state.eventLog, event],
      },
      events: [event],
    };
  }

  if (action.type === 'claim_boss_reward_shards') {
    const reward = state.pendingBossReward;
    if (!state.reforgeEnabled || !reward?.shardAlternative) {
      return reject('invalid_command', '조각으로 바꿀 수 있는 보상이 없습니다.');
    }
    const amount = reward.shardAlternative;
    const totalShards = (state.reforgeShards ?? 0) + amount;
    const event: GameEvent = {
      type: 'boss_reward_converted',
      bossId: reward.bossId,
      bossName: reward.bossName,
      amount,
      totalShards,
    };
    const turnEvents: GameEvent[] = [event];
    const declinedHistory = recordMajorRewardDecline(
      rewardHistoryFromState(state),
      reward,
    );
    const promotion = promoteAvailableMajorReward(
      { current: undefined, queued: state.pendingMajorRewards ?? [] },
      state.floors,
      declinedHistory,
      turnEvents,
    );
    return {
      ok: true,
      state: {
        ...state,
        reforgeShards: totalShards,
        ...pendingMajorRewardFields(promotion.pending),
        rewardHistory: promotion.rewardHistory,
        eventLog: [...state.eventLog, ...turnEvents],
      },
      events: turnEvents,
    };
  }

  if (action.type === 'craft_forge_item') {
    if (!state.reforgeEnabled) {
      return reject('invalid_command', '이 캠페인에서는 대장간을 사용할 수 없습니다.');
    }
    const floor = getCurrentFloorState(state);
    const forge = floor.forge;
    if (!forge || forge.id !== action.forgeId || !sameCoord(state.player.pos, forge.pos)) {
      return reject('invalid_command', '해당 대장간 위치에서만 제작할 수 있습니다.');
    }
    if (forge.remainingUses <= 0) {
      return reject('invalid_command', '이 대장간의 제작 기회를 모두 사용했습니다.');
    }
    const enemyInSight = floor.enemies.some(
      /** 보이는 생존 적이 있으면 제작을 막되 시야 밖 적은 드러내지 않는다. */
      (enemy) => enemy.hp > 0 && Boolean(state.visible[enemy.pos.y]?.[enemy.pos.x]),
    );
    if (enemyInSight) {
      return reject('cannot_rest_in_danger', '적이 보이는 동안에는 대장간을 사용할 수 없습니다.');
    }
    const offer = forge.offers.find(/** 요청한 제작 등급에 맞는 비용과 후보를 찾는다. */ (entry) => entry.tier === action.tier);
    const item = offer?.choices.find(
      /** 해당 등급의 제안에 실제 포함된 장비인지 검증한다. */
      (choice) => choice.id === action.itemId);
    if (!offer || !item) return reject('item_not_found', '선택한 제작 후보를 찾을 수 없습니다.');
    const currentShards = state.reforgeShards ?? 0;
    if (currentShards < offer.cost) {
      return reject(
        'insufficient_resource',
        `재련 조각이 부족합니다 (필요: ${offer.cost}, 보유: ${currentShards}).`,
      );
    }
    if (isInventoryFull(state, state.player)) {
      return reject('inventory_full', '가방이 가득 차서 제작한 장비를 받을 수 없습니다.');
    }
    const ownsUnique =
      item.rarity === 'unique' &&
      ([
        ...state.player.inventory,
        state.player.equippedWeapon,
        state.player.equippedArmor,
      ].some(/** 이미 착용한 고유 장비와 제작품의 정의를 대조한다. */ (owned) => owned?.defId === item.defId) ||
        rewardHistoryFromState(state).acquired.some(
          /** 가방에 같은 고유 장비가 있는지 확인한다. */
          (entry) => entry.isUnique && entry.defId === item.defId,
        ));
    if (ownsUnique) {
      return reject('invalid_command', '이미 보유한 고유 장비와 같은 후보입니다.');
    }

    const remainingUses = forge.remainingUses - 1;
    const updatedForge = { ...forge, remainingUses };
    const event: GameEvent = {
      type: 'forge_item_crafted',
      forgeId: forge.id,
      tier: action.tier,
      itemId: item.id,
      itemName: item.name,
      cost: offer.cost,
      remainingUses,
    };
    return {
      ok: true,
      state: {
        ...state,
        reforgeShards: currentShards - offer.cost,
        rewardHistory: recordEquipmentAcquisition(rewardHistoryFromState(state), item),
        player: { ...state.player, inventory: [...state.player.inventory, item] },
        floors: replaceCurrentFloor(state, { ...floor, forge: updatedForge }),
        eventLog: [...state.eventLog, event],
      },
      events: [event],
    };
  }

  return null;
}

/** 소환·재생성·무경험치 적을 제외한 처치에서 골드를 더하고 새 잔액을 기록한다. */
function awardGold(
  player: Actor,
  dead: Actor,
  events: GameEvent[],
  multiplier = 1,
): Actor {
  if (dead.isSummoned || dead.isRespawned || (dead.xpValue ?? 0) <= 0) return player;
  const amount = Math.max(5, Math.round((dead.xpValue ?? 10) * 0.6 * multiplier));
  const totalGold = (player.gold ?? 0) + amount;
  events.push({ type: 'gold_gained', amount, totalGold });
  return { ...player, gold: totalGold };
}

/** 해당 레벨에 머무는 동안 다음 승급에 필요한 XP 구간의 길이. */
function levelCost(level: number) {
  return level * 30;
}

/** 플레이어의 저장된 누적 문턱에서 구간을 역산한다. 보상으로 여러 번 승급해도 최종 레벨 기준이다. */
export function experienceProgress({ xp: total, nextLevelXp: next, level }: Actor) {
  const required = levelCost(level);
  const start = next - required;
  return { total, start, next, earned: total - start, required, remaining: next - total };
}

/** 공통 성장 전이. 획득과 레벨 상승 사건을 호출자의 사건 목록에 덧붙인다. */
export function awardXp(
  player: Actor,
  amount: number,
  events: GameEvent[],
  content?: ContentPack,
  classId?: string,
): Actor {
  if (amount <= 0) return player;
  let updated: Actor = { ...player, xp: player.xp + amount };
  events.push({ type: 'xp_gained', amount, totalXp: updated.xp });

  const classDef =
    content && classId ? content.classes.get(classId) ?? content.courtHeroes?.get(classId) : undefined;
  const progression = classDef?.skillProgression;
  const statGrowth = classDef?.statGrowth ?? { str: 1, dex: 1, int: 0 };

  while (updated.xp >= updated.nextLevelXp) {
    const newLevel = updated.level + 1;
    const baseHpGain = 4;
    const prevMaxHp = updated.maxHp;
    const learned = updated.learnedSkills ?? updated.skills;
    let nextPending = updated.pendingSkillChoices ?? [];
    const tier = progression?.find(/** 도달한 레벨에 열릴 직업 기술 단계를 찾는다. */ (t) => t.level === newLevel);
    if (tier) {
      const available = tier.choices.filter(/** 이미 습득한 기술은 새 선택지에서 뺀다. */ (id) => !learned.includes(id));
      if (available.length > 0) {
        nextPending = [...nextPending, { level: newLevel, choices: available }];
      }
    }
    const nextStats = updated.stats
      ? {
          str: updated.stats.str + statGrowth.str,
          dex: updated.stats.dex + statGrowth.dex,
          int: updated.stats.int + statGrowth.int,
        }
      : undefined;
    const nextBaseMaxHp = (updated.baseMaxHp ?? updated.maxHp) + baseHpGain;
    const nextBaseMaxStamina = (updated.baseMaxStamina ?? updated.maxStamina) + 1;
    const nextBaseMaxMana = (updated.baseMaxMana ?? updated.maxMana) + 1;
    const withNewBase: Actor = {
      ...updated,
      level: newLevel,
      baseMaxHp: nextBaseMaxHp,
      baseMaxStamina: nextBaseMaxStamina,
      baseMaxMana: nextBaseMaxMana,
      stats: nextStats,
      nextLevelXp: updated.nextLevelXp + levelCost(newLevel),
      pendingSkillChoices: nextPending,
    };
    const caps = computeDerivedResourceCaps(withNewBase);
    updated = {
      ...withNewBase,
      maxHp: caps.maxHp,
      hp: caps.maxHp,
      maxStamina: caps.maxStamina,
      stamina: caps.maxStamina,
      maxMana: caps.maxMana,
      mana: caps.maxMana,
    };
    events.push({
      type: 'leveled_up',
      newLevel,
      maxHpBonus: caps.maxHp - prevMaxHp,
      attackBonus: 0,
      statGains: nextStats ? statGrowth : undefined,
    });
  }

  return updated;
}

/** 깊이에 따라 초반 두 층과 그 이후의 기본 생물군계를 정한다. */
function biomeForDepth(depth: number): BiomeKind {
  if (depth <= 1) return 'crypt';
  if (depth === 2) return 'fungal_cavern';
  return 'obsidian_sanctum';
}

/** 비선형 그래프 노드의 층 상태를 시드+노드ID+성채단계 기반으로 결정론적 생성합니다. */
function buildGraphNodeFloor(params: {
  readonly seed: string;
  readonly content: ContentPack;
  readonly scenario: ScenarioDefinition;
  readonly node: ScenarioNodeDefinition;
  readonly scopeItems?: boolean;
  readonly citadelStage?: number | undefined;
  readonly classId: string;
  readonly encounterCounts?: ReadonlyMap<string, number> | undefined;
}): FloorState {
  const { seed, content, scenario, node, citadelStage, classId, encounterCounts } = params;
  const stage = citadelStage ?? 1;
  const nodeRng = createRng(`${seed}::node::${node.id}::s${stage}`);
  const generated = generateFloor(
    nodeRng,
    content,
    node.depthLevel,
    scenario.totalFloors,
    false,
    node.encounterIds ?? scenario.encounterIds,
    node.bossEnemyId,
    node.mapWidth,
    node.mapHeight,
    {
      equipmentStage: node.citadelId ? stage : node.depthLevel,
      targetRooms: node.targetRooms,
      roomSizeRange: node.roomSizeRange,
      enemyBudget: node.isHub ? 0 : (node.enemyBudget ?? 10),
      hazardBudget: node.isHub ? 0 : (node.hazardBudget ?? 1),
      enemyPool: node.enemyPool,
      eliteGuard: node.eliteGuard,
      placeShop: Boolean(node.placeShop),
      placeForge: Boolean(node.placeForge && scenario.reforgeEnabled),
      forgeId: node.id,
      classId,
      zoneId: node.id,
      encounterBudget: node.encounterBudget,
      encounterCounts,
      isGraphNode: true,
      isExitNode: Boolean(node.isExit),
    },
  );

  // 성채 진입 단계(citadelStage)에 따른 결정론적 적 능력 보정 (플레이어 장비 무관)
  const scaledEnemies =
    stage <= 1
      ? generated.enemies
      : generated.enemies.map(/** 성채 단계가 높아질수록 생성된 적의 전투 수치를 조정한다. */ (e) => {
          const hpMult = 1 + (stage - 1) * 0.15;
          const atkBonus = Math.floor((stage - 1) * 0.8);
          const nextMaxHp = Math.round(e.maxHp * hpMult);
          return {
            ...e,
            maxHp: nextMaxHp,
            hp: nextMaxHp,
            attack: e.attack + atkBonus,
          };
        });

  // 그래프 간선 기반 포탈 배치 (출발 간선 + 양방향 진입 간선의 귀환 포탈)
  const graph = scenario.graph!;
  const outgoing = graph.edges.filter(/** 현재 지점에서 출발하는 간선을 정방향 관문으로 쓴다. */ (e) => e.fromNodeId === node.id);
  const incomingReturn = graph.edges.filter(
    /** 역방향 관문은 양방향으로 들어오는 간선에만 만든다. */
    (e) => e.toNodeId === node.id && e.bidirectional,
  );
  const portalSpecs: Array<{
    edgeId: string;
    label: string;
    targetNodeId: string;
    bidirectional: boolean;
    oneWayWarning?: string | undefined;
    requiredSealCount?: number | undefined;
    requiredBossIds?: readonly string[] | undefined;
    isReturn: boolean;
  }> = [
    ...outgoing.map(/** 도착 지점과 통행 조건을 정방향 관문 사양으로 옮긴다. */ (e) => ({
      edgeId: e.id,
      label: e.label,
      targetNodeId: e.toNodeId,
      bidirectional: e.bidirectional,
      oneWayWarning: e.oneWayWarning,
      requiredSealCount: e.requiredSealCount,
      requiredBossIds: e.requiredBossIds,
      isReturn: false,
    })),
    ...incomingReturn.map(/** 거꾸로 통과할 때는 원래 출발지를 목적지로 표시한다. */ (e) => {
      const srcNode = graph.nodes.find(/** 되돌아갈 지점의 이름을 원래 간선의 시작 ID로 찾는다. */ (n) => n.id === e.fromNodeId);
      return {
        edgeId: `${e.id}:return`,
        label: `${srcNode?.name ?? e.fromNodeId}(으)로 귀환`,
        targetNodeId: e.fromNodeId,
        ...(graph.clues && { requiredBossIds: e.requiredBossIds, requiredSealCount: e.requiredSealCount }),
        bidirectional: true,
        isReturn: true,
      };
    }),
  ];

  const tiles = generated.map.tiles.map(/** 생성된 원본 지도를 보존하면서 관문을 쓸 행을 복사한다. */ (r) => [...r]);
  const portals: FloorPortal[] = [];
  const usedCoords = new Set<string>();
  usedCoords.add(`${generated.map.startPos.x},${generated.map.startPos.y}`);
  if (generated.map.exitPos) {
    usedCoords.add(`${generated.map.exitPos.x},${generated.map.exitPos.y}`);
  }
  if (generated.shop) {
    usedCoords.add(`${generated.shop.pos.x},${generated.shop.pos.y}`);
  }
  for (const enc of generated.encounters) {
    usedCoords.add(`${enc.pos.x},${enc.pos.y}`);
  }

  /** 미점유 실내 바닥을 입구와의 거리 순으로 고르고 공간이 없으면 null을 반환한다. */
  const findFreeTile = (preferNearStart: boolean): Coord | null => {
    const start = generated.map.startPos;
    const candidates: Coord[] = [];
    for (let y = 1; y < generated.map.height - 1; y += 1) {
      for (let x = 1; x < generated.map.width - 1; x += 1) {
        if (tiles[y]?.[x] === 'floor' && !usedCoords.has(`${x},${y}`)) {
          candidates.push({ x, y });
        }
      }
    }
    candidates.sort(/** 맨해튼 거리의 정렬 방향을 바꿔 귀환 관문은 입구 가까이 둔다. */ (a, b) => {
      const da = Math.abs(a.x - start.x) + Math.abs(a.y - start.y);
      const db = Math.abs(b.x - start.x) + Math.abs(b.y - start.y);
      return preferNearStart ? da - db : db - da;
    });
    return candidates[0] ?? null;
  };

  for (let pIdx = 0; pIdx < portalSpecs.length; pIdx += 1) {
    const spec = portalSpecs[pIdx]!;
    const targetNode = graph.nodes.find(/** 관문 목적지에 대응하는 지점 정의를 조회한다. */ (n) => n.id === spec.targetNodeId);
    const pos = findFreeTile(spec.isReturn || Boolean(node.isHub));
    if (!pos) continue;
    usedCoords.add(`${pos.x},${pos.y}`);
    tiles[pos.y]![pos.x] = spec.isReturn ? 'stairs_up' : 'stairs_down';
    portals.push({
      id: `${node.id}-portal-${pIdx}-${spec.targetNodeId}`,
      edgeId: spec.edgeId,
      label: spec.label,
      pos,
      targetNodeId: spec.targetNodeId,
      bidirectional: spec.bidirectional,
      oneWayWarning: spec.oneWayWarning,
      requiredSealCount: spec.requiredSealCount,
      requiredBossIds: spec.requiredBossIds,
      themeHint: targetNode?.themeHint,
      riskHint: targetNode?.riskHint,
      rewardHint: targetNode?.rewardHint,
    });
  }

  const initialEnemyBudget = scaledEnemies.filter(
    /** 그래프 지역의 초기 배회 예산에서 보스와 소환수를 제외한다. */
    (e) => !e.isBoss && !e.isSummoned,
  ).length;
  const respawnEnabled = Boolean(!node.isHub && !node.bossEnemyId);

  return {
    depth: node.depthLevel,
    equipmentStage: node.citadelId ? stage : node.depthLevel,
    biome: node.biome,
    zoneId: node.id,
    zoneName: node.name,
    nodeId: node.id,
    isHub: node.isHub,
    grantsSealId: node.grantsSealId,
    citadelId: node.citadelId,
    citadelStage: stage,
    portals,
    gateBossId:
      node.gateSealedUntilBossDefeated && generated.bossActorId
        ? generated.bossActorId
        : undefined,
    initialEnemyBudget,
    respawnEnabled,
    respawnTurnCounter: 0,
    respawnCount: 0,
    respawnMaxTotal: Math.max(2, Math.floor(initialEnemyBudget * 0.6)),
    map: {
      ...generated.map,
      tiles,
    },
    enemies: scaledEnemies,
    groundItems: node.rooms || params.scopeItems ? generated.groundItems.map(
      /** 지역별 바닥 물품을 구분한다. 조합형 전장은 이전 입력도 이 형식을 쓴다. */
      entry => ({
        ...entry, item: { ...entry.item, id: node.id + '-' + entry.item.id },
      })) : generated.groundItems,
    encounters: generated.encounters,
    shop: params.scopeItems && generated.shop ? {
      ...generated.shop,
      stock: generated.shop.stock.map(/** 다른 도시의 같은 깊이·재고 순번과 구분한다. */
        entry => ({ ...entry, item: { ...entry.item, id: node.id + '-' + entry.item.id } })),
    } : generated.shop,
    forge: generated.forge,
    relicPos: generated.relicPos,
    explored: createEmptyExplored(generated.map.width, generated.map.height),
  };
}

/** 주어진 시드, 콘텐츠 팩, 시나리오 및 직업으로 던전 런 상태를 생성합니다. */
export function createNewRun(
  seed: string,
  content: ContentPack,
  totalFloorsOverride?: number,
  scenarioId = 'crypt_relic',
  classId = 'warrior',
  runIdOverride?: string,
  unlimitedInventory = false,
): GameState {
  const scenario = content.scenarios.get(scenarioId);
  const classDef = heroFor(content, scenarioId, classId);
  const totalFloors = totalFloorsOverride ?? scenario?.totalFloors ?? 3;
  const relicRequired =
    scenario?.relicRequired ?? Boolean(scenario && totalFloors >= scenario.relicFloor);
  const relicFloor = scenario?.relicFloor ?? totalFloors;
  const encounterIds = scenario?.encounterIds ?? [];

  let rng = createRng(seed);
  const floors: FloorState[] = [];
  const encounterCounts = new Map<string, number>();

  const zoneShopFloor = new Map<string, number | null>();
  const zoneForgeFloor = new Map<string, number | null>();
  for (const z of scenario?.zones ?? []) {
    if (z.shopPlacement === 'none') {
      zoneShopFloor.set(z.id, null);
    } else if (z.shopPlacement === 'seeded_non_boss') {
      const candidates: number[] = [];
      for (let d = z.floorRange[0]; d <= z.floorRange[1]; d += 1) {
        if (d !== z.bossFloor) candidates.push(d);
      }
      if (candidates.length === 0) {
        zoneShopFloor.set(z.id, null);
      } else {
        const picked = pick(rng, candidates);
        rng = picked.next;
        zoneShopFloor.set(z.id, picked.value);
      }
    }
    if (z.forgePlacement === 'none') {
      zoneForgeFloor.set(z.id, null);
    } else if (z.forgePlacement === 'second_floor') {
      const candidates: number[] = [];
      for (let d = z.floorRange[0]; d <= z.floorRange[1]; d += 1) {
        if (d !== z.bossFloor) candidates.push(d);
      }
      const preferred = z.floorRange[0] + 1;
      zoneForgeFloor.set(
        z.id,
        preferred !== z.bossFloor && preferred <= z.floorRange[1]
          ? preferred
          : (candidates[0] ?? null),
      );
    } else if (z.forgePlacement === 'seeded_non_boss') {
      const candidates: number[] = [];
      for (let d = z.floorRange[0]; d <= z.floorRange[1]; d += 1) {
        if (d !== z.bossFloor) candidates.push(d);
      }
      const picked = candidates.length > 0
        ? pick(createRng(`${seed}::forge-floor::${z.id}`), candidates).value
        : null;
      zoneForgeFloor.set(z.id, picked);
    }
  }

  if (scenario?.graph && totalFloorsOverride === undefined) {
    const startNode = scenario.graph.nodes.find(
      /** 시나리오가 지정한 시작 지점을 먼저 생성한다. */
      (n) => n.id === scenario.graph!.startNodeId,
    )!;
    floors.push(
      buildGraphNodeFloor({
        seed,
        content,
        scenario,
        node: startNode,
        classId: classDef?.id ?? 'warrior',
        citadelStage: startNode.citadelId ? 1 : undefined,
      }),
    );
  } else {
    for (let depth = 1; depth <= totalFloors; depth += 1) {
      const zone = scenario?.zones?.find(
        /** 층 범위 양 끝을 포함해 선형 던전의 지역을 결정한다. */
        (z) => depth >= z.floorRange[0] && depth <= z.floorRange[1],
      );
      const placeRelic = relicRequired && depth === relicFloor;
      const bossId = zone
        ? zone.bossFloor === depth
          ? zone.bossEnemyId
          : undefined
        : depth === relicFloor && totalFloors >= 2
          ? scenario?.bossEnemyId
          : undefined;
      const placeShop = zone
        ? zoneShopFloor.has(zone.id)
          ? zoneShopFloor.get(zone.id) === depth
          : depth === zone.floorRange[0] + 1
        : depth === 2 && totalFloors >= 2;
      const placeForge = Boolean(
        scenario?.reforgeEnabled &&
          zone &&
          zoneForgeFloor.get(zone.id) === depth,
      );
      const profile = zone
        ? {
            targetRooms: zone.targetRooms,
            roomSizeRange: zone.roomSizeRange,
            enemyBudget: zone.enemyBudget,
            hazardBudget: zone.hazardBudget,
            enemyPool: zone.enemyPool,
            placeShop,
            placeForge,
            forgeId: `f${depth}`,
            classId: classDef?.id ?? 'warrior',
            zoneId: zone.id,
            encounterBudget: zone.encounterBudget,
            encounterCounts,
          }
        : placeShop || placeForge
          ? {
              placeShop,
              placeForge,
              forgeId: `f${depth}`,
              classId: classDef?.id ?? 'warrior',
            }
          : undefined;
      const generated = generateFloor(
        rng,
        content,
        depth,
        totalFloors,
        placeRelic,
        encounterIds,
        bossId,
        zone?.mapWidth ?? 32,
        zone?.mapHeight ?? 22,
        profile,
      );
      rng = generated.nextRng;
      for (const placedEnc of generated.encounters) {
        encounterCounts.set(
          placedEnc.defId,
          (encounterCounts.get(placedEnc.defId) ?? 0) + 1,
        );
      }
      const initialEnemyBudget = generated.enemies.filter(
        /** 선형 층의 재등장 기준에는 일반 적만 센다. */
        (e) => !e.isBoss && !e.isSummoned,
      ).length;
      const respawnEnabled = Boolean(zone && zone.bossFloor !== depth);
      floors.push({
        depth,
        biome: zone?.biome ?? biomeForDepth(depth),
        zoneId: zone?.id,
        zoneName: zone?.name,
        gateBossId:
          zone?.gateSealedUntilBossDefeated && generated.bossActorId
            ? generated.bossActorId
            : undefined,
        initialEnemyBudget,
        respawnEnabled,
        respawnTurnCounter: 0,
        respawnCount: 0,
        respawnMaxTotal: Math.max(2, Math.floor(initialEnemyBudget * 0.6)),
        map: generated.map,
        enemies: generated.enemies,
        groundItems: generated.groundItems,
        encounters: generated.encounters,
        shop: generated.shop,
        forge: generated.forge,
        relicPos: generated.relicPos,
        explored: createEmptyExplored(
          generated.map.width,
          generated.map.height,
        ),
      });
    }
  }

  const firstFloor = floors[0]!;
  const starterInventory: ItemInstance[] = [];
  let equippedWeapon: ItemInstance | null = null;
  let equippedArmor: ItemInstance | null = null;

  const startingItemIds = classDef?.startingItemIds ?? ['healing_potion'];
  startingItemIds.forEach(/** 직업의 시작 물품을 정의 순서대로 만들고 정의 없는 항목은 건너뛴다. */ (itemId, idx) => {
    const def = content.items.get(itemId);
    if (!def) return;
    const inst = createBaseItemInstance(
      def,
      idx === 0 && itemId === 'healing_potion'
        ? 'starter-potion'
        : `starter-${itemId}-${idx}`,
    );
    if (inst.kind === 'weapon' && !equippedWeapon) {
      equippedWeapon = inst;
    } else if (inst.kind === 'armor' && !equippedArmor) {
      equippedArmor = inst;
    } else {
      starterInventory.push(inst);
    }
  });

  const baseMaxHp = classDef?.maxHp ?? 28;
  const baseMaxStamina = classDef?.maxStamina ?? 10;
  const baseMaxMana = classDef?.maxMana ?? 10;
  const baseStats = classDef?.stats ?? { str: 5, dex: 5, int: 5 };

  const basePlayer: Actor = {
    id: 'player',
    kind: 'player',
    name: classDef?.name ?? '모험가',
    pos: firstFloor.map.startPos,
    hp: baseMaxHp,
    maxHp: baseMaxHp,
    stamina: baseMaxStamina,
    maxStamina: baseMaxStamina,
    mana: baseMaxMana,
    maxMana: baseMaxMana,
    baseMaxHp,
    baseMaxStamina,
    baseMaxMana,
    stats: baseStats,
    attack: classDef?.attack ?? 1,
    defense: classDef?.defense ?? 1,
    fovRadius: 7,
    level: 1,
    xp: 0,
    nextLevelXp: levelCost(1),
    gold: 0,
    skills: (
      classDef?.skillIds ?? [
        'shield_bash',
        'firebolt',
        'poison_dart',
        'iron_guard',
      ]
    ).slice(0, MAX_EQUIPPED_SKILLS),
    learnedSkills: classDef?.skillIds ?? [
      'shield_bash',
      'firebolt',
      'poison_dart',
      'iron_guard',
    ],
    pendingSkillChoices: [],
    cooldowns: {},
    statuses: [],
    inventory: starterInventory,
    equippedWeapon,
    equippedArmor,
  };
  const initialCaps = computeDerivedResourceCaps(basePlayer);
  const player: Actor = {
    ...basePlayer,
    maxHp: initialCaps.maxHp,
    hp: initialCaps.maxHp,
    maxStamina: initialCaps.maxStamina,
    stamina: initialCaps.maxStamina,
    maxMana: initialCaps.maxMana,
    mana: initialCaps.maxMana,
  };

  const visible = computeFov(firstFloor.map, player.pos, player.fovRadius);
  floors[0] = {
    ...firstFloor,
    explored: mergeExplored(firstFloor.explored, visible),
  };

  const resolvedClassId = classDef?.id ?? 'warrior';
  const resolvedScenarioId = scenario?.id ?? 'sandbox';

  return {
    runId: runIdOverride ?? `run-${seed}-${resolvedClassId}-${resolvedScenarioId}`,
    version: ENGINE_VERSION,
    schemaVersion: SAVE_SCHEMA_VERSION,
    contentVersion: content.version,
    seed,
    rng,
    turn: 0,
    status: 'playing',
    classId: resolvedClassId,
    className: classDef?.name ?? '모험가',
    scenarioId: resolvedScenarioId,
    scenarioName: scenario?.name ?? '심연 탐색',
    relicRequired,
    relicCollected: false,
    relicName: scenario?.relicName ?? '심연의 성배',
    totalFloors,
    currentFloor: 1,
    maxFloorReached: 1,
    defeatedBossIds: [],
    rewardHistory: createEmptyMajorRewardHistory(),
    reforgeEnabled: Boolean(scenario?.reforgeEnabled),
    reforgeShards: 0,
    collectedSeals: scenario?.graph ? [] : undefined,
    citadelStages: scenario?.graph ? {} : undefined,
    visitedNodeIds: scenario?.graph ? [scenario.graph.startNodeId] : undefined,
    unlimitedInventory,
    floors,
    player,
    visible,
    eventLog: [{ type: 'run_started', seed }],
  };
}

/** 적별 전이 사이에 이어지는 권위 상태. 죽은 적은 턴 종료까지 배열에 남는다. */
export interface EnemyTurnState {
  readonly player: Actor;
  readonly enemies: readonly Actor[];
  readonly groundItems: readonly GroundItem[];
  readonly rng: RngState;
  readonly status: GameState['status'];
  readonly defeatedBossIds: readonly string[];
  readonly pendingRewards: PendingMajorRewardState;
  readonly rewardHistory: MajorRewardHistory;
  readonly deathCause?: DeathCause | undefined;
}

/** 클래식 전체 틱 또는 명시된 시간 효과만 한 적에게 적용한다. */
export type EnemyTickSelection =
  | { readonly kind: 'classic' }
  | { readonly kind: 'timed'; readonly statusIds: ReadonlySet<string>; readonly cooldownIds: ReadonlySet<string>; readonly regenerate: boolean; readonly queenRegenerate: boolean; readonly stunImmunity: boolean; readonly barrier?: boolean };

/** 상태 피해 사망도 일반 적 턴과 같은 드롭·경험치 경로를 사용한다. */
export function tickSingleEnemy(
  state: GameState,
  current: EnemyTurnState,
  index: number,
  content: ContentPack,
  repeatWeighting: MajorRewardRepeatWeighting,
  selection: EnemyTickSelection,
): { readonly state: EnemyTurnState; readonly events: readonly GameEvent[] } {
  const enemy = current.enemies[index];
  if (!enemy || enemy.hp <= 0 || current.status !== 'playing') return { state: current, events: [] };
  const tick = selection.kind === 'classic'
    ? tickEnemyTurn(enemy, content)
    : tickEnemyEffects(enemy, content, selection.statusIds, selection.cooldownIds, selection);
  const enemies = [...current.enemies];
  enemies[index] = tick.actor;
  const events = [...tick.events];
  if (tick.actor.hp > 0) return { state: { ...current, enemies }, events };
  const dead = tick.actor;
  events.push({ type: 'actor_died', actorId: dead.id, actorName: dead.name, byActorId: 'status' });
  const groundItems = [...current.groundItems];
  const drop = handleEnemyDefeated(
    dead, current.defeatedBossIds.length + 1, current.player, state, content,
    groundItems, current.rng,
    current.pendingRewards, current.rewardHistory, repeatWeighting, events,
  );
  let player = applyEquipmentOnKill(current.player);
  player = awardGold(player, dead, events);
  player = awardXp(player, dead.xpValue ?? 10, events, content, state.classId);
  return {
    state: {
      ...current,
      player,
      enemies,
      groundItems,
      rng: drop.rng,
      defeatedBossIds: appendDefeatedBoss(current.defeatedBossIds, dead),
      pendingRewards: drop.pendingRewards,
      rewardHistory: drop.rewardHistory,
    },
    events,
  };
}

/**
 * 현재 층과 지정된 적 인덱스로 한 적만 처리한다. `state`는 층 지도·런 설정·현재 턴의
 * 기준이며, 연속 전이는 반환된 `state`를 `current`로 넘긴다. external은 별도 시간 틱을 사용한다. 입력 배열은 수정하지 않고
 * 새 사건만 반환한다. 리스폰·보상 승격과 죽은 적 제거는 호출자의 후처리 책임이다.
 */
export function runSingleEnemyTurn(
  state: GameState,
  current: EnemyTurnState,
  i: number,
  content: ContentPack,
  repeatWeighting: MajorRewardRepeatWeighting,
  timing: 'classic' | 'external' = 'classic',
  direct?: 'melee' | 'shoot' | 'miss' | 'approach',
  areaHit?: boolean,
  navigation?: {
    /** 모험의 원거리 공격만 제공한다. 근접·급강하에는 적용하지 않는다. */
    distance?: number | undefined;
    route: (goal: Coord) => Coord | undefined;
    sight: { visible: boolean; target: Coord | undefined } | undefined;
  },
): { readonly state: EnemyTurnState; readonly events: readonly GameEvent[] } {
  const start = timing === 'classic'
    ? tickSingleEnemy(state, current, i, content, repeatWeighting, { kind: 'classic' })
    : { state: current, events: [] };
  const floor = getCurrentFloorState(state);
  let player = start.state.player;
  const enemies = [...start.state.enemies];
  const groundItems = [...start.state.groundItems];
  let rng = start.state.rng;
  let status = start.state.status;
  let defeatedBossIds = start.state.defeatedBossIds;
  let pendingRewards = start.state.pendingRewards;
  let rewardHistory = start.state.rewardHistory;
  let deathCause = start.state.deathCause;
  const turnEvents: GameEvent[] = [...start.events];
  /** 중도 종료를 포함해 지금까지의 적 행동 결과와 누적 이벤트를 묶는다. */
  const finish = () => ({
    state: { player, enemies, groundItems, rng, status, defeatedBossIds, pendingRewards, rewardHistory, deathCause },
    events: turnEvents,
  });
  let enemy = enemies[i];
  if (!enemy || enemy.hp <= 0 || status !== 'playing') return finish();

  if (isActorStunned(enemy, content)) {
    if (isBossActor(enemy) && (enemy.stunCooldown ?? 0) > 0) {
      // 보스 연속 기절 방지: 기절 면역 쿨다운 중에는 기절을 털어내고 행동
      enemy = {
        ...enemy,
        statuses: enemy.statuses.filter(
          /** 면역 중인 보스의 기절만 해제하고 다른 상태는 보존한다. */
          (s) => s.statusId !== 'stunned'),
        stunCooldown: timing === 'classic' ? Math.max(0, (enemy.stunCooldown ?? 0) - 1) : enemy.stunCooldown,
      };
      enemies[i] = enemy;
    } else {
      if (isBossActor(enemy)) {
        enemy = { ...enemy, stunCooldown: 2 };
        enemies[i] = enemy;
      }
      turnEvents.push({
        type: 'actor_stunned',
        actorId: enemy.id,
        actorName: enemy.name,
      });
      return finish();
    }
  } else if (timing === 'classic' && isBossActor(enemy) && (enemy.stunCooldown ?? 0) > 0) {
    enemy = { ...enemy, stunCooldown: Math.max(0, (enemy.stunCooldown ?? 0) - 1) };
    enemies[i] = enemy;
  }

  const enemyDef = content.enemies.get(enemy.kind);

  // 보스 페이즈 전환 (HP 50% 이하) 및 구역 보스 고유 변화
  if (
    isBossActor(enemy) &&
    (enemy.bossPhase ?? 1) < 2 &&
    enemy.hp <= Math.floor(enemy.maxHp / 2)
  ) {
    let phaseDefense = enemy.defense;
    let phaseAttack = enemy.attack;
    if (enemy.kind === 'crypt_guardian') {
      // 납골당 파수꾼: 갑옷 파괴 (방어 -2, 공격 +2)
      phaseDefense = Math.max(0, enemy.defense - 2);
      phaseAttack = enemy.attack + 2;
    }
    enemy = {
      ...enemy,
      bossPhase: 2,
      defense: phaseDefense,
      attack: phaseAttack,
    };
    if (enemy.kind === 'abyss_overlord' || enemy.kind === 'abyss_warden') {
      enemy = applyStatusToActor(enemy, 'shielded', 3, turnEvents, {
        kind: 'actor',
        actorId: enemy.id,
        actorName: enemy.name,
      });
    }
    enemies[i] = enemy;
    turnEvents.push({
      type: 'boss_phase_changed',
      bossId: enemy.id,
      bossName: enemy.name,
      phase: 2,
    });
  }

  // 클래식 재생은 행동 순서를 보존하고 실험 시계는 독립 틱에서 처리한다.
  if (timing === 'classic') {
    enemy = regenerateFungalQueen(enemy);
    enemies[i] = enemy;
  }

  // 예고 공격 실행 판정 (기절하지 않은 상태에서 턴 시작 시 발동)
  if (enemy.pendingTelegraph) {
    const tel = enemy.pendingTelegraph;
    if (tel.turnsRemaining <= 1) {
      const hitPlayer = areaHit ??
        chebyshevDistance(player.pos, tel.targetPos) <= tel.radius;
      const distance = navigation?.distance;
      const dmg = !hitPlayer ? 0 : distance === undefined
        ? Math.max(1, tel.damage - effectiveDefense(player, content))
        : rangedDamage(tel.damage, effectiveDefense(player, content), distance);
      enemies[i] = {
        ...enemy,
        pendingTelegraph: undefined,
        cooldowns: {
          ...enemy.cooldowns,
          telegraph: enemyDef?.telegraphCooldown ?? 3,
        },
      };
      turnEvents.push({
        type: 'telegraph_executed',
        actorId: enemy.id,
        actorName: enemy.name,
        targetPos: tel.targetPos,
        damage: dmg,
      });
      if (hitPlayer) {
        const nextHp = Math.max(0, player.hp - dmg);
        player = { ...player, hp: nextHp };
        turnEvents.push({
          type: 'attacked',
          attackerId: enemy.id,
          attackerName: enemy.name,
          targetId: player.id,
          targetName: player.name,
          damage: dmg,
          targetHpAfter: nextHp,
          isRanged: true,
          ...attenuation(distance),
        });
        if (nextHp <= 0) {
          turnEvents.push({
            type: 'actor_died',
            actorId: player.id,
            actorName: player.name,
            byActorId: enemy.id,
          });
          turnEvents.push({ type: 'defeat_slain', turn: state.turn });
          status = 'defeat';
          deathCause = {
            kind: 'direct_attack',
            attackerId: enemy.id,
            attackerName: enemy.name,
            isRanged: true,
            damage: dmg,
          };
        }
      }
      return finish();
    }
    enemies[i] = {
      ...enemy,
      pendingTelegraph: { ...tel, turnsRemaining: tel.turnsRemaining - 1 },
    };
    return finish();
  }

  if (direct === 'miss') return finish();
  const dist = chebyshevDistance(enemy.pos, player.pos);
  // 모험의 목격 정보가 있으면 클래식의 타일 시야나 기억으로 대체하지 않는다.
  const sight = navigation?.sight;
  const route = navigation?.route;
  const seesPlayer = sight?.visible ?? (direct === 'melee' || direct === 'shoot' ||
    dist <= enemy.fovRadius && hasLineOfSight(floor.map, enemy.pos, player.pos));
  const targetPos = sight ? sight.target : seesPlayer ? player.pos : enemy.lastSeenPlayerPos;
  if (!sight && seesPlayer) {
    enemy = { ...enemy, lastSeenPlayerPos: player.pos };
    enemies[i] = enemy;
  }

  // 예고 공격 개시 (charger / area_control)
  if (
    seesPlayer &&
    (enemyDef?.role === 'area_control' || enemyDef?.role === 'charger') &&
    enemyDef.telegraphDamage &&
    (enemy.cooldowns['telegraph'] ?? 0) === 0 &&
    dist <= Math.max(enemy.rangedRange ?? 0, 4)
  ) {
    const label =
      enemy.kind === 'crypt_guardian'
        ? '파수꾼의 지면 강타'
        : enemy.kind === 'fungal_queen'
          ? '독성 포자 폭발'
          : enemyDef.role === 'charger'
            ? '돌진 강타'
            : '심연의 화염 폭발';
    const baseRadius = enemy.flight === 'dive' && enemy.stature ? 1 : enemyDef.telegraphRadius ?? 0;
    const radius =
      isBossActor(enemy) &&
      (enemy.bossPhase ?? 1) >= 2 &&
      (enemy.kind === 'fungal_queen' || enemy.kind === 'abyss_overlord')
        ? Math.min(2, baseRadius + 1)
        : baseRadius;
    // 반경 2 이상(5×5)이면 1턴 이동으로 벗어나기 어려우므로 2턴 예고창 제공
    const turnsRemaining = radius >= 2 ? 2 : 1;
    enemies[i] = {
      ...enemy,
      pendingTelegraph: {
        targetPos: player.pos,
        radius,
        damage: enemyDef.telegraphDamage,
        label,
        turnsRemaining,
      },
    };
    turnEvents.push({
      type: 'telegraph_started',
      actorId: enemy.id,
      actorName: enemy.name,
      targetPos: player.pos,
      radius,
      label,
    });
    return finish();
  }

  // 소환 역할 (최대 2회 제한, 소환수는 XP/드롭 없음)
  if (
    seesPlayer &&
    (enemyDef?.role === 'summoner' ||
      (isBossActor(enemy) && (enemy.bossPhase ?? 1) >= 2)) &&
    enemyDef?.summonEnemyId &&
    (enemy.summonCount ?? 0) < 2 &&
    (enemy.cooldowns['summon'] ?? 0) === 0
  ) {
    const summonDef = content.enemies.get(enemyDef.summonEnemyId);
    if (summonDef) {
      const occupied = new Set([
        `${player.pos.x},${player.pos.y}`,
        ...enemies.filter(
          /** 살아 있는 적만 점유 판정에 넣는다. */
          (e) => e.hp > 0).map(
          /** 연속 이동 중 같은 칸에 둘이 서지 않도록 위치 키를 만든다. */
          (e) => `${e.pos.x},${e.pos.y}`),
      ]);
      let summonPos: Coord | null = null;
      for (const dir of ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const) {
        const cand = offsetCoord(enemy.pos, dir);
        const tile = floor.map.tiles[cand.y]?.[cand.x];
        if (
          inBounds(floor.map, cand) &&
          tile &&
          tile !== 'wall' &&
          !occupied.has(`${cand.x},${cand.y}`)
        ) {
          summonPos = cand;
          break;
        }
      }
      if (summonPos) {
        const count = (enemy.summonCount ?? 0) + 1;
        enemies[i] = {
          ...enemy,
          summonCount: count,
          cooldowns: { ...enemy.cooldowns, summon: 4 },
        };
        enemies.push({
          id: `${enemy.id}-summon-${state.turn}-${count}`,
          kind: summonDef.id,
          name: `[소환] ${summonDef.name}`,
          pos: summonPos,
          hp: summonDef.maxHp,
          maxHp: summonDef.maxHp,
          stamina: 10,
          maxStamina: 10,
          mana: 10,
          maxMana: 10,
          attack: summonDef.attack,
          defense: summonDef.defense,
          fovRadius: summonDef.fovRadius,
          level: enemy.level,
          xp: 0,
          nextLevelXp: 0,
          xpValue: 0,
          isSummoned: true,
          skills: [],
          cooldowns: {},
          statuses: [],
          inventory: [],
          equippedWeapon: null,
          equippedArmor: null,
        });
        return finish();
      }
    }
  }

  // 근접 또는 원거리 공격 판정
  const rangedRange = enemy.rangedRange ?? 0;
  // 준비가 없으면 사거리 안으로 들어온 상대에게 즉시 반격하지 않고 거리를 유지한다.
  if (direct === 'approach' && seesPlayer && dist <= Math.max(route ? 0 : 1, rangedRange)) return finish();
  const canRanged = direct === 'shoot' || direct === undefined && seesPlayer && dist > 1 && rangedRange >= dist;
  if (canRanged || direct === 'melee' || direct === undefined && seesPlayer && dist === 1) {
    const distance = canRanged ? navigation?.distance : undefined;
    const power = enemy.rangedDamage ?? enemy.attack;
    const rawDmg = !canRanged ? computeDamage(enemy, player, content)
      : distance === undefined ? Math.max(1, power - effectiveDefense(player, content))
      : rangedDamage(power, effectiveDefense(player, content), distance);
    const nextHp = Math.max(0, player.hp - rawDmg);
    player = { ...player, hp: nextHp };
    turnEvents.push({
      type: 'attacked',
      attackerId: enemy.id,
      attackerName: enemy.name,
      targetId: player.id,
      targetName: player.name,
      damage: rawDmg,
      targetHpAfter: nextHp,
      isRanged: canRanged,
      ...attenuation(distance),
    });

    if (
      nextHp > 0 &&
      ((canRanged && enemy.inflictStatusId && enemy.inflictDuration) ||
        enemy.eliteTrait === 'venomous')
    ) {
      if (canRanged && enemy.inflictStatusId && enemy.inflictDuration) {
        player = applyStatusToActor(
          player,
          enemy.inflictStatusId,
          enemy.inflictDuration,
          turnEvents,
          { kind: 'actor', actorId: enemy.id, actorName: enemy.name },
        );
      }
      if (enemy.eliteTrait === 'venomous') {
        player = applyStatusToActor(
          player,
          'poisoned',
          2,
          turnEvents,
          { kind: 'actor', actorId: enemy.id, actorName: enemy.name },
        );
      }
    }

    if (nextHp <= 0) {
      turnEvents.push({
        type: 'actor_died',
        actorId: player.id,
        actorName: player.name,
        byActorId: enemy.id,
      });
      turnEvents.push({
        type: 'defeat_slain',
        turn: state.turn,
      });
      status = 'defeat';
      deathCause = {
        kind: 'direct_attack',
        attackerId: enemy.id,
        attackerName: enemy.name,
        isRanged: canRanged,
        damage: rawDmg,
      };
    }
    return finish();
  }

  if (!targetPos) return finish();
  if (!seesPlayer && sameCoord(enemy.pos, targetPos)) {
    enemies[i] = { ...enemy, lastSeenPlayerPos: undefined };
    return finish();
  }

  let nextStep: Coord | undefined;
  if (route) nextStep = route(targetPos);
  else {
    const occupiedKeys = new Set<string>([`${player.pos.x},${player.pos.y}`]);
    for (const other of enemies) {
      if (other.id !== enemy.id && other.hp > 0) {
        occupiedKeys.add(`${other.pos.x},${other.pos.y}`);
      }
    }

    const path = findPath(
      enemy.pos,
      targetPos,
      floor.map.width,
      floor.map.height,
      /** 벽과 적 점유 칸은 막되 플레이어 칸까지 경로를 찾도록 허용한다. */
      (c: Coord) => {
        const tile = floor.map.tiles[c.y]?.[c.x];
        if (!tile || tile === 'wall') return false;
        if (sameCoord(c, player.pos)) return true;
        return !occupiedKeys.has(`${c.x},${c.y}`);
      },
    );

    nextStep = path?.[0];
  }
  if (nextStep && !sameCoord(nextStep, player.pos)) {
    const from = enemy.pos;
    const clearedLastSeen =
      !seesPlayer && sameCoord(nextStep, targetPos)
        ? undefined
        : enemies[i]!.lastSeenPlayerPos;
    let movedEnemy: Actor = {
      ...enemies[i]!,
      pos: nextStep,
      lastSeenPlayerPos: clearedLastSeen,
    };
    turnEvents.push({
      type: 'moved',
      actorId: enemy.id,
      from,
      to: nextStep,
    });
    const steppedTile = floor.map.tiles[nextStep.y]?.[nextStep.x] ?? 'floor';
    movedEnemy = applyTerrainEffectDetailed(
      movedEnemy,
      steppedTile,
      turnEvents,
    ).actor;
    if (movedEnemy.hp <= 0) {
      turnEvents.push({
        type: 'actor_died',
        actorId: movedEnemy.id,
        actorName: movedEnemy.name,
        byActorId: 'terrain',
      });
      defeatedBossIds = appendDefeatedBoss(defeatedBossIds, movedEnemy);
      const dropRes = handleEnemyDefeated(
        movedEnemy,
        defeatedBossIds.length,
        player,
        state,
        content,
        groundItems,
        rng,
        pendingRewards,
        rewardHistory,
        repeatWeighting,
        turnEvents,
      );
      rng = dropRes.rng;
      pendingRewards = dropRes.pendingRewards;
      rewardHistory = dropRes.rewardHistory;
      player = applyEquipmentOnKill(player);
      player = awardGold(player, movedEnemy, turnEvents);
      player = awardXp(player, movedEnemy.xpValue ?? 10, turnEvents, content, state.classId);
    }
    enemies[i] = movedEnemy;
  }
  return finish();
}

/** 현재 층의 적을 클래식 ID 순으로 준비한다. 새 적은 끝에 추가된다. */
export function createEnemyTurnState(state: GameState): EnemyTurnState {
  const floor = getCurrentFloorState(state);
  return {
    player: state.player,
    enemies: [...floor.enemies].sort(
      /** 저장 배열 순서에 상관없이 적 ID 순으로 행동을 시작한다. */
      (a, b) => a.id.localeCompare(b.id)),
    groundItems: floor.groundItems,
    rng: state.rng,
    status: state.status,
    defeatedBossIds: state.defeatedBossIds,
    pendingRewards: pendingMajorRewardsFromState(state),
    rewardHistory: rewardHistoryFromState(state),
  };
}

/** 공간 판정이 끝난 적 간 공격 한 건을 처리한다. 유도 처치는 진행·성장 보상을 주되 장비 처치 효과는 발동하지 않는다. */
export function resolveInfighting(state: GameState, target: Actor, source: { id: string; name: string },
  power: number, content: ContentPack, distance?: number) {
  const defense = effectiveDefense(target, content);
  const damage = distance === undefined ? Math.max(1, power - defense) : rangedDamage(power, defense, distance);
  const hp = Math.max(0, target.hp - damage);
  const events: GameEvent[] = [{ type: 'attacked', attackerId: source.id, attackerName: source.name,
    targetId: target.id, targetName: target.name, damage, targetHpAfter: hp, isRanged: distance !== undefined,
    ...attenuation(distance) }];
  const current = createEnemyTurnState(state);
  const hit = { ...target, hp };
  const enemies = current.enemies.map(enemy => enemy.id === target.id ? hit : enemy);
  const groundItems = [...current.groundItems];
  const outcome = hp > 0 ? { enemies } : resolveEnemyKill({
    ...current, state, dead: hit, byEnemy: source.id, enemies, groundItems, content,
    repeatWeighting: 'normal', turnEvents: events,
  });
  const settled = settleEnemyConsequences(state, { ...current, ...outcome, groundItems });
  events.push(...settled.events);
  return { game: { ...settled.state, eventLog: [...state.eventLog, ...events] }, events };
}

/** 턴 시작 때 있던 적만 차례로 행동시키며 이벤트를 누적하고 끝에 사망자를 정리한다. */
function runEnemyTurns(
  state: GameState,
  content: ContentPack,
  turnEvents: GameEvent[],
  repeatWeighting: MajorRewardRepeatWeighting,
): EnemyTurnState {
  let current = createEnemyTurnState(state);
  // 새로 소환된 적은 이번 턴에 행동하지 않는다.
  const baseEnemyCount = current.enemies.length;
  for (let i = 0; i < baseEnemyCount; i += 1) {
    const result = runSingleEnemyTurn(state, current, i, content, repeatWeighting);
    current = result.state;
    turnEvents.push(...result.events);
  }
  return { ...current, enemies: current.enemies.filter(
    /** 사망자를 제거하기 전까지는 처리 중인 적 인덱스를 유지한다. */
    (enemy) => enemy.hp > 0) };
}

export const RESPAWN_TURN_INTERVAL = 60;

/** 보호 지점이 있고 체비쇼프 거리가 최소 간격 미만일 때만 재등장을 막는다. */
function isNearProtectedCoord(pos: Coord, target: Coord | undefined, minDist = 4): boolean {
  return Boolean(target && chebyshevDistance(pos, target) < minDist);
}

/** 활성 층의 한 단위를 진행하고 조건에 맞으면 유한 배회의 적을 생성한다. */
export function maybeRespawnMinions(
  floor: FloorState,
  player: Actor,
  visible: readonly (readonly boolean[])[],
  scenarioId: string,
  content: ContentPack,
  rng: RngState,
  status: GameState['status'],
): { readonly floor: FloorState; readonly rng: RngState } {
  if (status !== 'playing' || !floor.respawnEnabled) {
    return { floor, rng };
  }
  const nextCounter = (floor.respawnTurnCounter ?? 0) + 1;
  if (nextCounter % RESPAWN_TURN_INTERVAL !== 0) {
    return {
      floor: { ...floor, respawnTurnCounter: nextCounter },
      rng,
    };
  }

  const respawnCount = floor.respawnCount ?? 0;
  const respawnMaxTotal = floor.respawnMaxTotal ?? 0;
  const initialBudget = floor.initialEnemyBudget ?? 0;
  const currentRegularCount = floor.enemies.filter(
    /** 현재 남은 일반 적 수로 재생성 여유를 계산한다. */
    (e) => e.hp > 0 && !e.isBoss && !e.isSummoned,
  ).length;

  if (respawnCount >= respawnMaxTotal || currentRegularCount >= initialBudget) {
    return {
      floor: { ...floor, respawnTurnCounter: nextCounter },
      rng,
    };
  }

  const occupied = new Set([
    `${player.pos.x},${player.pos.y}`,
    ...floor.enemies.filter(
      /** 재등장 위치를 찾을 때 사망한 적의 칸은 비운다. */
      (e) => e.hp > 0).map(
      /** 기존 적의 격자 좌표를 빠르게 조회할 문자열로 만든다. */
      (e) => `${e.pos.x},${e.pos.y}`),
  ]);
  const candidates: Coord[] = [];
  for (let y = 1; y < floor.map.height - 1; y += 1) {
    for (let x = 1; x < floor.map.width - 1; x += 1) {
      if (!floor.explored[y]?.[x] || visible[y]?.[x]) continue;
      if (floor.map.tiles[y]?.[x] !== 'floor') continue;
      const pos = { x, y };
      if (occupied.has(`${x},${y}`)) continue;
      if (isNearProtectedCoord(pos, player.pos, 4)) continue;
      if (isNearProtectedCoord(pos, floor.shop?.pos, 4)) continue;
      if (isNearProtectedCoord(pos, floor.map.stairsDownPos, 3)) continue;
      if (isNearProtectedCoord(pos, floor.map.stairsUpPos, 3)) continue;
      if (isNearProtectedCoord(pos, floor.map.exitPos, 3)) continue;
      if (isNearProtectedCoord(pos, floor.relicPos, 3)) continue;
      if (floor.encounters.some(
        /** 아직 해결하지 않은 조우와 세 칸 이상 떨어지게 한다. */
        (enc) => !enc.resolved && isNearProtectedCoord(pos, enc.pos, 3))) {
        continue;
      }
      candidates.push(pos);
    }
  }

  if (candidates.length < 2) {
    return {
      floor: { ...floor, respawnTurnCounter: nextCounter },
      rng,
    };
  }

  const scenario = content.scenarios.get(scenarioId);
  const zone = scenario?.zones?.find(
    /** 활성 층에 지정된 지역의 출현 목록을 찾는다. */
    (z) => floor.depth >= z.floorRange[0] && floor.depth <= z.floorRange[1],
  );
  const poolSet = zone?.enemyPool ? new Set(zone.enemyPool) : null;
  const eligibleEnemies = [...content.enemies.values()].filter(
    /** 보스를 배제하고 지역 지정 목록이나 깊이 제한을 적용한다. */
    (e) => !e.adventureForm && !e.isBoss && (poolSet ? poolSet.has(e.id) : e.minDepth <= floor.depth),
  );
  if (eligibleEnemies.length === 0) {
    return {
      floor: { ...floor, respawnTurnCounter: nextCounter },
      rng,
    };
  }

  let nextRng = rng;
  const anchorPick = pick(nextRng, candidates);
  nextRng = anchorPick.next;
  const anchor = anchorPick.value;
  const cluster = candidates
    .filter(/** 무리의 중심에서 세 칸 안에 있는 후보로 좁힌다. */ (c) => chebyshevDistance(anchor, c) <= 3)
    .slice(0, 4);
  if (cluster.length < 2) {
    return {
      floor: { ...floor, respawnTurnCounter: nextCounter },
      rng: nextRng,
    };
  }

  const desiredRoll = nextInt(nextRng, 2, Math.min(4, cluster.length));
  nextRng = desiredRoll.next;
  const maxAllowed = Math.min(
    desiredRoll.value,
    respawnMaxTotal - respawnCount,
    initialBudget - currentRegularCount,
  );
  if (maxAllowed <= 0) {
    return {
      floor: { ...floor, respawnTurnCounter: nextCounter },
      rng: nextRng,
    };
  }

  const spawned: Actor[] = [];
  for (let k = 0; k < maxAllowed; k += 1) {
    const pos = cluster[k]!;
    const enemyPick = pick(nextRng, eligibleEnemies);
    nextRng = enemyPick.next;
    const def = enemyPick.value;
    const seq = respawnCount + k + 1;
    spawned.push({
      id: `f${floor.depth}-respawn-${seq}`,
      kind: def.id,
      name: `${def.name} (배회)`,
      pos,
      hp: def.maxHp,
      maxHp: def.maxHp,
      stamina: 10,
      maxStamina: 10,
      mana: 10,
      maxMana: 10,
      attack: def.attack,
      defense: def.defense,
      fovRadius: def.fovRadius,
      level: floor.depth,
      xp: 0,
      nextLevelXp: 0,
      xpValue: Math.max(4, Math.round(def.xpValue * 0.55)),
      tier: 'minion',
      isRespawned: true,
      rangedRange: def.rangedRange,
      rangedDamage: def.rangedDamage,
      inflictStatusId: def.inflictStatusId,
      inflictDuration: def.inflictDuration,
      skills: [],
      cooldowns: {},
      statuses: [],
      inventory: [],
      equippedWeapon: null,
      equippedArmor: null,
    });
  }

  return {
    floor: {
      ...floor,
      enemies: [...floor.enemies, ...spawned],
      respawnTurnCounter: nextCounter,
      respawnCount: respawnCount + spawned.length,
    },
    rng: nextRng,
  };
}

/** 층 이동이 바꿀 수 있는 권위 필드. 턴과 사건 로그는 호출자가 반영한다. */
export interface FloorTransition {
  readonly kind: 'floor_transition';
  readonly changes: Pick<GameState, 'currentFloor' | 'maxFloorReached' | 'floors' | 'player' | 'visible'> &
    Partial<Pick<GameState, 'citadelStages' | 'visitedNodeIds'>>;
  readonly events: readonly GameEvent[];
}

/** 목적 층이 없으면 이동을 거절하고 도착하면 새 시야를 기존 탐색 기록에 합친다. */
function transitionFloor(
  state: GameState,
  targetFloorDepth: number,
  targetPos: Coord,
): FloorTransition | GameRejection {
  const targetFloor = state.floors[targetFloorDepth - 1];
  if (!targetFloor) {
    return reject('no_stairs', '이동할 수 있는 층이 없습니다.');
  }

  const player: Actor = { ...state.player, pos: targetPos };
  const visible = computeFov(targetFloor.map, player.pos, player.fovRadius);
  const updatedTargetFloor: FloorState = {
    ...targetFloor,
    explored: mergeExplored(targetFloor.explored, visible),
  };
  const floors = state.floors.map(/** 목적 층의 탐색 기록만 교체한다. */ (floor, idx) =>
    idx === targetFloorDepth - 1 ? updatedTargetFloor : floor,
  );
  return {
    kind: 'floor_transition',
    changes: {
      currentFloor: targetFloorDepth,
      maxFloorReached: Math.max(state.maxFloorReached, targetFloorDepth),
      floors,
      player,
      visible,
    },
    events: [{
      type: 'floor_changed',
      fromFloor: state.currentFloor,
      toFloor: targetFloorDepth,
    }],
  };
}

/**
 * 한 플레이어 명령을 적용한다. `kind: 'turn'`은 행동 효과만 반영된 부분 결과이며,
 * 턴·상태 틱·적 행동·시야·이벤트 로그는 아직 진행되지 않았다. 반환된 사건과 사망
 * 원인은 호출자가 후처리한다. 층 이동과 승리는 별도 결과이며 거부·무턴 행동은 완료 결과다.
 */
export type PlayerActionResult = GameStepResult | FloorTransition | { readonly kind: 'victory' } | {
  readonly kind: 'turn';
  readonly player: Actor;
  readonly floor: FloorState;
  readonly rng: RngState;
  readonly relicCollected: boolean;
  readonly enhancedFinalChallenge: GameState['enhancedFinalChallenge'];
  readonly defeatedBossIds: readonly string[];
  readonly pendingRewards: PendingMajorRewardState;
  readonly rewardHistory: MajorRewardHistory;
  readonly events: readonly GameEvent[];
  readonly deathCause: DeathCause | undefined;
};

/** 적 행동과 분리해 플레이어 명령의 결과를 구한다. 외부 시계가 재사용 시간을 맡는 경우 external을 지정한다. */
export function applyPlayerAction(
  state: GameState,
  action: GameAction,
  content: ContentPack,
  repeatWeighting: MajorRewardRepeatWeighting = 'normal',
  cooldownClock: 'classic' | 'external' = 'classic',
  impact?: Impact,
): PlayerActionResult {
  return resolvePlayerAction(state, action, content, repeatWeighting, cooldownClock, undefined, impact);
}

type Impact = {
  readonly barrierId?: string | undefined;
  readonly canPush?: Parameters<typeof resolveKnockback>[6];
  readonly weakPointId?: string | undefined;
  readonly guarded?: readonly string[];
  readonly distances?: ReadonlyMap<string, number> | undefined;
};

/** 모드의 공간 판정이 끝난 뒤 공통 비용, 피해, 처치와 보상을 한 번만 적용한다. */
export function applyAttackEffects(
  state: GameState, content: ContentPack,
  attack: 'melee' | 'shoot' | { skillId: string }, ids: readonly string[], point: Coord, impact?: Impact,
): PlayerActionResult {
  const action: GameAction | { type: 'melee_hit' } = attack === 'melee' ? { type: 'melee_hit' }
    : attack === 'shoot' ? { type: 'shoot', target: point }
    : { type: 'use_skill', skillId: attack.skillId, target: point };
  return resolvePlayerAction(state, action, content, 'normal', 'external', ids, impact);
}

/** 종료 상태와 명령별 조건을 검사해 행동 결과 또는 거절을 반환한다. 외부에서 확정한 명중 대상은 다시 조준하지 않는다. */
function resolvePlayerAction(
  state: GameState,
  action: GameAction | { type: 'melee_hit' },
  content: ContentPack,
  repeatWeighting: MajorRewardRepeatWeighting = 'normal',
  cooldownClock: 'classic' | 'external' = 'classic',
  hits?: readonly string[],
  impact?: Impact,
): PlayerActionResult {
  const scale = (id: string) => impact?.guarded?.includes(id) ? .6 : impact?.weakPointId === id ? 2 : undefined;
  if (state.status !== 'playing') {
    return reject('game_over', '게임이 이미 종료되었습니다.');
  }

  if (action.type === 'set_rules') {
    return {
      ok: true,
      state: {
        ...state,
        unlimitedInventory: action.unlimitedInventory,
      },
      events: [],
    };
  }

  if (action.type === 'abandon') {
    const abandonEvent: GameEvent = { type: 'run_abandoned', turn: state.turn };
    return {
      ok: true,
      state: {
        ...state,
        status: 'abandoned',
        eventLog: [...state.eventLog, abandonEvent],
      },
      events: [abandonEvent],
    };
  }

  const reforgeResult = action.type === 'melee_hit' ? undefined : resolveReforgeAction(state, action);
  if (reforgeResult) return reforgeResult;

  if (action.type === 'buy_item' || action.type === 'sell_item') {
    const floorNow = getCurrentFloorState(state);
    const shop = floorNow.shop;
    if (!shop || !sameCoord(state.player.pos, shop.pos)) {
      return reject('invalid_command', '상점 위치에 서 있어야 거래할 수 있습니다.');
    }
    const enemyInSight = floorNow.enemies.some(
      /** 가시 범위의 살아 있는 적을 기준으로 거래를 제한한다. */
      (e) => e.hp > 0 && Boolean(state.visible[e.pos.y]?.[e.pos.x]),
    );
    if (enemyInSight) {
      return reject(
        'cannot_rest_in_danger',
        '적이 시야에 있을 때는 상점 거래를 할 수 없습니다.',
      );
    }

    if (action.type === 'buy_item') {
      const entryIdx = shop.stock.findIndex(/** 상점 재고에서 구매할 물품의 위치를 찾는다. */ (s) => s.item.id === action.itemId);
      if (entryIdx === -1) {
        return reject('item_not_found', '상점에 해당 상품이 없습니다.');
      }
      const entry = shop.stock[entryIdx]!;
      if (entry.sold) {
        return reject('invalid_command', '이미 품절된 상품입니다.');
      }
      const currentGold = state.player.gold ?? 0;
      if (currentGold < entry.price) {
        return reject(
          'insufficient_resource',
          `골드가 부족합니다 (필요: ${entry.price}G, 보유: ${currentGold}G).`,
        );
      }
      if (state.unlimitedInventory ? false : state.player.inventory.length >= MAX_INVENTORY_SIZE) {
        return reject('inventory_full', '가방이 가득 차서 구매할 수 없습니다.');
      }

      const nextStock = shop.stock.map(/** 선택한 재고 칸만 판매 완료로 표시한다. */ (s, idx) =>
        idx === entryIdx ? { ...s, sold: true } : s,
      );
      const buyEvent: GameEvent = {
        type: 'item_bought',
        itemId: entry.item.id,
        itemName: entry.item.name,
        price: entry.price,
      };
      const updatedFloor = {
        ...floorNow,
        shop: { ...shop, stock: nextStock },
      };
      return {
        ok: true,
        state: {
          ...state,
          player: {
            ...state.player,
            gold: currentGold - entry.price,
            inventory: [...state.player.inventory, entry.item],
          },
          floors: replaceCurrentFloor(state, updatedFloor),
          eventLog: [...state.eventLog, buyEvent],
        },
        events: [buyEvent],
      };
    }

    const invIdx = state.player.inventory.findIndex(/** 판매하려는 개체가 가방에 있는지 확인한다. */ (i) => i.id === action.itemId);
    if (invIdx === -1) {
      return reject('item_not_found', '가방에 해당 아이템이 없습니다.');
    }
    const itemToSell = state.player.inventory[invIdx]!;
    const sellPrice = getItemSellPrice(itemToSell);
    const sellEvent: GameEvent = {
      type: 'item_sold',
      itemId: itemToSell.id,
      itemName: itemToSell.name,
      price: sellPrice,
    };
    return {
      ok: true,
      state: {
        ...state,
        player: {
          ...state.player,
          gold: (state.player.gold ?? 0) + sellPrice,
          inventory: state.player.inventory.filter(/** 판매 후 동종 장비 중 해당 개체만 제거한다. */ (i) => i.id !== itemToSell.id),
        },
        eventLog: [...state.eventLog, sellEvent],
      },
      events: [sellEvent],
    };
  }

  if (action.type === 'claim_boss_reward') {
    const reward = state.pendingBossReward;
    if (!reward) {
      return reject('invalid_command', '수령할 보스 보상이 없습니다.');
    }
    const chosen = reward.choices.find(/** 현재 제시된 보상에 포함된 선택만 허용한다. */ (c) => c.id === action.itemId);
    if (!chosen) {
      return reject('item_not_found', '선택한 보스 보상을 찾을 수 없습니다.');
    }
    if (isInventoryFull(state, state.player)) {
      return reject(
        'inventory_full',
        '가방이 가득 찼습니다. 아이템을 비운 뒤 다시 수령하세요.',
      );
    }
    const claimEvent: GameEvent = {
      type: 'boss_reward_claimed',
      itemId: chosen.id,
      itemName: chosen.name,
    };
    const turnEvents: GameEvent[] = [claimEvent];
    const claimedHistory = recordMajorRewardClaim(
      rewardHistoryFromState(state),
      reward,
      chosen,
    );
    const promotion = promoteAvailableMajorReward(
      { current: undefined, queued: state.pendingMajorRewards ?? [] },
      state.floors,
      claimedHistory,
      turnEvents,
    );
    return {
      ok: true,
      state: {
        ...state,
        ...pendingMajorRewardFields(promotion.pending),
        rewardHistory: promotion.rewardHistory,
        player: {
          ...state.player,
          inventory: [...state.player.inventory, chosen],
        },
        eventLog: [...state.eventLog, ...turnEvents],
      },
      events: turnEvents,
    };
  }

  if (action.type === 'learn_skill') {
    const pending = state.player.pendingSkillChoices ?? [];
    if (pending.length === 0) {
      return reject('invalid_command', '현재 선택할 수 있는 스킬 학습 기회가 없습니다.');
    }
    const currentTier = pending[0]!;
    const learned = state.player.learnedSkills ?? state.player.skills;
    if (learned.includes(action.skillId)) {
      return reject('skill_already_learned', '이미 학습한 스킬입니다.');
    }
    if (!currentTier.choices.includes(action.skillId)) {
      return reject('skill_not_found', '현재 레벨 학습 후보에 없는 스킬입니다.');
    }
    const skillDef = content.skills.get(action.skillId);
    if (!skillDef) {
      return reject('skill_not_found', '존재하지 않는 스킬입니다.');
    }
    const nextLearned = [...learned, action.skillId];
    const nextEquipped =
      state.player.skills.length < MAX_EQUIPPED_SKILLS
        ? [...state.player.skills, action.skillId]
        : state.player.skills;
    const learnEvent: GameEvent = {
      type: 'skill_learned',
      skillId: action.skillId,
      skillName: skillDef.name,
      level: currentTier.level,
    };
    return {
      ok: true,
      state: {
        ...state,
        player: {
          ...state.player,
          skills: nextEquipped,
          learnedSkills: nextLearned,
          pendingSkillChoices: pending.slice(1),
        },
        eventLog: [...state.eventLog, learnEvent],
      },
      events: [learnEvent],
    };
  }

  if (action.type === 'equip_skill') {
    if (
      !Number.isInteger(action.slotIndex) ||
      action.slotIndex < 0 ||
      action.slotIndex >= MAX_EQUIPPED_SKILLS
    ) {
      return reject(
        'invalid_command',
        `장착 슬롯은 1~${MAX_EQUIPPED_SKILLS}번만 사용할 수 있습니다.`,
      );
    }
    const learned = state.player.learnedSkills ?? state.player.skills;
    if (!learned.includes(action.skillId)) {
      return reject('skill_not_found', '학습하지 않은 스킬은 장착할 수 없습니다.');
    }
    const skillDef = content.skills.get(action.skillId);
    if (!skillDef) {
      return reject('skill_not_found', '존재하지 않는 스킬입니다.');
    }
    const floorNow = getCurrentFloorState(state);
    const enemyInSight = floorNow.enemies.some(
      /** 시야에 적이 있을 때 기술 교체를 막는다. */
      (e) => e.hp > 0 && Boolean(state.visible[e.pos.y]?.[e.pos.x]),
    );
    if (enemyInSight) {
      return reject(
        'cannot_rest_in_danger',
        '적이 시야에 있을 때는 스킬을 교체할 수 없습니다.',
      );
    }
    const targetSlotSkill = state.player.skills[action.slotIndex];
    if (targetSlotSkill && (state.player.cooldowns[targetSlotSkill] ?? 0) > 0) {
      return reject(
        'skill_on_cooldown',
        '재사용 대기 중인 스킬은 교체할 수 없습니다.',
      );
    }
    const existingIdx = state.player.skills.indexOf(action.skillId);
    if (existingIdx !== -1 && (state.player.cooldowns[action.skillId] ?? 0) > 0) {
      return reject(
        'skill_on_cooldown',
        '재사용 대기 중인 스킬은 슬롯을 이동할 수 없습니다.',
      );
    }
    const nextEquipped = [...state.player.skills];
    if (existingIdx !== -1) {
      if (action.slotIndex < nextEquipped.length) {
        const tmp = nextEquipped[action.slotIndex]!;
        nextEquipped[action.slotIndex] = action.skillId;
        nextEquipped[existingIdx] = tmp;
      } else {
        nextEquipped.splice(existingIdx, 1);
        nextEquipped.push(action.skillId);
      }
    } else if (action.slotIndex < nextEquipped.length) {
      nextEquipped[action.slotIndex] = action.skillId;
    } else {
      nextEquipped.push(action.skillId);
    }
    const equipEvent: GameEvent = {
      type: 'skill_equipped',
      skillId: action.skillId,
      skillName: skillDef.name,
      slotIndex: Math.min(action.slotIndex, nextEquipped.length - 1),
    };
    return {
      ok: true,
      state: {
        ...state,
        player: {
          ...state.player,
          skills: nextEquipped.slice(0, MAX_EQUIPPED_SKILLS),
        },
        eventLog: [...state.eventLog, equipEvent],
      },
      events: [equipEvent],
    };
  }

  const floor = getCurrentFloorState(state);
  const turnEvents: GameEvent[] = [];
  /** 대상 선택과 기술 비용은 유지한다. 장벽은 해당 대상의 피해·부가 효과·장비 발동만 한 번에 막는다. */
  function blocked(target: Actor) {
    if (impact?.barrierId !== target.id) return false;
    turnEvents.push(barrierBlock(target, 'player'));
    return true;
  }
  let rng: RngState = state.rng;
  let player = state.player;
  let enemies = [...floor.enemies];
  const groundItems = [...floor.groundItems];
  let encounters = [...floor.encounters];
  let relicCollected = state.relicCollected;
  let relicPos = floor.relicPos;
  let defeatedBossIds = state.defeatedBossIds;
  let pendingRewards = pendingMajorRewardsFromState(state);
  let rewardHistory = rewardHistoryFromState(state);
  let enhancedFinalChallenge = state.enhancedFinalChallenge;
  let deathCause: DeathCause | undefined;

  const playerStunned = isActorStunned(player, content);
  if (playerStunned && action.type !== 'wait') {
    return reject(
      'cannot_rest_in_danger',
      '기절 상태에서는 대기(Space/.)만 할 수 있습니다.',
    );
  }

  if (action.type === 'wait') {
    if (playerStunned) {
      turnEvents.push({
        type: 'actor_stunned',
        actorId: player.id,
        actorName: player.name,
      });
    } else {
      turnEvents.push({ type: 'waited', actorId: player.id });
    }
  } else if (action.type === 'rest_turn') {
    const enemyInSight = enemies.some(
      /** 생존한 적이 보이면 휴식 회복을 허용하지 않는다. */
      (e) => e.hp > 0 && Boolean(state.visible[e.pos.y]?.[e.pos.x]),
    );
    if (enemyInSight) {
      return reject(
        'cannot_rest_in_danger',
        '적이 보이는 상태에서는 휴식할 수 없습니다.',
      );
    }
    if (player.hp >= player.maxHp) {
      return reject('already_full_hp', '이미 체력이 가득 차 있습니다.');
    }
    const healed = Math.min(1, player.maxHp - player.hp);
    player = { ...player, hp: player.hp + healed };
    turnEvents.push({ type: 'rested', actorId: player.id, healed });
  } else if (action.type === 'use_exit' || action.type === 'descend') {
    const gateSealed = Boolean(
      floor.gateBossId &&
        enemies.some(/** 계단을 지키는 보스가 아직 살아 있는지 확인한다. */ (e) => e.hp > 0 && e.id === floor.gateBossId),
    );
    if (floor.map.exitPos && sameCoord(player.pos, floor.map.exitPos)) {
      if (gateSealed) {
        return reject(
          'gate_sealed',
          '구역 보스를 처치해야 최종 탈출 관문이 열립니다!',
        );
      }
      if (state.relicRequired && !relicCollected) {
        return reject(
          'objective_incomplete',
          `아직 [${state.relicName}]을(를) 회수하지 않았습니다! 유물을 먼저 찾아야 탈출할 수 있습니다.`,
        );
      }
      const reqSeals = content.scenarios.get(state.scenarioId)?.requiredSealsForVictory;
      const curSeals = state.collectedSeals?.length ?? 0;
      if (reqSeals !== undefined && curSeals < reqSeals) {
        return reject(
          'objective_incomplete',
          `탈출을 위해 인장 ${reqSeals}개가 필요합니다 (현재 ${curSeals}개).`,
        );
      }
      return { kind: 'victory' };
    }
    if (
      floor.map.stairsDownPos &&
      sameCoord(player.pos, floor.map.stairsDownPos)
    ) {
      if (gateSealed) {
        return reject(
          'gate_sealed',
          '구역 보스를 처치해야 다음 구역으로 내려가는 관문이 열립니다!',
        );
      }
      const nextFloor = state.floors[state.currentFloor];
      const destPos = nextFloor?.map.stairsUpPos ?? nextFloor?.map.startPos;
      if (!nextFloor || !destPos) {
        return reject('no_stairs', '아래층으로 이어진 계단이 없습니다.');
      }
      return transitionFloor(state, state.currentFloor + 1, destPos);
    }
    const portalHere = floor.portals?.find(/** 현재 위치에서 이용할 수 있는 관문을 찾는다. */ (p) => sameCoord(p.pos, player.pos));
    if (portalHere) {
      return applyPlayerAction(
        state,
        { type: 'travel_portal', portalId: portalHere.id, confirmOneWay: false },
        content,
      );
    }
    return reject(
      'not_on_exit',
      '내려가는 계단이나 탈출 계단 위에 있지 않습니다.',
    );
  } else if (action.type === 'travel_portal') {
    const scenario = content.scenarios.get(state.scenarioId);
    const graph = scenario?.graph;
    if (!graph) {
      return reject('invalid_command', '비선형 그래프 시나리오가 아닙니다.');
    }
    if (graph.clues && action.portalId.startsWith('return:')) {
      const route = safeReturns(state, graph).find(
        /** 발급된 안전 귀환 경로 중 요청한 경로를 찾는다. */
        r => r.id === action.portalId);
      const index = state.floors.findIndex(/** 귀환할 정착지를 기존 층 배열에서 찾는다. */ f => f.nodeId === route?.destination);
      const destination = state.floors[index];
      if (!route || !destination) return reject('no_stairs', '지정한 연결 통로를 찾을 수 없습니다.');
      return transitionFloor(state, index + 1, destination.map.startPos);
    }
    const portal = floor.portals?.find(/** 현재 층에 속하는 관문 명령인지 확인한다. */ (p) => p.id === action.portalId);
    if (!portal || graph.clues && !floor.explored[portal.pos.y]?.[portal.pos.x]) {
      return reject('no_stairs', '지정한 연결 통로를 찾을 수 없습니다.');
    }
    if (!floor.isHub && !sameCoord(player.pos, portal.pos)) {
      return reject('not_on_exit', '연결 통로 위에 서 있어야 이동할 수 있습니다.');
    }
    const gateSealed = Boolean(
      floor.gateBossId &&
        enemies.some(/** 관문 통과 전에 지정 보스의 생존을 검사한다. */ (e) => e.hp > 0 && e.id === floor.gateBossId),
    );
    if (gateSealed) {
      return reject('gate_sealed', '구역 보스를 처치해야 관문이 열립니다!');
    }
    const curSeals = state.collectedSeals ?? [];
    if (
      portal.requiredSealCount !== undefined &&
      curSeals.length < portal.requiredSealCount
    ) {
      return reject(
        'gate_sealed',
        `이 관문은 인장 ${portal.requiredSealCount}개가 필요합니다 (현재 ${curSeals.length}개).`,
      );
    }
    if (
      portal.requiredBossIds &&
      portal.requiredBossIds.some(
        /** 요구된 보스 중 처치 이력이 하나라도 누락됐는지 확인한다. */
        (b) => !defeatedBossIds.some(
          /** 정의 ID와 생성된 보스 개체 ID를 모두 처치 이력으로 인정한다. */
          (id) => id === b || id.endsWith(`-boss-${b}`)),
      )
    ) {
      return reject('gate_sealed', '선행 보스를 처치해야 관문이 열립니다!');
    }
    if (!portal.bidirectional && !action.confirmOneWay) {
      return reject(
        'confirmation_required',
        portal.oneWayWarning ??
          `[${portal.label}] 경로는 일방향입니다. 이동을 확정하려면 확인하세요.`,
      );
    }

    const existingIdx = state.floors.findIndex(
      /** 목적지에 이미 만든 층이 있으면 재생성하지 않고 재사용한다. */
      (f) => f.nodeId === portal.targetNodeId,
    );
    if (existingIdx !== -1) {
      const targetFloor = state.floors[existingIdx]!;
      const returnPortal = targetFloor.portals?.find(
        /** 재방문한 층에서 출발지로 돌아오는 관문을 찾는다. */
        (p) => p.targetNodeId === floor.nodeId,
      );
      const destPos = returnPortal?.pos ?? targetFloor.map.startPos;
      return transitionFloor(state, existingIdx + 1, destPos);
    }

    const targetNode = graph.nodes.find(
      /** 첫 방문 때 사용할 지형과 배치 정의를 목적지 ID로 조회한다. */
      (n) => n.id === portal.targetNodeId);
    if (!targetNode) {
      return reject('no_stairs', '목적지 노드를 찾을 수 없습니다.');
    }
    const nextCitadelStages = { ...(state.citadelStages ?? {}) };
    let lockedStage: number | undefined;
    if (targetNode.citadelId) {
      lockedStage =
        nextCitadelStages[targetNode.citadelId] ?? 1 + curSeals.length;
      nextCitadelStages[targetNode.citadelId] = lockedStage;
    }

    const encounterCounts = new Map<string, number>();
    for (const fl of state.floors) {
      for (const enc of fl.encounters) {
        encounterCounts.set(
          enc.defId,
          (encounterCounts.get(enc.defId) ?? 0) + 1,
        );
      }
    }

    const newFloor = buildGraphNodeFloor({
      seed: state.seed,
      content,
      scenario,
      node: targetNode,
      scopeItems: sharedDepth(state, targetNode.id, targetNode.depthLevel),
      classId: state.classId,
      citadelStage: lockedStage,
      encounterCounts,
    });
    const nextVisited = state.visitedNodeIds?.includes(targetNode.id)
      ? state.visitedNodeIds
      : [...(state.visitedNodeIds ?? []), targetNode.id];
    const extendedState: GameState = {
      ...state,
      citadelStages: nextCitadelStages,
      visitedNodeIds: nextVisited,
      floors: [...state.floors, newFloor],
    };
    const returnPortal = newFloor.portals?.find(
      /** 새 층에서 출발지로 연결된 도착 위치를 찾는다. */
      (p) => p.targetNodeId === floor.nodeId,
    );
    const destPos = returnPortal?.pos ?? newFloor.map.startPos;
    const transitioned = transitionFloor(
      extendedState,
      extendedState.floors.length,
      destPos,
    );
    if ('ok' in transitioned) return transitioned;
    return {
      ...transitioned,
      changes: {
        ...transitioned.changes,
        citadelStages: nextCitadelStages,
        visitedNodeIds: nextVisited,
        maxFloorReached: Math.max(
          transitioned.changes.maxFloorReached,
          nextVisited.length,
        ),
      },
    };
  } else if (action.type === 'ascend') {
    if (
      floor.map.stairsUpPos &&
      sameCoord(player.pos, floor.map.stairsUpPos) &&
      state.currentFloor > 1
    ) {
      const prevFloor = state.floors[state.currentFloor - 2];
      const destPos = prevFloor?.map.stairsDownPos ?? prevFloor?.map.startPos;
      if (!prevFloor || !destPos) {
        return reject('no_stairs', '위층으로 이어진 계단이 없습니다.');
      }
      return transitionFloor(state, state.currentFloor - 1, destPos);
    }
    return reject('no_stairs', '올라가는 계단 위에 있지 않습니다.');
  } else if (action.type === 'pickup') {
    if (relicPos && sameCoord(relicPos, player.pos) && !relicCollected) {
      relicCollected = true;
      relicPos = undefined;
      turnEvents.push({ type: 'relic_collected', relicName: state.relicName });
    } else {
      const idx = groundItems.findIndex(/** 현재 발밑의 첫 아이템을 줍기 대상으로 고른다. */ (g) => sameCoord(g.pos, player.pos));
      if (idx === -1) {
        return reject('no_item_here', '현재 위치에 주울 아이템이 없습니다.');
      }
      if (isInventoryFull(state, player)) {
        return reject('inventory_full', '가방이 가득 찼습니다.');
      }
      const picked = groundItems[idx]!;
      groundItems.splice(idx, 1);
      player = {
        ...player,
        inventory: [...player.inventory, picked.item],
      };
      turnEvents.push({
        type: 'item_picked_up',
        itemId: picked.item.id,
        itemName: picked.item.name,
      });
    }
  } else if (action.type === 'interact') {
    if (relicPos && sameCoord(relicPos, player.pos) && !relicCollected) {
      relicCollected = true;
      relicPos = undefined;
      turnEvents.push({ type: 'relic_collected', relicName: state.relicName });
    } else {
      const encIdx = encounters.findIndex(
        /** 이미 끝난 조우를 제외하고 발밑에서 선택할 조우를 찾는다. */
        (e) => !e.resolved && sameCoord(e.pos, player.pos),
      );
      if (encIdx === -1) {
        return reject(
          'no_encounter_here',
          '현재 위치에 상호작용할 대상이 없습니다.',
        );
      }
      const enc = encounters[encIdx]!;
      const encDef = content.encounters.get(enc.defId);
      if (!encDef) {
        return reject('invalid_command', '조우 정의를 찾을 수 없습니다.');
      }
      const choice = action.choiceId
        ? encDef.choices.find(/** 이번 조우가 제공하는 선택지인지 검사한다. */ (c) => c.id === action.choiceId)
        : encDef.choices[0];
      if (!choice) {
        return reject('invalid_command', '유효하지 않은 선택지입니다.');
      }
      if (content.scenarios.get(state.scenarioId)?.graph?.clues && !state.unlimitedInventory &&
        player.inventory.length + (choice.grantItemIds?.length ?? 0) > MAX_INVENTORY_SIZE) {
        return reject('inventory_full', '교환할 물품을 받을 공간이 부족합니다.');
      }
      if (choice.setEnhancedChallenge && !enemies.some(
        /** 강화 도전을 받으려면 현재 층에 살아 있는 보스가 필요하다. */
        enemy => enemy.isBoss && enemy.hp > 0)) {
        return reject('invalid_command', '이미 쓰러진 보스는 강화할 수 없습니다.');
      }
      const costError = encounterCostError(player, choice);
      if (costError) return reject('insufficient_resource', costError);

      player = {
        ...player,
        hp: player.hp - choice.hpCost,
        stamina: player.stamina - choice.staminaCost,
        attack: player.attack + (choice.attackBonus ?? 0),
      };

      if (choice.grantStatusId && choice.grantStatusDuration) {
        player = applyStatusToActor(
          player,
          choice.grantStatusId,
          choice.grantStatusDuration,
          turnEvents,
          {
            kind: 'encounter',
            encounterId: enc.id,
            encounterName: enc.name,
            choiceId: choice.id,
            choiceLabel: choice.label,
          },
        );
      }
      if (choice.inflictStatusId && choice.inflictStatusDuration) {
        player = applyStatusToActor(
          player,
          choice.inflictStatusId,
          choice.inflictStatusDuration,
          turnEvents,
          {
            kind: 'encounter',
            encounterId: enc.id,
            encounterName: enc.name,
            choiceId: choice.id,
            choiceLabel: choice.label,
          },
        );
      }
      for (const itemId of choice.grantItemIds ?? []) {
        const itemDef = content.items.get(itemId);
        if (itemDef && !isInventoryFull(state, player)) {
          const newItem = createBaseItemInstance(
            itemDef,
            `enc-${enc.id}-${itemId}-${state.turn}`,
          );
          player = {
            ...player,
            inventory: [...player.inventory, newItem],
          };
        }
      }
      const spawnedEnemyIds: string[] = [];
      if (choice.spawnEnemyIds && choice.spawnEnemyIds.length > 0) {
        const candidateTiles: Coord[] = [];
        for (let r = 1; r <= 4; r += 1) {
          for (let dy = -r; dy <= r; dy += 1) {
            for (let dx = -r; dx <= r; dx += 1) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const cx = player.pos.x + dx;
              const cy = player.pos.y + dy;
              const tile = floor.map.tiles[cy]?.[cx];
              if (!tile || tile === 'wall' || tile === 'stairs_down' || tile === 'stairs_up' || tile === 'stairs_exit') {
                continue;
              }
              const pos = { x: cx, y: cy };
              if (
                sameCoord(pos, player.pos) ||
                (floor.shop && sameCoord(pos, floor.shop.pos)) ||
                enemies.some(/** 조우로 적을 부를 때 이미 점유된 칸을 제외한다. */ (e) => sameCoord(e.pos, pos))
              ) {
                continue;
              }
              candidateTiles.push(pos);
            }
          }
        }
        // 퇴로 보존: 플레이어 인접 타일 중 최소 1개는 비워둠
        const adjacentWalkable = (
          [
            { x: 0, y: -1 },
            { x: 1, y: -1 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
            { x: -1, y: 1 },
            { x: -1, y: 0 },
            { x: -1, y: -1 },
          ] as const
        )
          .map(
            /** 퇴로 확인에 쓸 이웃의 상대 방향을 실제 위치로 바꾼다. */
            (delta) => ({ x: player.pos.x + delta.x, y: player.pos.y + delta.y }))
          .filter(/** 통과할 수 있고 적이 없는 인접 칸을 모은다. */ (c) => {
            const t = floor.map.tiles[c.y]?.[c.x];
            return (
              t !== undefined &&
              t !== 'wall' &&
              !enemies.some(/** 다른 적이 막은 칸은 퇴로로 세지 않는다. */ (e) => sameCoord(e.pos, c))
            );
          },
        );
        const reservedExit = adjacentWalkable[0];

        let spawnIdx = 0;
        for (const enemyDefId of choice.spawnEnemyIds) {
          const enemyDef = content.enemies.get(enemyDefId);
          if (!enemyDef) continue;
          const pos = candidateTiles.find(
            /** 빈 이웃이 하나뿐이면 그 칸을 피해 소환 위치를 정한다. */
            (c) =>
              (!reservedExit ||
                !sameCoord(c, reservedExit) ||
                adjacentWalkable.length > 1) &&
              !enemies.some(/** 이번 선택으로 먼저 소환한 적의 칸도 제외한다. */ (e) => sameCoord(e.pos, c)),
          );
          if (!pos) break;
          const enemyInstanceId = `enc-spawn-${enc.id}-${state.turn}-${spawnIdx}`;
          enemies = [
            ...enemies,
            {
              id: enemyInstanceId,
              kind: enemyDef.id,
              name: enemyDef.name,
              pos,
              hp: enemyDef.maxHp,
              maxHp: enemyDef.maxHp,
              stamina: 10,
              maxStamina: 10,
              mana: 10,
              maxMana: 10,
              attack: enemyDef.attack,
              defense: enemyDef.defense,
              fovRadius: enemyDef.fovRadius,
              level: Math.max(1, floor.depth),
              xp: 0,
              nextLevelXp: 0,
              xpValue: enemyDef.xpValue,
              tier: 'minion',
              rangedRange: enemyDef.rangedRange,
              rangedDamage: enemyDef.rangedDamage,
              inflictStatusId: enemyDef.inflictStatusId,
              inflictDuration: enemyDef.inflictDuration,
              skills: [],
              cooldowns: {},
              statuses: [],
              inventory: [],
              equippedWeapon: null,
              equippedArmor: null,
            },
          ];
          spawnedEnemyIds.push(enemyInstanceId);
          spawnIdx += 1;
        }
      }
      if (
        ((choice.rewardPoolIds?.length ?? 0) > 0 ||
          (choice.majorRewardOptions?.length ?? 0) > 0)
      ) {
        const rewardSelection = selectMajorRewardCandidates({
          rng,
          content,
          poolIds: choice.rewardPoolIds,
          majorRewardOptions: choice.majorRewardOptions,
          progressionStage: getEquipmentStage(floor),
          count: choice.rewardCount ?? 3,
          classId: state.classId,
          idPrefix: `enc-reward-${enc.id}-${state.turn}`,
          player,
          rewardHistory,
          source: 'encounter',
          repeatWeighting,
        });
        rng = rewardSelection.nextRng;
        if (rewardSelection.choices.length > 0) {
          const reward: PendingBossReward = {
            bossId: enc.id,
            bossName: enc.name,
            choices: rewardSelection.choices,
            ...(state.reforgeEnabled
              ? { shardAlternative: getRewardShardAlternative(rewardSelection.choices) }
              : {}),
          };
          const hadCurrent = pendingRewards.current !== undefined;
          pendingRewards = enqueueMajorReward(
            pendingRewards,
            reward,
            spawnedEnemyIds,
          );
          if (!hadCurrent && pendingRewards.current) {
            rewardHistory = recordMajorRewardOffer(rewardHistory, reward);
            turnEvents.push({
              type: 'boss_reward_offered',
              bossId: enc.id,
              bossName: enc.name,
            });
          }
        }
      }
      if (choice.setEnhancedChallenge) {
        enhancedFinalChallenge = true;
        enemies = enemies.map(/** 강화 도전 선택은 살아 있는 보스에게만 적용한다. */ (e) => {
          if (!e.isBoss || e.hp <= 0) return e;
          const boostedMax = Math.round(e.maxHp * 1.35);
          return {
            ...e,
            name: `[강화] ${e.name}`,
            maxHp: boostedMax,
            hp: Math.round(e.hp * 1.35),
            attack: e.attack + 2,
          };
        });
      }
      if (choice.xpReward > 0) {
        player = awardXp(player, choice.xpReward, turnEvents, content, state.classId);
      }

      encounters = encounters.map(/** 선택을 마친 조우에만 해결 여부와 시나리오별 결과를 남긴다. */ (e, idx) =>
        idx === encIdx ? { ...e, resolved: true,
          ...(content.scenarios.get(state.scenarioId)?.graph?.clues && { choiceId: choice.id }) } : e,
      );
      turnEvents.push({
        type: 'encounter_resolved',
        encounterId: enc.id,
        encounterName: enc.name,
        choiceId: choice.id,
        choiceLabel: choice.label,
      });
    }
  } else if (action.type === 'use_item') {
    const idx = player.inventory.findIndex(
      /** 사용하려는 물품이 가방에 실제로 있는지 조회한다. */
      (item) => item.id === action.itemId);
    if (idx === -1) {
      return reject('item_not_found', '가방에서 해당 아이템을 찾을 수 없습니다.');
    }
    const item = player.inventory[idx]!;
    if (item.kind !== 'consumable') {
      return reject('item_not_usable', '사용할 수 없는 아이템입니다.');
    }
    const healAmount = item.healAmount ?? 0;
    const manaAmount = item.manaAmount ?? 0;
    const nextHp = Math.min(player.maxHp, player.hp + healAmount);
    const actualHealed = nextHp - player.hp;
    const nextMana = Math.min(player.maxMana, player.mana + manaAmount);
    const nextStatuses = item.cleansesStatuses
      ? player.statuses.filter(
          /** 정화 효과는 중독과 화상만 제거한다. */
          (s) => s.statusId !== 'poisoned' && s.statusId !== 'burning',
        )
      : player.statuses;
    player = {
      ...player,
      hp: nextHp,
      mana: nextMana,
      statuses: nextStatuses,
      inventory: player.inventory.filter(/** 사용한 개체를 하나만 소모하고 나머지 물품은 보존한다. */ (i) => i.id !== item.id),
    };
    turnEvents.push({
      type: 'item_used',
      itemId: item.id,
      itemName: item.name,
      healed: actualHealed,
    });
  } else if (action.type === 'equip_item') {
    const idx = player.inventory.findIndex(
      /** 착용 명령에 쓰인 장비 ID를 실제 소지품과 맞춘다. */
      (item) => item.id === action.itemId);
    if (idx === -1) {
      return reject('item_not_found', '가방에서 해당 아이템을 찾을 수 없습니다.');
    }
    const item = player.inventory[idx]!;
    if (!isEquipmentItemInstance(item)) {
      return reject('item_not_equippable', '장착할 수 없는 아이템입니다.');
    }

    if (item.kind === 'armor' && player.equippedArmor?.buoyant && floor.map.ground?.[player.pos.y]?.[player.pos.x]?.crossing) {
      return reject('item_not_equippable', '안전한 발판에서 장화를 교체하세요.');
    }
    player = equipFromBag(player, item);
    turnEvents.push({
      type: 'item_equipped',
      itemId: item.id,
      itemName: item.name,
      slot: item.kind,
    });
  } else if (action.type === 'drop_item') {
    const idx = player.inventory.findIndex(/** 바닥에 놓을 개체를 가방에서 찾는다. */ (item) => item.id === action.itemId);
    if (idx === -1) {
      return reject('item_not_found', '가방에서 해당 아이템을 찾을 수 없습니다.');
    }
    const item = player.inventory[idx]!;
    player = {
      ...player,
      inventory: player.inventory.filter(/** 바닥으로 옮긴 물품을 가방에서 뺀다. */ (i) => i.id !== item.id),
    };
    groundItems.push({ item, pos: player.pos });
    turnEvents.push({
      type: 'item_dropped',
      itemId: item.id,
      itemName: item.name,
    });
  } else if (action.type === 'use_skill') {
    const skillDef = content.skills.get(action.skillId);
    if (!skillDef || !player.skills.includes(action.skillId)) {
      return reject('skill_not_found', '보유하지 않았거나 알 수 없는 스킬입니다.');
    }
    const cd = player.cooldowns[skillDef.id] ?? 0;
    if (cd > 0) {
      return reject(
        'skill_on_cooldown',
        `${skillDef.name} 재사용 대기 중입니다 (${cd}턴 남음).`,
      );
    }
    if (player.stamina < skillDef.cost.stamina) {
      return reject(
        'insufficient_resource',
        `스태미나가 부족합니다 (필요: ${skillDef.cost.stamina}).`,
      );
    }
    if (player.mana < skillDef.cost.mana) {
      return reject(
        'insufficient_resource',
        `마나가 부족합니다 (필요: ${skillDef.cost.mana}).`,
      );
    }

    let resolvedTargetIds: string[] = [];
    if (hits) resolvedTargetIds = [...hits];
    else if (skillDef.target !== 'self') {
      if (!action.target) {
        return reject('no_target', '스킬 대상을 지정해야 합니다.');
      }
      if (!inBounds(floor.map, action.target)) {
        return reject('out_of_bounds', '던전 경계 밖은 지정할 수 없습니다.');
      }
      const dist = chebyshevDistance(player.pos, action.target);
      if (dist === 0 || dist > skillDef.range) {
        return reject(
          'out_of_range',
          `사거리 밖입니다 (최대 사거리: ${skillDef.range}).`,
        );
      }
      if (floor.map.tiles[action.target.y]?.[action.target.x] === 'wall') {
        return reject('blocked_by_wall', '벽은 대상으로 지정할 수 없습니다.');
      }
      if (
        skillDef.requiresLos &&
        !hasLineOfSight(floor.map, player.pos, action.target)
      ) {
        return reject('no_line_of_sight', '시선이 가로막혀 있습니다.');
      }
      const allowEmpty = skillAllowsEmptyTile(skillDef);
      if (!allowEmpty) {
        const directEnemy = enemies.find(
          /** 단일 표적을 요구하는 기술은 지정한 칸의 생존 적을 확인한다. */
          (e) => e.hp > 0 && sameCoord(e.pos, action.target!),
        );
        if (!directEnemy) {
          return reject('no_target', '지정한 위치에 적이 없습니다.');
        }
      }
      const effectiveSkill = {
        ...skillDef,
        aoe: getEffectiveSkillAoe(skillDef.aoe, player.equippedWeapon),
      };
      const areaRes = resolveSkillAreaAndTargets({
        map: floor.map,
        playerPos: player.pos,
        skill: effectiveSkill,
        targetPos: action.target,
        enemies,
      });
      resolvedTargetIds = areaRes.targetEnemies.map(/** 지정 범위에 맞은 적을 판정 순서대로 ID로 고정한다. */ (e) => e.id);
    } else if (skillDef.aoe) {
      const candidatePool =
        skillDef.aoe.shape === 'visible_multi'
          ? enemies.filter(
            /** 시야 기반 다중 공격에는 시야 밖 적을 넣지 않는다. */
            (e) => e.hp > 0 && Boolean(state.visible[e.pos.y]?.[e.pos.x]))
          : enemies;
      const effectiveSkill = {
        ...skillDef,
        aoe: getEffectiveSkillAoe(skillDef.aoe, player.equippedWeapon),
      };
      const areaRes = resolveSkillAreaAndTargets({
        map: floor.map,
        playerPos: player.pos,
        skill: effectiveSkill,
        enemies: candidatePool,
      });
      resolvedTargetIds = areaRes.targetEnemies.map(
        /** 자동 범위 판정이 선택한 대상을 이후 피해 처리 순서로 보존한다. */
        (e) => e.id);
    }

    // 자원 및 쿨다운 차감 (대상 수와 무관하게 스킬당 정확히 1회)
    player = {
      ...player,
      stamina: player.stamina - skillDef.cost.stamina,
      mana: player.mana - skillDef.cost.mana,
      cooldowns: {
        ...player.cooldowns,
        // 클래식만 같은 턴에 즉시 한 틱을 차감한다.
        [skillDef.id]: skillDef.cooldown + (cooldownClock === 'classic' ? 1 : 0),
      },
    };
    turnEvents.push({
      type: 'skill_used',
      actorId: player.id,
      skillId: skillDef.id,
      skillName: skillDef.name,
      targetPos: action.target,
    });

    // 자가 회복 효과는 스킬당 1회 적용
    for (const effect of skillDef.effects) {
      if (effect.type === 'heal') {
        const nextHp = Math.min(player.maxHp, player.hp + effect.amount);
        player = { ...player, hp: nextHp };
      } else if (effect.type === 'apply_status' && skillDef.target === 'self' && !skillDef.aoe) {
        const roll = nextFloat(rng);
        rng = roll.next;
        if (roll.value <= effect.probability) {
          player = applyStatusToActor(
            player,
            effect.statusId,
            effect.duration,
            turnEvents,
            {
              kind: 'skill',
              skillId: skillDef.id,
              skillName: skillDef.name,
            },
          );
        }
      }
    }

    // 스냅샷된 대상 ID 순서대로 적별 효과 1회 적용 (넉백으로 신규 적 재선택 금지, 이미 사망한 적 스킵)
    for (const targetId of resolvedTargetIds) {
      const currentIdx = enemies.findIndex(
        /** 앞선 효과로 적 배열이 바뀌어도 생존 대상만 다시 찾는다. */
        (e) => e.id === targetId && e.hp > 0);
      const recipient = enemies[currentIdx];
      if (!recipient || blocked(recipient)) continue;

      for (const effect of skillDef.effects) {
        const target = enemies[currentIdx];
        if (!target || target.hp <= 0) break;

        if (effect.type === 'damage') {
          const distance = impact?.distances?.get(target.id);
          const dmg = computeCombatDamage({
            distance, scale: scale(target.id),
            attacker: player,
            defender: target,
            content,
            delivery: inferSkillDelivery(skillDef),
            damageType: effect.damageType,
            powerMultiplier: effect.powerMultiplier,
            flatDamage: effect.flatDamage,
            bonusVsStatusId: effect.bonusVsStatusId,
            bonusVsStatusMultiplier: effect.bonusVsStatusMultiplier,
          });
          const nextHp = Math.max(0, target.hp - dmg);
          enemies[currentIdx] = { ...target, hp: nextHp };
          turnEvents.push({
            type: 'attacked',
            attackerId: player.id,
            attackerName: player.name,
            targetId: target.id,
            targetName: target.name,
            damage: dmg,
            targetHpAfter: nextHp,
            isRanged: skillDef.target === 'ranged_enemy' || skillDef.aoe?.shape === 'visible_multi',
            ...attenuation(distance),
          });
        } else if (effect.type === 'apply_status') {
          const roll = nextFloat(rng);
          rng = roll.next;
          if (roll.value <= effect.probability) {
            enemies[currentIdx] = applyStatusToActor(
              target,
              effect.statusId,
              effect.duration,
              turnEvents,
              {
                kind: 'skill',
                skillId: skillDef.id,
                skillName: skillDef.name,
              },
            );
          }
        } else if (effect.type === 'knockback') {
          const blocked = [
            player.pos,
            ...enemies
              .filter(/** 밀려나는 대상 자신과 사망자는 충돌 검사에서 뺀다. */ (e) => e.id !== target.id && e.hp > 0)
              .map(/** 밀치기를 막는 다른 적의 위치를 전달한다. */ (e) => e.pos),
          ];
          const kbOrigin =
            skillDef.aoe?.shape === 'burst' && action.target && !sameCoord(action.target, target.pos)
              ? action.target
              : player.pos;
          enemies[currentIdx] = resolveKnockback(
            kbOrigin,
            target,
            effect.distance,
            floor,
            blocked,
            turnEvents,
            impact?.canPush,
          );
        }
      }

      const finalTarget = enemies[currentIdx];
      if (finalTarget && finalTarget.hp <= 0) {
        const killRes = resolveEnemyKill({
          dead: finalTarget,
          player,
          enemies,
          groundItems,
          rng,
          defeatedBossIds,
          pendingRewards,
          rewardHistory,
          content,
          state,
          repeatWeighting,
          turnEvents,
        });
        player = killRes.player;
        enemies = killRes.enemies;
        rng = killRes.rng;
        defeatedBossIds = killRes.defeatedBossIds;
        pendingRewards = killRes.pendingRewards;
        rewardHistory = killRes.rewardHistory;
      }
    }
  } else if (action.type === 'shoot') {
    const shootTargetIds = hits ? [...hits] : [];
    if (!hits) {
      const check = validateShootTarget(player, floor, action.target);
      if (!check.ok) {
        return reject(check.reason, check.message);
      }
      const pierceCount = player.equippedWeapon?.shootPierceCount ?? 0;
      const first = enemies[check.enemyIndex];
      if (!first) return reject('no_target', '사격 대상이 없습니다.');
      shootTargetIds.push(first.id);
      if (pierceCount > 0) {
        const shootRange = getPlayerShootRange(player);
        const dx = action.target.x - player.pos.x;
        const dy = action.target.y - player.pos.y;
        const maxD = Math.max(Math.abs(dx), Math.abs(dy), 1);
        const rayEnd: Coord = {
          x: player.pos.x + Math.round((dx / maxD) * shootRange),
          y: player.pos.y + Math.round((dy / maxD) * shootRange),
        };
        const line = getLineCoords(player.pos, rayEnd);
        for (const coord of line) {
          if (sameCoord(coord, player.pos)) continue;
          if (chebyshevDistance(player.pos, coord) > shootRange) break;
          const tile = floor.map.tiles[coord.y]?.[coord.x];
          if (!tile || tile === 'wall') break;
          const hitEnemy = enemies.find(
            /** 사격선 위의 현재 칸에 맞을 생존 적을 찾는다. */
            (e) => e.hp > 0 && sameCoord(e.pos, coord),
          );
          if (hitEnemy && !shootTargetIds.includes(hitEnemy.id)) {
            shootTargetIds.push(hitEnemy.id);
            if (shootTargetIds.length >= 1 + pierceCount) break;
          }
        }
      }
    }

    for (const targetId of shootTargetIds) {
      const enemyIdx = enemies.findIndex(
        /** 관통 타격마다 최신 적 배열에서 대상을 다시 조회한다. */
        (e) => e.id === targetId && e.hp > 0);
      const target = enemies[enemyIdx];
      if (!target || blocked(target)) continue;
      const distance = impact?.distances?.get(target.id);
      const damage = computeCombatDamage({
        distance, scale: scale(target.id),
        attacker: player,
        defender: target,
        content,
        delivery: 'ranged',
        damageType: 'physical',
        powerMultiplier: 1,
      });
      const nextHp = Math.max(0, target.hp - damage);
      enemies[enemyIdx] = { ...target, hp: nextHp };
      turnEvents.push({
        type: 'attacked',
        attackerId: player.id,
        attackerName: player.name,
        targetId: target.id,
        targetName: target.name,
        damage,
        targetHpAfter: nextHp,
        isRanged: true,
        ...attenuation(distance),
      });
      if (nextHp <= 0) {
        const killRes = resolveEnemyKill({
          dead: enemies[enemyIdx]!,
          player,
          enemies,
          groundItems,
          rng,
          defeatedBossIds,
          pendingRewards,
          rewardHistory,
          content,
          state,
          repeatWeighting,
          turnEvents,
        });
        player = killRes.player;
        enemies = killRes.enemies;
        rng = killRes.rng;
        defeatedBossIds = killRes.defeatedBossIds;
        pendingRewards = killRes.pendingRewards;
        rewardHistory = killRes.rewardHistory;
      } else {
        const hitRes = applyEquippedWeaponOnHit(player, enemies[enemyIdx]!, rng, turnEvents);
        enemies[enemyIdx] = hitRes.target;
        rng = hitRes.rng;
      }
    }
  } else if (action.type === 'move' || action.type === 'melee_hit') {
    const dest = action.type === 'melee_hit' ? enemies.find(
      /** 외부 근접 판정의 첫 표적이 살아 있으면 그 위치를 공격 지점으로 쓴다. */
      e => e.id === hits?.[0] && e.hp > 0)?.pos : offsetCoord(player.pos, action.dir);
    if (!dest) return reject('no_target', '공격 대상이 없습니다.');
    if (!inBounds(floor.map, dest)) {
      return reject('out_of_bounds', '던전 경계 밖으로 이동할 수 없습니다.');
    }
    const destTile = floor.map.tiles[dest.y]?.[dest.x];
    if (!destTile || destTile === 'wall') {
      return reject('blocked_by_wall', '벽으로 가로막혀 있습니다.');
    }

    const occupant = enemies.find(/** 이동 목적지에 적이 있으면 근접 공격으로 전환한다. */ e => e.hp > 0 && sameCoord(e.pos, dest));
    // 공간 엔진이 정한 순서를 지킨다. 처치 때 배열이 줄어드므로 매번 ID로 다시 찾는다.
    const meleeIds = action.type === 'melee_hit' ? hits ?? [] : occupant ? [occupant.id] : [];
    for (const id of meleeIds) {
      const targetIndex = enemies.findIndex(
        /** 먼저 처치한 적 때문에 순서가 바뀌어도 ID로 다음 표적을 찾는다. */
        e => e.id === id && e.hp > 0);
      const target = enemies[targetIndex];
      if (!target || blocked(target)) continue;
      const damage = Math.max(1, Math.round(computeDamage(player, target, content) * (scale(target.id) ?? 1)));
      const nextHp = Math.max(0, target.hp - damage);
      enemies[targetIndex] = { ...target, hp: nextHp };
      turnEvents.push({
        type: 'attacked',
        attackerId: player.id,
        attackerName: player.name,
        targetId: target.id,
        targetName: target.name,
        damage,
        targetHpAfter: nextHp,
      });

      if (nextHp <= 0) {
        const killRes = resolveEnemyKill({
          dead: { ...target, hp: nextHp },
          player,
          enemies,
          groundItems,
          rng,
          defeatedBossIds,
          pendingRewards,
          rewardHistory,
          content,
          state,
          repeatWeighting,
          turnEvents,
        });
        player = killRes.player;
        enemies = killRes.enemies;
        rng = killRes.rng;
        defeatedBossIds = killRes.defeatedBossIds;
        pendingRewards = killRes.pendingRewards;
        rewardHistory = killRes.rewardHistory;
      } else {
        const hitRes = applyEquippedWeaponOnHit(player, { ...target, hp: nextHp }, rng, turnEvents);
        enemies[targetIndex] = hitRes.target;
        rng = hitRes.rng;

        // 고유 무기 근접 부가 타격 (재귀 금지, 추가 비용/턴 없음, 처치 시 즉시 중단)
        const extraHits = player.equippedWeapon?.extraMeleeHit ?? 0;
        for (let h = 0; h < extraHits; h += 1) {
          const curIdx = enemies.findIndex(
            /** 추가 타격 전에 원래 표적이 아직 살아 있는지 확인한다. */
            (e) => e.id === target.id && e.hp > 0);
          if (curIdx === -1) break;
          const curTarget = enemies[curIdx]!;
          const bonusDamage = computeDamage(player, curTarget, content);
          const bonusNextHp = Math.max(0, curTarget.hp - bonusDamage);
          enemies[curIdx] = { ...curTarget, hp: bonusNextHp };
          turnEvents.push({
            type: 'attacked',
            attackerId: player.id,
            attackerName: player.name,
            targetId: curTarget.id,
            targetName: curTarget.name,
            damage: bonusDamage,
            targetHpAfter: bonusNextHp,
          });
          if (bonusNextHp <= 0) {
            const killRes = resolveEnemyKill({
              dead: enemies[curIdx]!,
              player,
              enemies,
              groundItems,
              rng,
              defeatedBossIds,
              pendingRewards,
              rewardHistory,
              content,
              state,
              repeatWeighting,
              turnEvents,
            });
            player = killRes.player;
            enemies = killRes.enemies;
            rng = killRes.rng;
            defeatedBossIds = killRes.defeatedBossIds;
            pendingRewards = killRes.pendingRewards;
            rewardHistory = killRes.rewardHistory;
            break;
          }
          const bonusHitRes = applyEquippedWeaponOnHit(
            player,
            enemies[curIdx]!,
            rng,
            turnEvents,
          );
          enemies[curIdx] = bonusHitRes.target;
          rng = bonusHitRes.rng;
        }
      }
    }
    if (!meleeIds.length) {
      const from = player.pos;
      player = { ...player, pos: dest };
      turnEvents.push({
        type: 'moved',
        actorId: player.id,
        from,
        to: dest,
      });
      const terrainOutcome = applyTerrainEffectDetailed(
        player,
        player.equippedArmor?.buoyant && floor.map.ground?.[dest.y]?.[dest.x]?.crossing ? 'floor' : destTile,
        turnEvents,
      );
      player = terrainOutcome.actor;
      if (terrainOutcome.lethalCause && !deathCause) {
        deathCause = terrainOutcome.lethalCause;
      }
    }
  } else {
    return reject('invalid_command', '알 수 없는 명령입니다.');
  }

  return {
    kind: 'turn',
    player,
    floor: { ...floor, enemies, groundItems, encounters, relicPos },
    rng,
    relicCollected,
    enhancedFinalChallenge,
    defeatedBossIds,
    pendingRewards,
    rewardHistory,
    events: turnEvents,
    deathCause,
  };
}

/**
 * 적 행동의 결과를 현재 층에 반영하고 보상·인장을 정리한다. `state`는 최신 층과
 * 시야를, `current`는 적 행동 뒤의 권위 결과를 담는다. 새 사건만 반환하며 입력과
 * 사건 로그를 수정하지 않는다. 리스폰 시계 및 사건 로그 기록은 호출자의 책임이다.
 */
export function settleEnemyConsequences(
  state: GameState,
  current: EnemyTurnState,
): { readonly state: GameState; readonly events: readonly GameEvent[] } {
  const enemies = current.enemies.filter(/** 적 행동의 결과를 확정할 때 생존 개체만 층에 남긴다. */ (enemy) => enemy.hp > 0);
  const floor: FloorState = {
    ...getCurrentFloorState(state),
    enemies,
    groundItems: current.groundItems,
  };
  const floors = replaceCurrentFloor(state, floor);
  const events: GameEvent[] = [];
  const promotion = promoteAvailableMajorReward(
    current.pendingRewards,
    floors,
    current.rewardHistory,
    events,
  );
  let collectedSeals = state.collectedSeals;
  if (
    floor.grantsSealId &&
    // 퇴각이 허용된 성소도 군주를 격파해야 인장을 준다.
    (floor.gateBossId ? current.defeatedBossIds.includes(floor.gateBossId) : !enemies.some(isBossActor)) &&
    collectedSeals &&
    !collectedSeals.includes(floor.grantsSealId)
  ) {
    collectedSeals = [...collectedSeals, floor.grantsSealId];
    events.push({ type: 'relic_collected', relicName: `인장: ${floor.grantsSealId}` });
  }
  const observedBoss = current.status === 'defeat'
    ? findObservedBoss(enemies, state.visible)
    : undefined;
  return {
    state: {
      ...state,
      rng: current.rng,
      player: current.player,
      status: current.status,
      defeatedBossIds: current.defeatedBossIds,
      collectedSeals,
      ...pendingMajorRewardFields(promotion.pending),
      rewardHistory: promotion.rewardHistory,
      deathCause: current.deathCause,
      observedBoss,
      floors,
    },
    events,
  };
}

/**
 * 클래식 실행기: 플레이어 행동을 적용한 후 틱·적 순회·후처리를 수행한다.
 * 거부는 턴이나 RNG를 소비하지 않는다.
 */
export function stepGame(
  state: GameState,
  action: GameAction,
  content: ContentPack,
  repeatWeighting: MajorRewardRepeatWeighting = 'normal',
): GameStepResult {
  const applied = applyPlayerAction(state, action, content, repeatWeighting);
  if ('ok' in applied) return applied;
  if (applied.kind === 'victory') {
    const nextTurn = state.turn + 1;
    const events: GameEvent[] = [{ type: 'victory_escaped', turn: nextTurn }];
    return {
      ok: true,
      state: {
        ...state,
        turn: nextTurn,
        status: 'victory',
        eventLog: [...state.eventLog, ...events],
      },
      events,
    };
  }
  if (applied.kind === 'floor_transition') {
    return {
      ok: true,
      state: {
        ...state,
        ...applied.changes,
        turn: state.turn + 1,
        eventLog: [...state.eventLog, ...applied.events],
      },
      events: applied.events,
    };
  }
  const { floor, rng, relicCollected, defeatedBossIds, rewardHistory,
    enhancedFinalChallenge, pendingRewards } = applied;
  const { enemies, groundItems, encounters, relicPos } = floor;
  const turnEvents = [...applied.events];
  let player = applied.player;
  let deathCause = applied.deathCause;

  // 플레이어 상태 이상 틱 및 자원/쿨다운 갱신
  const statusOutcome = tickPlayerTurn(player, content);
  player = statusOutcome.actor;
  turnEvents.push(...statusOutcome.events);
  if (statusOutcome.lethalCause && !deathCause) {
    deathCause = statusOutcome.lethalCause;
  }

  const nextTurn = state.turn + 1;
  if (player.hp <= 0) {
    const deathVisible = computeFov(floor.map, player.pos, player.fovRadius);
    const observedBoss = findObservedBoss(enemies, deathVisible);
    turnEvents.push({
      type: 'actor_died',
      actorId: player.id,
      actorName: player.name,
      byActorId:
        deathCause?.kind === 'status_effect'
          ? 'status'
          : deathCause?.kind === 'terrain'
            ? 'terrain'
            : 'hazard',
    });
    turnEvents.push({ type: 'defeat_slain', turn: nextTurn });
    const updatedFloor: FloorState = {
      ...floor,
      enemies,
      groundItems,
      encounters,
      relicPos,
    };
    return {
      ok: true,
      state: {
        ...state,
        rng,
        turn: nextTurn,
        status: 'defeat',
        defeatedBossIds,
        ...pendingMajorRewardFields(pendingRewards),
        rewardHistory,
        deathCause: deathCause ?? { kind: 'unknown' },
        observedBoss,
        player,
        floors: replaceCurrentFloor(state, updatedFloor),
        eventLog: [...state.eventLog, ...turnEvents],
      },
      events: turnEvents,
    };
  }

  const visible = computeFov(floor.map, player.pos, player.fovRadius);
  const explored = mergeExplored(floor.explored, visible);

  const updatedFloor: FloorState = {
    ...floor,
    enemies,
    groundItems,
    encounters,
    relicPos,
    explored,
  };

  const intermediateState: GameState = {
    ...state,
    rng,
    turn: nextTurn,
    relicCollected,
    defeatedBossIds,
    ...pendingMajorRewardFields(pendingRewards),
    rewardHistory,
    player,
    visible,
    floors: replaceCurrentFloor(state, updatedFloor),
  };

  const enemyOutcome = runEnemyTurns(
    intermediateState,
    content,
    turnEvents,
    repeatWeighting,
  );

  const respawned = maybeRespawnMinions(
    {
      ...updatedFloor,
      enemies: enemyOutcome.enemies,
      groundItems: enemyOutcome.groundItems,
    },
    enemyOutcome.player,
    visible,
    state.scenarioId,
    content,
    enemyOutcome.rng,
    enemyOutcome.status,
  );

  const settlementState: GameState = {
    ...intermediateState,
    enhancedFinalChallenge,
    floors: replaceCurrentFloor(intermediateState, respawned.floor),
  };
  const settled = settleEnemyConsequences(settlementState, {
    ...enemyOutcome,
    enemies: respawned.floor.enemies,
    rng: respawned.rng,
  });
  turnEvents.push(...settled.events);
  return {
    ok: true,
    state: { ...settled.state, eventLog: [...state.eventLog, ...turnEvents] },
    events: turnEvents,
  };
}
