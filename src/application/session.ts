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
): PlayerObservation {
  const floor = getCurrentFloorState(state);
  // 미탐색 행이 많은 큰 전장에서는 값과 표면을 읽지 않고 같은 크기의 가림 행만 만든다.
  const tiles: ObservedTile[][] = floor.map.tiles.map((row, y) => {
    const explored = floor.explored[y];
    if (!explored?.includes(true)) return Array<ObservedTile>(row.length).fill('unknown');
    return row.map((tile, x) => explored[x] ? tile : 'unknown');
  });

  const visibleEnemies = floor.enemies.filter(
    (enemy) =>
      enemy.hp > 0 && Boolean(state.visible[enemy.pos.y]?.[enemy.pos.x]),
  );

  const visibleGroundItems = floor.groundItems.filter((g) =>
    Boolean(floor.explored[g.pos.y]?.[g.pos.x]),
  );

  const visibleEncounters = floor.encounters.filter(
    (enc) => !enc.resolved && Boolean(floor.explored[enc.pos.y]?.[enc.pos.x]),
  );

  const visiblePortals = (floor.portals ?? []).filter(
    (p) => Boolean(floor.isHub) || Boolean(floor.explored[p.pos.y]?.[p.pos.x]),
  );

  const portalHere =
    visiblePortals.find((p) => sameCoord(p.pos, state.player.pos)) ?? null;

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
    visibleEncounters.find((e) => sameCoord(e.pos, state.player.pos)) ?? null;

  const encounterChoicesHere = encounterHere
    ? (content.encounters.get(encounterHere.defId)?.choices ?? [])
    : [];

  const itemsHere = visibleGroundItems
    .filter((g) => sameCoord(g.pos, state.player.pos))
    .map((g) => g.item);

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
  const ground = floor.map.ground?.map((row, y) => {
    const explored = floor.explored[y];
    if (!explored?.includes(true)) return Array<null>(row.length).fill(null);
    return row.map((surface, x) => explored[x] ? surface : null);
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
    const forgeSafe = !visibleEnemies.some((enemy) => enemy.hp > 0);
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
    (tier) => ({
      level: tier.level,
      choices: tier.choices
        .map((id) => toObservedSkill(id))
        .filter((s): s is ObservedSkill => s !== null),
    }),
  );

  const canSwapSkills =
    state.status === 'playing' && visibleEnemies.length === 0;

  const equipmentCandidates: ItemInstance[] = [
    ...state.player.inventory,
    ...visibleGroundItems.map((ground) => ground.item),
    ...(visibleShop?.stock.filter((entry) => !entry.sold).map((entry) => entry.item) ?? []),
    ...(state.pendingBossReward?.choices ?? []),
    ...(forgeHere?.offers.flatMap((offer) => offer.choices) ?? []),
  ];
  const uniqueEquipmentCandidates = new Map<string, EquipmentItemInstance>();
  for (const item of equipmentCandidates) {
    if (isEquipmentItemInstance(item)) {
      uniqueEquipmentCandidates.set(item.id, item);
    }
  }
  const equipmentPreviews = [...uniqueEquipmentCandidates.values()].map((item) =>
    previewEquipmentChange(state.player, item, content),
  );

  if (state.status === 'playing') {
    for (const dir of DIRECTIONS) {
      const dest = offsetCoord(state.player.pos, dir);
      if (!inBounds(floor.map, dest)) continue;
      const tile = tiles[dest.y]?.[dest.x];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;

      if (ground && !groundWaypoint(tiles, ground, state.player.pos, dest, 0, state.player.equippedArmor?.buoyant)) continue;
      const enemy = visibleEnemies.find((e) => sameCoord(e.pos, dest));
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

  const bossActor = visibleEnemies.find((e) => e.isBoss || e.kind === 'abyss_warden');
  const visibleBoss: ObservedBossHud | null = bossActor
    ? {
        id: bossActor.id,
        name: bossActor.name,
        hp: bossActor.hp,
        maxHp: bossActor.maxHp,
        phase: bossActor.bossPhase ?? 1,
        statuses: bossActor.statuses.map(
          (s) => content.statuses.get(s.statusId)?.name ?? s.statusId,
        ),
        telegraph: bossActor.pendingTelegraph,
      }
    : null;

  const visibleTelegraphs: ObservedTelegraph[] = visibleEnemies
    .filter((e) => Boolean(e.pendingTelegraph))
    .map((e) => ({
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
        floor.enemies.some((e) => e.hp > 0 && e.id === floor.gateBossId),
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

/** 모험은 높이와 엄폐까지 반영한 시야만 전달한다. */
type Navigation = Pick<PlayerObservation, 'tiles' | 'ground' | 'mapWidth' | 'mapHeight'> & {
  readonly player: Pick<Actor, 'pos' | 'equippedArmor'>;
  readonly visibleEnemies: readonly Pick<Actor, 'pos'>[];
};

/** 알려진(explored) 안전한 타일만을 이용해 목표 지점까지의 경로를 계산합니다. */
export function findKnownPath(
  obs: Navigation,
  goal: Coord,
): Coord[] | null {
  return findPath(
    obs.player.pos,
    goal,
    obs.mapWidth,
    obs.mapHeight,
    (c) => {
      const tile = obs.tiles[c.y]?.[c.x];
      if (!tile || tile === 'unknown' || tile === 'wall' || isKnownHazardTile(tile) &&
        !(obs.player.equippedArmor?.buoyant && obs.ground?.[c.y]?.[c.x]?.crossing)) {
        return false;
      }
      if (sameCoord(c, goal)) return true;
      return !obs.visibleEnemies.some((e) => sameCoord(e.pos, c));
    },
    obs.ground ? (from, to) => Boolean(groundWaypoint(obs.tiles, obs.ground, from, to, 0, obs.player.equippedArmor?.buoyant)) : undefined,
  );
}

function hasInventoryCapacity(obs: PlayerObservation): boolean {
  return (
    obs.unlimitedInventory ||
    obs.player.inventory.length < MAX_INVENTORY_SIZE
  );
}

function isCurrentlyVisible(obs: PlayerObservation, pos: Coord): boolean {
  return Boolean(obs.visible[pos.y]?.[pos.x]);
}

export function findNearestVisiblePickupTarget(obs: PlayerObservation): Coord | null {
  if (!hasInventoryCapacity(obs)) return null;

  const candidates: { readonly pos: Coord; readonly pathLength: number }[] = [];
  for (const ground of obs.visibleGroundItems) {
    // 관찰 목록에는 탐험 기억도 있으므로, 자동 행동은 현재 FOV가 확인한 아이템만 따른다.
    if (!isCurrentlyVisible(obs, ground.pos)) continue;
    const path = findKnownPath(obs, ground.pos);
    if (path) candidates.push({ pos: ground.pos, pathLength: path.length });
  }

  candidates.sort(
    (a, b) =>
      a.pathLength - b.pathLength ||
      a.pos.y - b.pos.y ||
      a.pos.x - b.pos.x,
  );
  return candidates[0]?.pos ?? null;
}

export function findNearestExplorationTarget(obs: Navigation): Coord | null {
  const visited = new Set<string>([`${obs.player.pos.x},${obs.player.pos.y}`]);
  const queue: Coord[] = [obs.player.pos];

  while (queue.length > 0) {
    const current = queue.shift()!;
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
      const tile = obs.tiles[ny]?.[nx];
      if (!tile || tile === 'unknown' || tile === 'wall' || isKnownHazardTile(tile) &&
        !(obs.player.equippedArmor?.buoyant && obs.ground?.[ny]?.[nx]?.crossing)) {
        continue;
      }
      if (obs.visibleEnemies.some((e) => e.pos.x === nx && e.pos.y === ny)) {
        continue;
      }
      if (obs.ground && !groundWaypoint(obs.tiles, obs.ground, current, { x: nx, y: ny }, 0, obs.player.equippedArmor?.buoyant)) continue;
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  return null;
}

/**
 * 브라우저, CLI, MCP, 저장소가 공유하는 단일 세션 경계입니다.
 */
/** 해당 턴의 도메인 이벤트에서 플레이어가 실제(>0) 피해를 입었는지 판별합니다. */
export function didPlayerTakeDamage(events: readonly GameEvent[]): boolean {
  return events.some(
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

export class GameSession {
  private state: GameState;
  private readonly content: ContentPack;
  private readonly majorRewardRepeatWeighting: MajorRewardRepeatWeighting;

  /** `majorRewardRepeatWeighting`은 QA 배치 토글이며 제품/MCP 입력은 기본값을 사용합니다. */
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

  public abandonRun(): SessionActionResult {
    return this.act({ type: 'abandon' });
  }

  public observe(): PlayerObservation {
    return projectObservation(this.state, this.content);
  }

  public legalActions(): readonly LegalActionSummary[] {
    return this.observe().legalActions;
  }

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

    const prevEnemyIds = new Set(obs.visibleEnemies.map((e) => e.id));
    const res = this.act(action);
    if (!res.ok) {
      return stopBefore('rejected', res.observation);
    }

    const nextStepsTaken = stepsTaken + 1;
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
      if (res.observation.visibleEnemies.some((e) => !prevEnemyIds.has(e.id))) {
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

  public stepTowards(target: Coord, maxSteps = 40): MultiStepResult {
    return this.runAutoAction({ kind: 'step_towards', target, maxSteps });
  }

  public autoExplore(maxSteps = 80): MultiStepResult {
    return this.runAutoAction({ kind: 'auto_explore', maxSteps });
  }

  public rest(maxTurns = 40): MultiStepResult {
    return this.runAutoAction({ kind: 'rest', maxSteps: maxTurns });
  }

  public exportSave(): string {
    return serializeSave(this.state);
  }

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
    this.state = loaded.state;
    return { ok: true, observation: this.observe() };
  }

  public exportState(): GameState {
    return this.state;
  }
}
