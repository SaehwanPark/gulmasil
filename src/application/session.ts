import { supportsMode } from './scenarioAccess.ts';
import type { Ground } from '../engine/elevation.ts';
import { groundWaypoint } from './ground.ts';
import { z } from 'zod';
import type {
  ContentPack,
  EncounterChoiceDefinition,
  SkillAoe,
  SkillDefinition,
} from '../content/schema.ts';
import {
  buildRunRecord,
  canPlayerShoot,
  chebyshevDistance,
  createNewRun,
  deserializeSave,
  DIRECTION_DELTAS,
  directionBetween,
  DIRECTIONS,
  effectiveAttack,
  effectiveDefense,
  effectiveFireResist,
  effectiveMeleePower,
  effectivePoisonResist,
  effectiveRangedPower,
  effectiveSpellPower,
  effectiveStats,
  encounterCostError,
  findPath,
  getCurrentFloorState,
  getEffectiveSkillAoe,
  getPlayerShootRange,
  hasLineOfSight,
  inBounds,
  isEquipmentItemInstance,
  isPlayerTrailEvent,
  MAX_INVENTORY_SIZE,
  offsetCoord,
  previewEquipmentChange,
  recentPlayerTrailEvents,
  resolveSkillAreaAndTargets,
  sameCoord,
  serializeSave,
  stepGame,
  validateShootTarget,
  type Actor,
  type ActorStats,
  type BiomeKind,
  type Coord,
  type DeathCause,
  type EquipmentChangePreview,
  type EquipmentItemInstance,
  type FloorEncounter,
  type FloorForge,
  type FloorPortal,
  type FloorShop,
  type GameAction,
  type GameEvent,
  type GameRejection,
  type GameState,
  type GameStatus,
  type GroundItem,
  type ItemInstance,
  type MajorRewardRepeatWeighting,
  type ObservedBossSnapshot,
  type PendingBossReward,
  type RunRecord,
  type TelegraphIntent,
  type TileKind,
} from '../engine/index.ts';

/** 관찰 가능한 타일 (미탐색 타일은 'unknown'으로 마스킹됨) */
export type ObservedTile = TileKind | 'unknown';

/** 플레이어에게 허용된 행동 요약 */
export interface LegalActionSummary {
  readonly action: GameAction;
  readonly kind:
    | 'move'
    | 'attack'
    | 'shoot'
    | 'wait'
    | 'rest_turn'
    | 'use_exit'
    | 'descend'
    | 'ascend'
    | 'pickup'
    | 'use_item'
    | 'equip_item'
    | 'drop_item'
    | 'salvage_item'
    | 'use_skill'
    | 'learn_skill'
    | 'equip_skill'
    | 'claim_boss_reward'
    | 'claim_boss_reward_shards'
    | 'craft_forge_item'
    | 'buy_item'
    | 'sell_item'
    | 'travel_portal'
    | 'interact';
  readonly label?: string;
}

export interface ObservedBossHud {
  readonly id: string;
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly phase: number;
  readonly statuses: readonly string[];
  readonly telegraph?: TelegraphIntent | undefined;
}

export interface ObservedTelegraph {
  readonly actorId: string;
  readonly actorName: string;
  readonly targetPos: Coord;
  readonly radius: number;
  readonly damage: number;
  readonly label: string;
}

export interface ObservedSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly target: SkillDefinition['target'];
  readonly aoe?: SkillAoe | undefined;
  readonly range: number;
  readonly staminaCost: number;
  readonly manaCost: number;
  readonly cooldownRemaining: number;
  readonly usableNow: boolean;
}

/**
 * 플레이어와 동등한 관찰(Observation) 객체.
 */
export interface PlayerObservation {
  readonly ground?: Ground;
  readonly runId: string;
  readonly version: string;
  readonly contentVersion: string;
  readonly seed: string;
  readonly turn: number;
  readonly status: GameStatus;
  readonly classId: string;
  readonly className: string;
  readonly biome: BiomeKind;
  readonly zoneId?: string | undefined;
  readonly zoneName?: string | undefined;
  readonly gateSealed: boolean;
  readonly scenarioId: string;
  readonly scenarioName: string;
  readonly relicRequired: boolean;
  readonly relicCollected: boolean;
  readonly relicName: string;
  readonly currentFloor: number;
  readonly maxFloorReached: number;
  readonly totalFloors: number;
  readonly defeatedBossIds: readonly string[];
  readonly deathCause?: DeathCause | undefined;
  readonly observedBoss?: ObservedBossSnapshot | undefined;
  readonly runSummary: RunRecord | null;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly tiles: readonly (readonly ObservedTile[])[];
  readonly visible: readonly (readonly boolean[])[];
  readonly player: Actor;
  readonly stats: ActorStats;
  readonly equipmentPreviews: readonly EquipmentChangePreview[];
  readonly effectiveAttack: number;
  readonly effectiveMeleePower: number;
  readonly effectiveRangedPower: number;
  readonly effectiveSpellPower: number;
  readonly effectiveDefense: number;
  readonly effectiveFireResist: number;
  readonly effectivePoisonResist: number;
  readonly canShoot: boolean;
  readonly shootRange: number;
  readonly skills: readonly ObservedSkill[];
  readonly learnedSkills: readonly ObservedSkill[];
  readonly pendingSkillChoices: readonly {
    readonly level: number;
    readonly choices: readonly ObservedSkill[];
  }[];
  readonly canSwapSkills: boolean;
  readonly visibleEnemies: readonly Actor[];
  readonly visibleBoss: ObservedBossHud | null;
  readonly visibleTelegraphs: readonly ObservedTelegraph[];
  readonly pendingBossReward: PendingBossReward | null;
  readonly reforgeEnabled: boolean;
  readonly reforgeShards: number | null;
  readonly visibleForge: Pick<FloorForge, 'id' | 'pos'> | null;
  readonly forgeHere: FloorForge | null;
  readonly visibleGroundItems: readonly GroundItem[];
  readonly visibleEncounters: readonly FloorEncounter[];
  readonly visiblePortals: readonly FloorPortal[];
  readonly portalHere: FloorPortal | null;
  readonly currentNodeId: string | null;
  readonly isHub: boolean;
  readonly collectedSeals: readonly string[];
  readonly visitedNodeIds: readonly string[];
  readonly visibleShop: FloorShop | null;
  readonly visibleRelicPos: Coord | null;
  readonly itemsHere: readonly ItemInstance[];
  readonly unlimitedInventory: boolean;
  readonly relicHere: boolean;
  readonly encounterHere: FloorEncounter | null;
  readonly shopHere: FloorShop | null;
  readonly gold: number;
  readonly encounterChoicesHere: readonly EncounterChoiceDefinition[];
  readonly onExit: boolean;
  readonly onStairs: 'down' | 'up' | 'exit' | null;
  readonly recentEvents: readonly GameEvent[];
  readonly legalActions: readonly LegalActionSummary[];
}

export type SessionActionResult =
  | {
      readonly ok: true;
      readonly observation: PlayerObservation;
      readonly events: readonly GameEvent[];
    }
  | (GameRejection & { readonly observation: PlayerObservation });

export type MultiStepStopReason =
  | 'arrived'
  | 'new_threat_spotted'
  | 'took_damage'
  | 'encounter_spotted'
  | 'shop_spotted'
  | 'forge_spotted'
  | 'healed_full'
  | 'fully_explored'
  | 'game_over'
  | 'unreachable'
  | 'rejected'
  | 'step_limit';

export interface MultiStepResult {
  readonly stepsTaken: number;
  readonly stoppedReason: MultiStepStopReason;
  readonly events: readonly GameEvent[];
  readonly observation: PlayerObservation;
}

export type AutoActionIntent =
  | {
      readonly kind: 'step_towards';
      readonly target: Coord;
      readonly maxSteps: number;
    }
  | { readonly kind: 'auto_explore'; readonly maxSteps: number }
  | { readonly kind: 'rest'; readonly maxSteps: number };

export interface AutoActionCursor {
  readonly intent: AutoActionIntent;
  readonly stepsTaken: number;
  /** Keeps a previously seen pickup target while a safe route temporarily leaves current FOV. */
  readonly pickupTarget?: Coord;
}

export type AutoStepOutcome =
  | {
      readonly done: false;
      readonly cursor: AutoActionCursor;
      readonly events: readonly GameEvent[];
      readonly observation: PlayerObservation;
    }
  | {
      readonly done: true;
      readonly stepsTaken: number;
      readonly stoppedReason: MultiStepStopReason;
      readonly events: readonly GameEvent[];
      readonly observation: PlayerObservation;
    };

/** 경계 입력 검증용 Zod 스키마 */
export const GameActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move'),
    dir: z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']),
  }),
  z.object({
    type: z.literal('shoot'),
    target: z.object({ x: z.number().int(), y: z.number().int() }),
  }),
  z.object({ type: z.literal('wait') }),
  z.object({ type: z.literal('rest_turn') }),
  z.object({ type: z.literal('use_exit') }),
  z.object({ type: z.literal('descend') }),
  z.object({ type: z.literal('ascend') }),
  z.object({ type: z.literal('pickup') }),
  z.object({ type: z.literal('use_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('equip_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('drop_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('salvage_item'), itemId: z.string().min(1) }),
  z.object({
    type: z.literal('use_skill'),
    skillId: z.string().min(1),
    target: z
      .object({ x: z.number().int(), y: z.number().int() })
      .optional(),
  }),
  z.object({
    type: z.literal('interact'),
    choiceId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('learn_skill'),
    skillId: z.string().min(1),
  }),
  z.object({
    type: z.literal('equip_skill'),
    skillId: z.string().min(1),
    slotIndex: z.number().int().min(0),
  }),
  z.object({
    type: z.literal('claim_boss_reward'),
    itemId: z.string().min(1),
  }),
  z.object({ type: z.literal('claim_boss_reward_shards') }),
  z.object({
    type: z.literal('craft_forge_item'),
    forgeId: z.string().min(1),
    tier: z.enum(['magic', 'rare', 'unique']),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal('buy_item'),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal('sell_item'),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal('set_rules'),
    unlimitedInventory: z.boolean(),
  }),
  z.object({
    type: z.literal('travel_portal'),
    portalId: z.string().min(1),
    confirmOneWay: z.boolean().optional(),
  }),
  z.object({ type: z.literal('abandon') }),
]);

/** 게임 상태를 플레이어 관찰 객체로 투영합니다 (숨겨진 정보 차단). */
export function projectObservation(
  state: GameState,
  content: ContentPack,
  recentEventLimit = 14,
  movement: Movement = 'grid',
): PlayerObservation {
  const floor = getCurrentFloorState(state);
  // 미탐색 행이 많은 큰 전장에서는 값과 표면을 읽지 않고 같은 크기의 가림 행만 만든다.
  const tiles: ObservedTile[][] = floor.map.tiles.map(/** 탐색 기록이 전혀 없는 행은 지형을 읽어 공개하지 않는다. */ (row, y) => {
    const explored = floor.explored[y];
    if (!explored?.includes(true)) return Array<ObservedTile>(row.length).fill('unknown');
    return row.map(/** 방문한 칸만 원래 타일을 보이고 나머지는 미확인으로 표시한다. */ (tile, x) => explored[x] ? tile : 'unknown');
  });

  const visibleEnemies = floor.enemies.filter(
    /** 현재 시야의 생존 개체만 적 목록에 넣는다. */
    (enemy) =>
      enemy.hp > 0 && Boolean(state.visible[enemy.pos.y]?.[enemy.pos.x]),
  );

  const visibleGroundItems = floor.groundItems.filter(/** 한 번 발견한 바닥 물품은 탐색 기억에도 남긴다. */ (g) =>
    Boolean(floor.explored[g.pos.y]?.[g.pos.x]),
  );

  const visibleEncounters = floor.encounters.filter(
    /** 알려진 칸의 미해결 조우만 선택 가능한 관찰에 포함한다. */
    (enc) => !enc.resolved && Boolean(floor.explored[enc.pos.y]?.[enc.pos.x]),
  );

  const visiblePortals = (floor.portals ?? []).filter(
    /** 거점에서는 모든 관문을 안내하고 다른 지역은 탐색한 관문만 공개한다. */
    (p) => Boolean(floor.isHub) || Boolean(floor.explored[p.pos.y]?.[p.pos.x]),
  );

  const portalHere =
    visiblePortals.find(/** 플레이어 발밑에서 통과할 수 있는 관문을 식별한다. */ (p) => sameCoord(p.pos, state.player.pos)) ?? null;

  const visibleShop =
    floor.shop && Boolean(floor.explored[floor.shop.pos.y]?.[floor.shop.pos.x])
      ? floor.shop
      : null;

  const shopHere =
    visibleShop && sameCoord(visibleShop.pos, state.player.pos)
      ? visibleShop
      : null;

  const visibleForge =
    state.reforgeEnabled &&
    floor.forge &&
    Boolean(floor.explored[floor.forge.pos.y]?.[floor.forge.pos.x])
      ? { id: floor.forge.id, pos: floor.forge.pos }
      : null;
  const forgeHere =
    visibleForge && floor.forge && sameCoord(floor.forge.pos, state.player.pos)
      ? floor.forge
      : null;

  const visibleRelicPos =
    floor.relicPos &&
    !state.relicCollected &&
    Boolean(floor.explored[floor.relicPos.y]?.[floor.relicPos.x])
      ? floor.relicPos
      : null;

  const relicHere = Boolean(
    visibleRelicPos && sameCoord(visibleRelicPos, state.player.pos),
  );

  const encounterHere =
    visibleEncounters.find(/** 현재 위치에서 제공할 조우 선택지를 찾는다. */ (e) => sameCoord(e.pos, state.player.pos)) ?? null;

  const encounterChoicesHere = encounterHere
    ? (content.encounters.get(encounterHere.defId)?.choices ?? [])
    : [];

  const itemsHere = visibleGroundItems
    .filter(/** 현재 칸에서 바로 주울 수 있는 물품만 추린다. */ (g) => sameCoord(g.pos, state.player.pos))
    .map(/** 발밑 목록에 중복 위치 정보 없이 개체를 제공한다. */ (g) => g.item);

  const currentTile = tiles[state.player.pos.y]?.[state.player.pos.x];
  const onStairs: PlayerObservation['onStairs'] =
    currentTile === 'stairs_exit'
      ? 'exit'
      : currentTile === 'stairs_down'
        ? 'down'
        : currentTile === 'stairs_up'
          ? 'up'
          : null;

  const onExit = onStairs === 'exit';
  const ground = floor.map.ground?.map(/** 전혀 탐색하지 않은 행의 높이 정보를 숨긴다. */ (row, y) => {
    const explored = floor.explored[y];
    if (!explored?.includes(true)) return Array<null>(row.length).fill(null);
    return row.map(/** 알려지지 않은 표면은 null로 두어 경사를 노출하지 않는다. */ (surface, x) => explored[x] ? surface : null);
  });
  const legalActions: LegalActionSummary[] = [];
  const skills: ObservedSkill[] = [];

  if (state.status === 'playing' && state.reforgeEnabled) {
    for (const item of state.player.inventory) {
      if (item.kind === 'consumable') continue;
      legalActions.push({
        action: { type: 'salvage_item', itemId: item.id },
        kind: 'salvage_item',
        label: `${item.name} 분해`,
      });
    }
    if (state.pendingBossReward?.shardAlternative) {
      legalActions.push({
        action: { type: 'claim_boss_reward_shards' },
        kind: 'claim_boss_reward_shards',
        label: `장비 대신 재련 조각 ${state.pendingBossReward.shardAlternative}개`,
      });
    }
    const forgeSafe = !visibleEnemies.some(/** 살아 있는 적이 보이면 대장간 제작을 제안하지 않는다. */ (enemy) => enemy.hp > 0);
    const hasRoom = Boolean(state.unlimitedInventory) ||
      state.player.inventory.length < MAX_INVENTORY_SIZE;
    if (forgeHere && forgeHere.remainingUses > 0 && forgeSafe && hasRoom) {
      for (const offer of forgeHere.offers) {
        if ((state.reforgeShards ?? 0) < offer.cost) continue;
        for (const item of offer.choices) {
          legalActions.push({
            action: {
              type: 'craft_forge_item',
              forgeId: forgeHere.id,
              tier: offer.tier,
              itemId: item.id,
            },
            kind: 'craft_forge_item',
            label: `${item.name} (${offer.cost}조각)`,
          });
        }
      }
    }
  }

  /** 기술 정의와 장비 범위·자원·대기 시간을 합치고 알 수 없는 기술은 null로 처리한다. */
  const toObservedSkill = (skillId: string): ObservedSkill | null => {
    const def = content.skills.get(skillId);
    if (!def) return null;
    const cd = state.player.cooldowns[skillId] ?? 0;
    const hasResource =
      state.player.stamina >= def.cost.stamina &&
      state.player.mana >= def.cost.mana;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      target: def.target,
      aoe: getEffectiveSkillAoe(def.aoe, state.player.equippedWeapon),
      range: def.range,
      staminaCost: def.cost.stamina,
      manaCost: def.cost.mana,
      cooldownRemaining: cd,
      usableNow: state.status === 'playing' && cd === 0 && hasResource,
    };
  };

  for (const skillId of state.player.skills) {
    const obsSkill = toObservedSkill(skillId);
    if (obsSkill) skills.push(obsSkill);
  }

  const learnedSkills: ObservedSkill[] = [];
  for (const skillId of state.player.learnedSkills ?? state.player.skills) {
    const obsSkill = toObservedSkill(skillId);
    if (obsSkill) learnedSkills.push(obsSkill);
  }

  const pendingSkillChoices = (state.player.pendingSkillChoices ?? []).map(
    /** 레벨별 습득 후보를 관찰용 기술 설명으로 묶는다. */
    (tier) => ({
      level: tier.level,
      choices: tier.choices
        .map(/** 기술 선택지에도 동일한 장비 및 비용 계산을 적용한다. */ (id) => toObservedSkill(id))
        .filter(/** 정의 없는 기술을 선택지에서 제외한다. */ (s): s is ObservedSkill => s !== null),
    }),
  );

  const canSwapSkills =
    state.status === 'playing' && visibleEnemies.length === 0;

  const equipmentCandidates: ItemInstance[] = [
    ...state.player.inventory,
    ...visibleGroundItems.map(/** 관찰 가능한 바닥 아이템도 교체 비교 대상으로 넣는다. */ (ground) => ground.item),
    ...(visibleShop?.stock.filter(
      /** 판매가 끝난 물품은 비교 후보에서 뺀다. */
      (entry) => !entry.sold).map(
      /** 상점 재고에서 실제 장비 개체를 꺼낸다. */
      (entry) => entry.item) ?? []),
    ...(state.pendingBossReward?.choices ?? []),
    ...(forgeHere?.offers.flatMap(/** 현재 대장간의 등급별 후보를 한 목록으로 모은다. */ (offer) => offer.choices) ?? []),
  ];
  const uniqueEquipmentCandidates = new Map<string, EquipmentItemInstance>();
  for (const item of equipmentCandidates) {
    if (isEquipmentItemInstance(item)) {
      uniqueEquipmentCandidates.set(item.id, item);
    }
  }
  const equipmentPreviews = [...uniqueEquipmentCandidates.values()].map(
    /** 고유한 장비마다 착용 후 변화를 현재 능력치와 비교한다. */
    (item) =>
      previewEquipmentChange(state.player, item, content),
  );

  if (state.status === 'playing') {
    for (const dir of DIRECTIONS) {
      const dest = offsetCoord(state.player.pos, dir);
      if (!inBounds(floor.map, dest)) continue;
      const tile = tiles[dest.y]?.[dest.x];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;

      if ((movement === 'body' || ground) &&
        !groundWaypoint(tiles, ground, state.player.pos, dest, 0, state.player.equippedArmor?.buoyant)) continue;
      const enemy = visibleEnemies.find(
        /** 이동 방향의 가시 적을 찾아 공격 가능한 행동을 안내한다. */
        (e) => sameCoord(e.pos, dest));
      if (enemy) {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'attack',
          label: enemy.name,
        });
      } else {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'move',
        });
      }
    }

    legalActions.push({ action: { type: 'wait' }, kind: 'wait' });

    if (pendingSkillChoices.length > 0) {
      for (const ch of pendingSkillChoices[0]!.choices) {
        legalActions.push({
          action: { type: 'learn_skill', skillId: ch.id },
          kind: 'learn_skill',
          label: `${ch.name} (Lv.${pendingSkillChoices[0]!.level})`,
        });
      }
    }

    if (
      state.pendingBossReward &&
      (state.unlimitedInventory || state.player.inventory.length < MAX_INVENTORY_SIZE)
    ) {
      for (const reward of state.pendingBossReward.choices) {
        legalActions.push({
          action: { type: 'claim_boss_reward', itemId: reward.id },
          kind: 'claim_boss_reward',
          label: reward.name,
        });
      }
    }

    if (shopHere && visibleEnemies.length === 0) {
      const currentGold = state.player.gold ?? 0;
      for (const entry of shopHere.stock) {
        if (
          !entry.sold &&
          currentGold >= entry.price &&
          (state.unlimitedInventory || state.player.inventory.length < MAX_INVENTORY_SIZE)
        ) {
          legalActions.push({
            action: { type: 'buy_item', itemId: entry.item.id },
            kind: 'buy_item',
            label: `${entry.item.name} (${entry.price}G)`,
          });
        }
      }
      for (const item of state.player.inventory) {
        legalActions.push({
          action: { type: 'sell_item', itemId: item.id },
          kind: 'sell_item',
          label: item.name,
        });
      }
    }

    if (canPlayerShoot(state.player)) {
      for (const enemy of visibleEnemies) {
        if (validateShootTarget(state.player, floor, enemy.pos).ok) {
          legalActions.push({
            action: { type: 'shoot', target: enemy.pos },
            kind: 'shoot',
            label: `사격 -> ${enemy.name}`,
          });
        }
      }
    }

    if (visibleEnemies.length === 0 && state.player.hp < state.player.maxHp) {
      legalActions.push({ action: { type: 'rest_turn' }, kind: 'rest_turn' });
    }

    for (const sk of skills) {
      if (!sk.usableNow) continue;
      if (sk.target === 'self') {
        if (sk.aoe) {
          const area = resolveSkillAreaAndTargets({
            map: floor.map,
            playerPos: state.player.pos,
            skill: {
              target: sk.target,
              range: sk.range,
              requiresLos: true,
              aoe: sk.aoe,
            },
            enemies: visibleEnemies,
          });
          if (area.targetEnemies.length === 0) continue;
        }
        legalActions.push({
          action: { type: 'use_skill', skillId: sk.id },
          kind: 'use_skill',
          label: sk.name,
        });
      } else {
        for (const enemy of visibleEnemies) {
          const dist = chebyshevDistance(state.player.pos, enemy.pos);
          if (
            dist <= sk.range &&
            hasLineOfSight(floor.map, state.player.pos, enemy.pos)
          ) {
            legalActions.push({
              action: { type: 'use_skill', skillId: sk.id, target: enemy.pos },
              kind: 'use_skill',
              label: `${sk.name} -> ${enemy.name}`,
            });
          }
        }
      }
    }

    if (itemsHere.length > 0 || relicHere) {
      legalActions.push({
        action: { type: 'pickup' },
        kind: 'pickup',
        label: relicHere ? state.relicName : itemsHere[0]!.name,
      });
    }

    if (encounterHere) {
      for (const ch of encounterChoicesHere) {
        // 비용과 단축키 번호는 선택지 원문에 남기고, 지금 낼 수 없는 비용은 허용 행동에서만 제외한다.
        if (encounterCostError(state.player, ch)) continue;
        legalActions.push({
          action: { type: 'interact', choiceId: ch.id },
          kind: 'interact',
          label: ch.label,
        });
      }
    }

    for (const item of state.player.inventory) {
      if (item.kind === 'consumable') {
        legalActions.push({
          action: { type: 'use_item', itemId: item.id },
          kind: 'use_item',
          label: item.name,
        });
      } else {
        legalActions.push({
          action: { type: 'equip_item', itemId: item.id },
          kind: 'equip_item',
          label: item.name,
        });
      }
    }

    if (onStairs === 'exit') {
      legalActions.push({ action: { type: 'use_exit' }, kind: 'use_exit' });
    } else if (onStairs === 'down') {
      legalActions.push({ action: { type: 'descend' }, kind: 'descend' });
    } else if (onStairs === 'up') {
      legalActions.push({ action: { type: 'ascend' }, kind: 'ascend' });
    }
    if (floor.isHub) {
      for (const p of visiblePortals) {
        legalActions.push({
          action: {
            type: 'travel_portal',
            portalId: p.id,
            confirmOneWay: p.bidirectional ? undefined : true,
          },
          kind: 'travel_portal',
          label: p.label,
        });
      }
    } else if (portalHere) {
      legalActions.push({
        action: {
          type: 'travel_portal',
          portalId: portalHere.id,
          confirmOneWay: portalHere.bidirectional ? undefined : true,
        },
        kind: 'travel_portal',
        label: portalHere.label,
      });
    }
  }

  const bossActor = visibleEnemies.find(
    /** 시야 안에서만 현재 보스 표시 대상을 고른다. */
    (e) => e.isBoss || e.kind === 'abyss_warden');
  const visibleBoss: ObservedBossHud | null = bossActor
    ? {
        id: bossActor.id,
        name: bossActor.name,
        hp: bossActor.hp,
        maxHp: bossActor.maxHp,
        phase: bossActor.bossPhase ?? 1,
        statuses: bossActor.statuses.map(
          /** 상태 이름을 찾지 못하면 식별자로 구분한다. */
          (s) => content.statuses.get(s.statusId)?.name ?? s.statusId,
        ),
        telegraph: bossActor.pendingTelegraph,
      }
    : null;

  const visibleTelegraphs: ObservedTelegraph[] = visibleEnemies
    .filter(/** 공격 예고가 있는 적만 위험 표시를 만든다. */ (e) => Boolean(e.pendingTelegraph))
    .map(/** 관찰 대상의 공격 위치와 예고 정보를 화면용으로 추린다. */ (e) => ({
      actorId: e.id,
      actorName: e.name,
      targetPos: e.pendingTelegraph!.targetPos,
      radius: e.pendingTelegraph!.radius,
      damage: e.pendingTelegraph!.damage,
      label: e.pendingTelegraph!.label,
    }));

  return {
    runId: state.runId,
    version: state.version,
    contentVersion: state.contentVersion,
    seed: state.seed,
    turn: state.turn,
    status: state.status,
    classId: state.classId,
    className: state.className,
    biome: floor.biome,
    zoneId: floor.zoneId,
    zoneName: floor.zoneName,
    gateSealed: Boolean(
      floor.gateBossId &&
        floor.enemies.some(/** 관문을 지키는 적의 생존 여부로 잠금 상태를 표시한다. */ (e) => e.hp > 0 && e.id === floor.gateBossId),
    ),
    scenarioId: state.scenarioId,
    scenarioName: state.scenarioName,
    relicRequired: state.relicRequired,
    relicCollected: state.relicCollected,
    relicName: state.relicName,
    currentFloor: state.currentFloor,
    maxFloorReached: state.maxFloorReached,
    totalFloors: state.totalFloors,
    defeatedBossIds: state.defeatedBossIds,
    deathCause: state.deathCause,
    observedBoss: state.observedBoss,
    runSummary: buildRunRecord(state, content),
    mapWidth: floor.map.width,
    mapHeight: floor.map.height,
    tiles,
    ...(ground && { ground }),
    visible: state.visible,
    player: state.player,
    stats: effectiveStats(state.player),
    equipmentPreviews,
    effectiveAttack: effectiveAttack(state.player),
    effectiveMeleePower: effectiveMeleePower(state.player),
    effectiveRangedPower: effectiveRangedPower(state.player),
    effectiveSpellPower: effectiveSpellPower(state.player),
    effectiveDefense: effectiveDefense(state.player, content),
    effectiveFireResist: effectiveFireResist(state.player),
    effectivePoisonResist: effectivePoisonResist(state.player),
    canShoot: canPlayerShoot(state.player),
    shootRange: getPlayerShootRange(state.player),
    skills,
    learnedSkills,
    pendingSkillChoices,
    canSwapSkills,
    visibleEnemies,
    visibleBoss,
    visibleTelegraphs,
    pendingBossReward: state.pendingBossReward ?? null,
    reforgeEnabled: Boolean(state.reforgeEnabled),
    reforgeShards: state.reforgeEnabled ? (state.reforgeShards ?? 0) : null,
    visibleForge,
    forgeHere,
    visibleGroundItems,
    visibleEncounters,
    visiblePortals,
    portalHere,
    currentNodeId: floor.nodeId ?? null,
    isHub: Boolean(floor.isHub),
    collectedSeals: state.collectedSeals ?? [],
    visitedNodeIds: state.visitedNodeIds ?? [],
    visibleShop,
    visibleRelicPos,
    itemsHere,
    unlimitedInventory: Boolean(state.unlimitedInventory),
    relicHere,
    encounterHere,
    shopHere,
    gold: state.player.gold ?? 0,
    encounterChoicesHere,
    onExit,
    onStairs,
    recentEvents: recentPlayerTrailEvents(state.eventLog, recentEventLimit),
    legalActions,
  };
}

/** 플레이어 관찰 기준으로 알려진 위험 지형(함정/독구름)인지 판별합니다. */
export function isKnownHazardTile(tile: PlayerObservation['tiles'][number][number]): boolean {
  return tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap';
}

/** 규칙 6부터 모험에서는 높이 정보가 없는 평지에서도 몸체가 벽 모서리를 통과해야 한다. */
export type Movement = 'grid' | 'body';

/** 저장한 규칙에 맞게 한 걸음 판정과 같은 이동 방식을 고른다. */
export function clockMovement(rules: number): Movement {
  return rules >= 6 ? 'body' : 'grid';
}

/** 모험은 높이와 엄폐까지 반영한 시야만 전달한다. */
type Navigation = Pick<PlayerObservation, 'tiles' | 'ground' | 'mapWidth' | 'mapHeight'> & {
  readonly player: Pick<Actor, 'pos' | 'equippedArmor'>;
  readonly visibleEnemies: readonly Pick<Actor, 'pos'>[];
};

/** 위험 칸은 부력 장비와 공개된 횡단 지점이 모두 필요하다. 적이 있는 칸은 명시한 목적지로만 허용한다. */
function canEnterKnownTile(obs: Navigation, pos: Coord, goal?: Coord): boolean {
  const tile = obs.tiles[pos.y]?.[pos.x];
  if (!tile || tile === 'unknown' || tile === 'wall') return false;
  if (isKnownHazardTile(tile) &&
    !(obs.player.equippedArmor?.buoyant && obs.ground?.[pos.y]?.[pos.x]?.crossing)) return false;
  if (goal && sameCoord(pos, goal)) return true;
  return !obs.visibleEnemies.some(enemy => sameCoord(enemy.pos, pos));
}

/** 평지의 격자 이동만 모서리 검사를 생략한다. 지면 정보가 있으면 이전 규칙도 단차를 검사한다. */
function canCrossKnownEdge(obs: Navigation, movement: Movement, from: Coord, to: Coord): boolean {
  if (movement === 'grid' && !obs.ground) return true;
  return Boolean(groundWaypoint(obs.tiles, obs.ground, from, to, 0, obs.player.equippedArmor?.buoyant));
}

/** 알려진(explored) 안전한 타일만을 이용해 목표 지점까지의 경로를 계산합니다. */
export function findKnownPath(
  obs: Navigation,
  goal: Coord,
  movement: Movement = 'grid',
): Coord[] | null {
  return findPath(
    obs.player.pos,
    goal,
    obs.mapWidth,
    obs.mapHeight,
    pos => canEnterKnownTile(obs, pos, goal),
    (from, to) => canCrossKnownEdge(obs, movement, from, to),
  );
}

/** 무제한 설정이나 가방의 남은 공간이 있어야 자동 습득을 시도한다. */
function hasInventoryCapacity(obs: PlayerObservation): boolean {
  return (
    obs.unlimitedInventory ||
    obs.player.inventory.length < MAX_INVENTORY_SIZE
  );
}

/** 탐색 기억과 구별하기 위해 현재 시야 격자를 확인한다. */
function isCurrentlyVisible(obs: PlayerObservation, pos: Coord): boolean {
  return Boolean(obs.visible[pos.y]?.[pos.x]);
}

/** 가방에 여유가 있으면 눈앞의 물품 중 안전한 경로가 가장 짧은 위치를 반환한다. 없으면 null이다. */
export function findNearestVisiblePickupTarget(obs: PlayerObservation, movement: Movement = 'grid'): Coord | null {
  if (!hasInventoryCapacity(obs)) return null;

  const candidates: { readonly pos: Coord; readonly pathLength: number }[] = [];
  for (const ground of obs.visibleGroundItems) {
    // 관찰 목록에는 탐험 기억도 있으므로, 자동 행동은 현재 FOV가 확인한 아이템만 따른다.
    if (!isCurrentlyVisible(obs, ground.pos)) continue;
    const path = findKnownPath(obs, ground.pos, movement);
    if (path) candidates.push({ pos: ground.pos, pathLength: path.length });
  }

  candidates.sort(
    /** 경로 길이가 같으면 위쪽 행과 왼쪽 열을 우선한다. */
    (a, b) =>
      a.pathLength - b.pathLength ||
      a.pos.y - b.pos.y ||
      a.pos.x - b.pos.x,
  );
  return candidates[0]?.pos ?? null;
}

/** 공개 지형에서 미확인 칸과 맞닿은 가장 가까운 다른 칸을 찾는다. 더 갈 곳이 없으면 null이다. */
export function findNearestExplorationTarget(obs: Navigation, movement: Movement = 'grid'): Coord | null {
  const visited = new Set<string>([`${obs.player.pos.x},${obs.player.pos.y}`]);
  const queue: Coord[] = [obs.player.pos];

  while (true) {
    const current = queue.shift();
    if (!current) return null;
    let touchesUnknown = false;

    for (const dir of DIRECTIONS) {
      const d = DIRECTION_DELTAS[dir];
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || nx >= obs.mapWidth || ny < 0 || ny >= obs.mapHeight) {
        continue;
      }
      if (obs.tiles[ny]?.[nx] === 'unknown') {
        touchesUnknown = true;
        break;
      }
    }

    if (touchesUnknown && !sameCoord(current, obs.player.pos)) {
      return current;
    }

    for (const dir of DIRECTIONS) {
      const d = DIRECTION_DELTAS[dir];
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || nx >= obs.mapWidth || ny < 0 || ny >= obs.mapHeight) {
        continue;
      }
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const next = { x: nx, y: ny };
      if (!canEnterKnownTile(obs, next) || !canCrossKnownEdge(obs, movement, current, next)) continue;
      visited.add(key);
      queue.push(next);
    }
  }
}

/** 해당 턴의 도메인 이벤트에서 플레이어가 실제(>0) 피해를 입었는지 판별합니다. */
export function didPlayerTakeDamage(events: readonly GameEvent[]): boolean {
  return events.some(
    /** 플레이어에게 실제 피해가 들어온 사건으로 자동 행동의 중단 여부를 정한다. */
    (event) =>
      (event.type === 'attacked' &&
        event.targetId === 'player' &&
        event.damage > 0) ||
      (event.type === 'status_ticked' &&
        event.targetId === 'player' &&
        event.damage > 0) ||
      (event.type === 'terrain_triggered' &&
        event.actorId === 'player' &&
        event.damage > 0),
  );
}

/** 브라우저·CLI·MCP가 공유하는 클래식 세션이다. 원본 진단과 공개 관찰을 구분한다. */
export class GameSession {
  private state: GameState;
  private readonly content: ContentPack;
  private readonly majorRewardRepeatWeighting: MajorRewardRepeatWeighting;

  /**
   * 시드와 콘텐츠로 새 클래식 실행을 연다.
   * @param majorRewardRepeatWeighting - 보상 반복 가중치 비교용 설정이며 제품과 MCP는 기본값을 쓴다.
   * @throws 클래식을 지원하지 않는 시나리오이거나 층 생성에 실패한 경우.
   */
  constructor(
    seed: string,
    content: ContentPack,
    totalFloors?: number,
    scenarioId = 'crypt_relic',
    classId = 'warrior',
    runIdOverride?: string,
    unlimitedInventory = false,
    majorRewardRepeatWeighting: MajorRewardRepeatWeighting = 'normal',
  ) {
    this.content = content;
    this.majorRewardRepeatWeighting = majorRewardRepeatWeighting;
    if (!supportsMode(this.content.scenarios.get(scenarioId), 'classic')) {
      throw new Error('지원하지 않는 클래식 시나리오입니다.');
    }
    if (!this.content.classes.has(classId)) {
      throw new Error('클래식 모드에서 지원하지 않는 직업입니다.');
    }
    this.state = createNewRun(
      seed,
      content,
      totalFloors,
      scenarioId,
      classId,
      runIdOverride,
      unlimitedInventory,
    );
  }

  /**
   * 같은 콘텐츠로 새 클래식 실행을 시작해 세션을 교체하고 첫 관찰을 반환한다.
   * @throws 클래식을 지원하지 않는 시나리오를 요청한 경우.
   */
  public reset(
    seed: string,
    totalFloors?: number,
    scenarioId = 'crypt_relic',
    classId = 'warrior',
    runIdOverride?: string,
    unlimitedInventory = false,
  ): PlayerObservation {
    if (!supportsMode(this.content.scenarios.get(scenarioId), 'classic')) {
      throw new Error('지원하지 않는 클래식 시나리오입니다.');
    }
    if (!this.content.classes.has(classId)) {
      throw new Error('클래식 모드에서 지원하지 않는 직업입니다.');
    }
    this.state = createNewRun(
      seed,
      this.content,
      totalFloors,
      scenarioId,
      classId,
      runIdOverride,
      unlimitedInventory,
    );
    return this.observe();
  }

  /** 현재 탐험을 포기 명령으로 끝내며 일반 명령과 같은 검증을 거친다. */
  public abandonRun(): SessionActionResult {
    return this.act({ type: 'abandon' });
  }

  /** 턴을 진행하지 않고 현재 플레이어가 알 수 있는 정보만 만든다. */
  public observe(): PlayerObservation {
    return projectObservation(this.state, this.content);
  }

  /** 현재 관찰에 제시한 행동과 안내를 제공한다. 실행 시점에 다시 검증한다. */
  public legalActions(): readonly LegalActionSummary[] {
    return this.observe().legalActions;
  }

  /** 진단용 원본 사건을 커서부터 읽는다. 숨은 이동을 걸러야 하는 클라이언트는 getPlayerEvents를 쓴다. */
  public getEvents(cursor = 0): {
    readonly events: readonly GameEvent[];
    readonly nextCursor: number;
  } {
    const safeCursor = Math.max(
      0,
      Math.min(cursor, this.state.eventLog.length),
    );
    return {
      events: this.state.eventLog.slice(safeCursor),
      nextCursor: this.state.eventLog.length,
    };
  }

  /** 커서는 공개 이벤트만 세므로 시야 밖 좌표나 이동 횟수를 전송하지 않는다. */
  public getPlayerEvents(cursor = 0): ReturnType<GameSession['getEvents']> {
    const events = this.state.eventLog.filter(isPlayerTrailEvent);
    return {
      events: events.slice(Math.max(0, Math.min(cursor, events.length))),
      nextCursor: events.length,
    };
  }

  /** 외부 명령을 검증한 뒤 성공할 때만 세션을 교체한다. 거절도 현재 관찰을 포함하며 성공 이벤트는 원본이다. */
  public act(rawAction: unknown): SessionActionResult {
    const parsed = GameActionSchema.safeParse(rawAction);
    if (!parsed.success) {
      return {
        ok: false,
        reason: 'invalid_command',
        message: `잘못된 명령 형식입니다: ${parsed.error.message}`,
        observation: this.observe(),
      };
    }

    const result = stepGame(
      this.state,
      parsed.data,
      this.content,
      this.majorRewardRepeatWeighting,
    );
    if (!result.ok) {
      return {
        ...result,
        observation: this.observe(),
      };
    }

    this.state = result.state;
    return {
      ok: true,
      observation: this.observe(),
      events: result.events,
    };
  }

  /** 세션을 진행하지 않고 자동 행동 의도와 누적 단계를 초기화한다. */
  public createAutoCursor(intent: AutoActionIntent): AutoActionCursor {
    return { intent, stepsTaken: 0 };
  }

  /**
   * 자동 행동 커서를 1턴만 진행하고 중단 여부를 판별합니다.
   * 브라우저의 턴별 연속 표현과 CLI/MCP의 동기 배치 모두 이 계약을 공유합니다.
   */
  public stepAutoAction(cursor: AutoActionCursor): AutoStepOutcome {
    const obs = this.observe();
    const { intent, stepsTaken } = cursor;

    /** 다음 명령을 내리기 전에 멈춘 이유와 현재 관찰을 반환한다. */
    const stopBefore = (
      stoppedReason: MultiStepStopReason,
      observation: PlayerObservation = obs,
    ): AutoStepOutcome => ({
      done: true,
      stepsTaken,
      stoppedReason,
      events: [],
      observation,
    });

    if (obs.status !== 'playing') {
      return stopBefore('game_over');
    }
    if (stepsTaken >= intent.maxSteps) {
      return stopBefore('step_limit');
    }

    let pickupTarget: Coord | null = null;
    let action: GameAction;
    if (intent.kind === 'step_towards') {
      if (sameCoord(obs.player.pos, intent.target)) {
        return stopBefore('arrived');
      }
      if (
        obs.visibleEnemies.length > 0 &&
        (stepsTaken > 0 || chebyshevDistance(obs.player.pos, intent.target) > 1)
      ) {
        return stopBefore('new_threat_spotted');
      }
      const nextTile = findKnownPath(obs, intent.target)?.[0];
      if (!nextTile) {
        return stopBefore('unreachable');
      }
      const dir = directionBetween(obs.player.pos, nextTile);
      if (!dir) {
        return stopBefore('unreachable');
      }
      action = { type: 'move', dir };
    } else if (intent.kind === 'auto_explore') {
      if (obs.visibleEnemies.length > 0) {
        return stopBefore('new_threat_spotted');
      }
      pickupTarget = hasInventoryCapacity(obs)
        ? cursor.pickupTarget ?? findNearestVisiblePickupTarget(obs)
        : null;
      if (pickupTarget && sameCoord(pickupTarget, obs.player.pos)) {
        action = { type: 'pickup' };
      } else {
        const target = pickupTarget ?? findNearestExplorationTarget(obs);
        if (!target) {
          return stopBefore('fully_explored');
        }
        const nextTile = findKnownPath(obs, target)?.[0];
        if (!nextTile) {
          return stopBefore('unreachable');
        }
        const dir = directionBetween(obs.player.pos, nextTile);
        if (!dir) {
          return stopBefore('unreachable');
        }
        action = { type: 'move', dir };
      }
    } else {
      if (obs.visibleEnemies.length > 0) {
        return stopBefore('new_threat_spotted');
      }
      if (obs.player.hp >= obs.player.maxHp) {
        return stopBefore('healed_full');
      }
      action = { type: 'rest_turn' };
    }

    const prevEnemyIds = new Set(obs.visibleEnemies.map(
      /** 이번 단계에 처음 보이는 적을 구별하려고 기존 ID를 보존한다. */
      (e) => e.id));
    const res = this.act(action);
    if (!res.ok) {
      return stopBefore('rejected', res.observation);
    }

    const nextStepsTaken = stepsTaken + 1;
    /** 행동이 끝난 뒤의 관찰·사건을 포함해 중단을 알린다. */
    const stopAfter = (
      stoppedReason: MultiStepStopReason,
    ): AutoStepOutcome => ({
      done: true,
      stepsTaken: nextStepsTaken,
      stoppedReason,
      events: res.events,
      observation: res.observation,
    });

    if (res.observation.status !== 'playing') {
      return stopAfter('game_over');
    }
    if (didPlayerTakeDamage(res.events)) {
      return stopAfter('took_damage');
    }

    if (intent.kind === 'step_towards') {
      if (res.observation.visibleEnemies.some(
        /** 시야에 새 적이 등장했는지 단계 전후 목록을 대조한다. */
        (e) => !prevEnemyIds.has(e.id))) {
        return stopAfter('new_threat_spotted');
      }
      if (sameCoord(res.observation.player.pos, intent.target)) {
        return stopAfter('arrived');
      }
    } else if (intent.kind === 'auto_explore') {
      if (res.observation.visibleEnemies.length > 0) {
        return stopAfter('new_threat_spotted');
      }
      if (res.observation.encounterHere) {
        return stopAfter('encounter_spotted');
      }
      if (res.observation.shopHere) {
        return stopAfter('shop_spotted');
      }
      if (!obs.visibleShop && res.observation.visibleShop) {
        return stopAfter('shop_spotted');
      }
      if (res.observation.forgeHere || (!obs.visibleForge && res.observation.visibleForge)) {
        return stopAfter('forge_spotted');
      }
    } else {
      if (res.observation.visibleEnemies.length > 0) {
        return stopAfter('new_threat_spotted');
      }
      if (res.observation.player.hp >= res.observation.player.maxHp) {
        return stopAfter('healed_full');
      }
    }

    if (nextStepsTaken >= intent.maxSteps) {
      return stopAfter('step_limit');
    }

    return {
      done: false,
      cursor: {
        intent,
        stepsTaken: nextStepsTaken,
        ...(intent.kind === 'auto_explore' &&
        pickupTarget &&
        action.type === 'move'
          ? { pickupTarget }
          : {}),
      },
      events: res.events,
      observation: res.observation,
    };
  }

  /** 동일한 한 단계 전이를 중단 조건까지 반복하며 사건을 순서대로 모은다. */
  private runAutoAction(intent: AutoActionIntent): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let cursor = this.createAutoCursor(intent);

    while (true) {
      const step = this.stepAutoAction(cursor);
      collectedEvents.push(...step.events);
      if (step.done) {
        return {
          stepsTaken: step.stepsTaken,
          stoppedReason: step.stoppedReason,
          events: collectedEvents,
          observation: step.observation,
        };
      }
      cursor = step.cursor;
    }
  }

  /** 알려진 경로를 따라 목표로 최대 maxSteps단계 진행하고 중단 이유를 돌려준다. */
  public stepTowards(target: Coord, maxSteps = 40): MultiStepResult {
    return this.runAutoAction({ kind: 'step_towards', target, maxSteps });
  }

  /** 미탐색 경계를 향해 제한된 단계만 진행하며 위험 신호에 멈춘다. */
  public autoExplore(maxSteps = 80): MultiStepResult {
    return this.runAutoAction({ kind: 'auto_explore', maxSteps });
  }

  /** 회복 또는 중단 조건이 충족될 때까지 최대 maxTurns턴을 쉰다. */
  public rest(maxTurns = 40): MultiStepResult {
    return this.runAutoAction({ kind: 'rest', maxSteps: maxTurns });
  }

  /** 숨은 층과 난수 상태까지 포함한 복원용 JSON을 만든다. 공개 관찰로 사용하지 않는다. */
  public exportSave(): string {
    return serializeSave(this.state);
  }

  /** 저장 검증과 클래식 지원 확인이 모두 성공해야 현재 실행을 교체한다. */
  public loadSave(
    raw: string,
  ):
    | { readonly ok: true; readonly observation: PlayerObservation }
    | { readonly ok: false; readonly message: string } {
    const loaded = deserializeSave(raw);
    if (!loaded.ok) {
      return loaded;
    }
    if (!supportsMode(this.content.scenarios.get(loaded.state.scenarioId), 'classic')) {
      return { ok: false, message: '지원하지 않는 클래식 시나리오입니다.' };
    }
    if (!this.content.classes.has(loaded.state.classId)) {
      return { ok: false, message: '클래식 모드에서 지원하지 않는 직업입니다.' };
    }
    this.state = loaded.state;
    return { ok: true, observation: this.observe() };
  }

  /** 복제 없이 현재 전체 상태를 제공한다. 숨은 정보가 있어 진단과 내부 처리에만 사용한다. */
  public exportState(): GameState {
    return this.state;
  }
}
