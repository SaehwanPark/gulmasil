import type { GameEvent } from './events.ts';
import type { RngState } from './rng.ts';

export type { GameEvent } from './events.ts';

/** 2차원 격자 좌표 */
export interface Coord {
  readonly x: number;
  readonly y: number;
}

/** 8방향 이동/공격 방향 */
export type Direction = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export const DIRECTIONS: readonly Direction[] = [
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
  'nw',
];

export const DIRECTION_DELTAS: Record<Direction, Coord> = {
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 },
  nw: { x: -1, y: -1 },
};

/** 지형 타일 종류 (전술적 위험 지형 포함) */
export type TileKind =
  | 'wall'
  | 'floor'
  | 'stairs_down'
  | 'stairs_up'
  | 'stairs_exit'
  | 'fire_trap'
  | 'poison_cloud'
  | 'spike_trap';

/** 아이템 분류 */
export type ItemKind = 'consumable' | 'weapon' | 'armor';

/** 장비 희귀도 */
export type ItemRarity = 'common' | 'magic' | 'rare' | 'unique';

/** 무기 전달 유형 (근접, 경량 단검, 카타나, 활/원거리, 지팡이/주문) */
export type WeaponType = 'melee' | 'dagger' | 'katana' | 'bow' | 'staff';

/** 방어구 무게 분류 */
export type ArmorWeight = 'light' | 'medium' | 'heavy' | 'robe';

/** 공격 전달 방식 */
export type AttackDelivery = 'melee' | 'ranged' | 'spell';

/** 피해 속성 */
export type DamageType = 'physical' | 'fire' | 'poison';

/** 기본 능력치 (힘·민첩·지능) */
export interface ActorStats {
  readonly str: number;
  readonly dex: number;
  readonly int: number;
}

/** 아이템 인스턴스 (base 정의와 분리된 개별 확정 수치/옵션 보유) */
export interface ItemInstance {
  readonly id: string;
  readonly defId: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly weaponType?: WeaponType | undefined;
  readonly buoyant?: true | undefined;
  readonly armorWeight?: ArmorWeight | undefined;
  readonly range?: number | undefined;
  readonly rarity?: ItemRarity | undefined;
  readonly affixIds?: readonly string[] | undefined;
  readonly healAmount?: number | undefined;
  readonly manaAmount?: number | undefined;
  readonly cleansesStatuses?: boolean | undefined;
  readonly attackBonus?: number | undefined;
  readonly meleePowerBonus?: number | undefined;
  readonly rangedPowerBonus?: number | undefined;
  readonly spellPowerBonus?: number | undefined;
  readonly strBonus?: number | undefined;
  readonly dexBonus?: number | undefined;
  readonly intBonus?: number | undefined;
  readonly defenseBonus?: number | undefined;
  readonly maxHpBonus?: number | undefined;
  readonly maxManaBonus?: number | undefined;
  readonly maxStaminaBonus?: number | undefined;
  readonly onHitStatusId?: string | undefined;
  readonly onHitStatusDuration?: number | undefined;
  readonly onHitStatusChance?: number | undefined;
  readonly onKillHealHp?: number | undefined;
  readonly onKillGainMana?: number | undefined;
  readonly poisonResist?: number | undefined;
  readonly fireResist?: number | undefined;
  readonly extraMeleeHit?: number | undefined;
  readonly shootPierceCount?: number | undefined;
  readonly aoeRadiusBonus?: number | undefined;
  readonly description: string;
}

/** A weapon or armor instance that can replace one currently equipped slot. */
export type EquipmentItemInstance = ItemInstance & {
  readonly kind: 'weapon' | 'armor';
};

/** 바닥에 놓인 아이템 */
export interface GroundItem {
  readonly item: ItemInstance;
  readonly pos: Coord;
}

/** 상점 재고 항목 */
export interface ShopStockEntry {
  readonly item: ItemInstance;
  readonly price: number;
  readonly sold: boolean;
}

/** 던전 내 안전 상점 */
export interface FloorShop {
  readonly id: string;
  readonly name: string;
  readonly pos: Coord;
  readonly stock: readonly ShopStockEntry[];
}

/** 층 내 선택적 지역 조우 */
export interface FloorEncounter {
  readonly id: string;
  readonly defId: string;
  readonly name: string;
  readonly description: string;
  readonly pos: Coord;
  readonly resolved: boolean;
  readonly choiceId?: string | undefined;
  readonly riskHint?: string | undefined;
  readonly rewardCategory?: string | undefined;
}

/** 상태 이상 부여 출처 */
export type StatusSource =
  | {
      readonly kind: 'actor';
      readonly actorId: string;
      readonly actorName: string;
    }
  | {
      readonly kind: 'terrain';
      readonly terrain: 'fire_trap' | 'poison_cloud' | 'spike_trap';
    }
  | {
      readonly kind: 'encounter';
      readonly encounterId: string;
      readonly encounterName: string;
      readonly choiceId: string;
      readonly choiceLabel: string;
    }
  | {
      readonly kind: 'skill';
      readonly skillId: string;
      readonly skillName: string;
    }
  | { readonly kind: 'unknown' };

/** 활성 상태 이상 */
export interface ActiveStatus {
  readonly statusId: string;
  readonly remainingTurns: number;
  readonly source?: StatusSource | undefined;
}

/** 구조화된 사망 원인 */
export type DeathCause =
  | {
      readonly kind: 'direct_attack';
      readonly attackerId: string;
      readonly attackerName: string;
      readonly isRanged: boolean;
      readonly damage: number;
    }
  | {
      readonly kind: 'status_effect';
      readonly statusId: string;
      readonly statusName: string;
      readonly damage: number;
      readonly source: StatusSource;
    }
  | {
      readonly kind: 'terrain';
      readonly terrain: 'fire_trap' | 'poison_cloud' | 'spike_trap';
      readonly damage: number;
    }
  | {
      readonly kind: 'encounter';
      readonly encounterId: string;
      readonly encounterName: string;
      readonly choiceId: string;
      readonly choiceLabel: string;
      readonly damage: number;
    }
  | {
      readonly kind: 'recoil';
      readonly sourceLabel: string;
      readonly damage: number;
    }
  | { readonly kind: 'unknown' };

/** 사망 시점 관측된 보스 상태 */
export interface ObservedBossSnapshot {
  readonly id: string;
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
}

/** 액터 종류 (content/base/enemies.yaml 정의 기반) */
export type ActorKind = 'player' | (string & {});

/** 층별 바이옴 */
export type BiomeKind = 'crypt' | 'fungal_cavern' | 'obsidian_sanctum';

export type EliteTrait = 'berserk' | 'regenerating' | 'venomous' | 'warded';

export type ActorTier = 'minion' | 'elite' | 'boss';

export interface TelegraphIntent {
  readonly targetPos: Coord;
  readonly radius: number;
  readonly damage: number;
  readonly label: string;
  readonly turnsRemaining: number;
}

export interface PendingBossReward {
  readonly bossId: string;
  readonly bossName: string;
  readonly choices: readonly ItemInstance[];
  readonly shardAlternative?: number | undefined;
}

export interface MajorRewardHistoryEntry {
  readonly defId: string;
  readonly signature: string;
  readonly isUnique: boolean;
}

/** 런에서 직접 획득했거나 선택하지 않고 지나친 주요 보상만 기록합니다. */
export interface MajorRewardHistory {
  readonly acquired: readonly MajorRewardHistoryEntry[];
  readonly presentedSignatures: readonly string[];
  readonly declinedSignatures: readonly string[];
}

/** 아직 표시할 수 없거나 앞선 보상 뒤에 대기 중인 확정 후보입니다. */
export interface QueuedMajorReward {
  readonly reward: PendingBossReward;
  readonly requiredEnemyIds?: readonly string[] | undefined;
}

export interface PendingSkillChoice {
  readonly level: number;
  readonly choices: readonly string[];
}

/** 액터 상태 */
export interface Actor {
  readonly form?: import('./stature.ts').Form | undefined;
  readonly stature?: import('./stature.ts').Stature | undefined;
  readonly company?: import('./company.ts').Company | undefined;
  readonly flight?: 'hover' | 'dive' | undefined;
  readonly id: string;
  readonly kind: ActorKind;
  readonly name: string;
  readonly pos: Coord;
  readonly hp: number;
  readonly maxHp: number;
  readonly stamina: number;
  readonly maxStamina: number;
  readonly mana: number;
  readonly maxMana: number;
  readonly baseMaxHp?: number | undefined;
  readonly baseMaxStamina?: number | undefined;
  readonly baseMaxMana?: number | undefined;
  readonly stats?: ActorStats | undefined;
  readonly attack: number;
  readonly defense: number;
  readonly fireResist?: number | undefined;
  readonly poisonResist?: number | undefined;
  readonly fovRadius: number;
  readonly level: number;
  readonly xp: number;
  readonly nextLevelXp: number;
  readonly xpValue?: number | undefined;
  readonly gold?: number | undefined;
  readonly tier?: ActorTier | undefined;
  readonly isBoss?: boolean | undefined;
  readonly eliteTrait?: EliteTrait | undefined;
  readonly isSummoned?: boolean | undefined;
  readonly isRespawned?: boolean | undefined;
  readonly summonCount?: number | undefined;
  readonly bossPhase?: number | undefined;
  readonly stunCooldown?: number | undefined;
  readonly pendingTelegraph?: TelegraphIntent | undefined;
  readonly lastSeenPlayerPos?: Coord | undefined;
  readonly rangedRange?: number | undefined;
  readonly rangedDamage?: number | undefined;
  readonly inflictStatusId?: string | undefined;
  readonly inflictDuration?: number | undefined;
  readonly skills: readonly string[];
  readonly learnedSkills?: readonly string[] | undefined;
  readonly pendingSkillChoices?: readonly PendingSkillChoice[] | undefined;
  readonly cooldowns: Readonly<Record<string, number>>;
  readonly statuses: readonly ActiveStatus[];
  readonly inventory: readonly ItemInstance[];
  readonly equippedWeapon: ItemInstance | null;
  readonly equippedArmor: ItemInstance | null;
}

// 벽의 외형만 정한다. 충돌과 공개 범위는 기존 벽 타일 판정을 공유한다.
export const coverKinds = ['pier', 'sarcophagus', 'grave', 'rock', 'cap', 'ore', 'stall', 'crown', 'pine'] as const;

/** 모험 보행면. 중심 고도와 동·남 방향 기울기, 절대 천장 고도(null은 하늘). */
export interface Surface {
  readonly level: number;
  readonly crossing?: true | undefined;
  readonly cover?: typeof coverKinds[number] | undefined;
  readonly riseX: number;
  readonly riseY: number;
  readonly ceiling: number | null;
}

/** 던전 층 맵 구조 */
export interface DungeonMap {
  readonly ground?: readonly (readonly Surface[])[] | undefined;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly TileKind[])[];
  readonly startPos: Coord;
  readonly stairsUpPos?: Coord | undefined;
  readonly stairsDownPos?: Coord | undefined;
  readonly exitPos?: Coord | undefined;
}

/** 비선형 그래프 연결 포탈/계단 */
export interface FloorPortal {
  readonly landmark?: 'keep' | undefined;
  readonly id: string;
  readonly edgeId: string;
  readonly label: string;
  readonly pos: Coord;
  readonly targetNodeId: string;
  readonly bidirectional: boolean;
  readonly oneWayWarning?: string | undefined;
  readonly requiredSealCount?: number | undefined;
  readonly requiredBossIds?: readonly string[] | undefined;
  readonly themeHint?: string | undefined;
  readonly riskHint?: string | undefined;
  readonly rewardHint?: string | undefined;
}

export type ForgeTier = 'magic' | 'rare' | 'unique';

export interface ForgeTierOffer {
  readonly tier: ForgeTier;
  readonly cost: number;
  readonly choices: readonly ItemInstance[];
}

/** A fixed, run-local forge service. Its offers never reroll on visit or load. */
export interface FloorForge {
  readonly id: string;
  readonly pos: Coord;
  readonly stage: number;
  readonly remainingUses: number;
  readonly offers: readonly ForgeTierOffer[];
}

/** 층별 상태 */
export interface FloorState {
  readonly depth: number;
  /** Equipment eligibility and affix stage; graph campaigns may decouple it from map depth. */
  readonly equipmentStage?: number | undefined;
  readonly biome: BiomeKind;
  readonly zoneId?: string | undefined;
  readonly zoneName?: string | undefined;
  readonly nodeId?: string | undefined;
  readonly isHub?: boolean | undefined;
  readonly grantsSealId?: string | undefined;
  readonly citadelId?: string | undefined;
  readonly citadelStage?: number | undefined;
  readonly portals?: readonly FloorPortal[] | undefined;
  readonly gateBossId?: string | undefined;
  readonly initialEnemyBudget?: number | undefined;
  readonly respawnEnabled?: boolean | undefined;
  readonly respawnTurnCounter?: number | undefined;
  readonly respawnCount?: number | undefined;
  readonly respawnMaxTotal?: number | undefined;
  readonly map: DungeonMap;
  readonly enemies: readonly Actor[];
  readonly groundItems: readonly GroundItem[];
  readonly encounters: readonly FloorEncounter[];
  readonly shop?: FloorShop | undefined;
  readonly forge?: FloorForge | undefined;
  readonly relicPos?: Coord | undefined;
  readonly explored: readonly (readonly boolean[])[];
}

/** 게임 진행 상태 */
export type GameStatus = 'playing' | 'victory' | 'defeat' | 'abandoned';

/** 플레이어 입력 액션 */
export type GameAction =
  | { readonly type: 'move'; readonly dir: Direction }
  | { readonly type: 'shoot'; readonly target: Coord }
  | { readonly type: 'wait' }
  | { readonly type: 'rest_turn' }
  | { readonly type: 'use_exit' }
  | { readonly type: 'descend' }
  | { readonly type: 'ascend' }
  | { readonly type: 'pickup' }
  | { readonly type: 'use_item'; readonly itemId: string }
  | { readonly type: 'equip_item'; readonly itemId: string }
  | { readonly type: 'drop_item'; readonly itemId: string }
  | { readonly type: 'salvage_item'; readonly itemId: string }
  | {
      readonly type: 'use_skill';
      readonly skillId: string;
      readonly target?: Coord | undefined;
    }
  | {
      readonly type: 'interact';
      readonly choiceId?: string | undefined;
    }
  | { readonly type: 'learn_skill'; readonly skillId: string }
  | {
      readonly type: 'equip_skill';
      readonly skillId: string;
      readonly slotIndex: number;
    }
  | { readonly type: 'claim_boss_reward'; readonly itemId: string }
  | { readonly type: 'claim_boss_reward_shards' }
  | {
      readonly type: 'craft_forge_item';
      readonly forgeId: string;
      readonly tier: ForgeTier;
      readonly itemId: string;
    }
  | { readonly type: 'buy_item'; readonly itemId: string }
  | { readonly type: 'sell_item'; readonly itemId: string }
  | { readonly type: 'set_rules'; readonly unlimitedInventory: boolean }
  | {
      readonly type: 'travel_portal';
      readonly portalId: string;
      readonly confirmOneWay?: boolean | undefined;
    }
  | { readonly type: 'abandon' };

/** 명령 거부 사유 */
export type RejectionReason =
  | 'game_over'
  | 'out_of_bounds'
  | 'blocked_by_wall'
  | 'not_on_exit'
  | 'no_stairs'
  | 'no_item_here'
  | 'inventory_full'
  | 'item_not_found'
  | 'item_not_salvageable'
  | 'item_not_usable'
  | 'item_not_equippable'
  | 'cannot_rest_in_danger'
  | 'already_full_hp'
  | 'skill_not_found'
  | 'skill_already_learned'
  | 'skill_on_cooldown'
  | 'insufficient_resource'
  | 'no_target'
  | 'no_ranged_weapon'
  | 'out_of_range'
  | 'no_line_of_sight'
  | 'objective_incomplete'
  | 'gate_sealed'
  | 'confirmation_required'
  | 'no_encounter_here'
  | 'invalid_command';

/** 명령 거부 결과 (턴과 RNG를 소비하지 않음) */
export interface GameRejection {
  readonly ok: false;
  readonly reason: RejectionReason;
  readonly message: string;
}

/** 권위 있는 게임 상태 */
export interface GameState {
  readonly runId: string;
  readonly version: string;
  readonly schemaVersion: number;
  readonly contentVersion: string;
  readonly seed: string;
  readonly rng: RngState;
  readonly turn: number;
  readonly status: GameStatus;
  readonly classId: string;
  readonly className: string;
  readonly scenarioId: string;
  readonly scenarioName: string;
  readonly relicRequired: boolean;
  readonly relicCollected: boolean;
  readonly relicName: string;
  readonly totalFloors: number;
  readonly currentFloor: number;
  readonly maxFloorReached: number;
  readonly defeatedBossIds: readonly string[];
  readonly collectedSeals?: readonly string[] | undefined;
  readonly citadelStages?: Readonly<Record<string, number>> | undefined;
  readonly visitedNodeIds?: readonly string[] | undefined;
  /** 과거 입력을 처음부터 재생할 때만 깊이 기반 물품 ID를 쓴다. 상태 저장은 복원 시 중복을 분리한다. */
  readonly replayDepthItems?: true | undefined;
  readonly enhancedFinalChallenge?: boolean | undefined;
  readonly deathCause?: DeathCause | undefined;
  readonly observedBoss?: ObservedBossSnapshot | undefined;
  readonly pendingBossReward?: PendingBossReward | undefined;
  readonly pendingMajorRewards?: readonly QueuedMajorReward[] | undefined;
  readonly rewardHistory?: MajorRewardHistory | undefined;
  readonly reforgeEnabled?: boolean | undefined;
  readonly reforgeShards?: number | undefined;
  readonly unlimitedInventory?: boolean | undefined;
  readonly floors: readonly FloorState[];
  readonly player: Actor;
  readonly visible: readonly (readonly boolean[])[];
  readonly eventLog: readonly GameEvent[];
}

/** 상태 전이 결과 */
export type GameStepResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly events: readonly GameEvent[];
    }
  | GameRejection;

/** 두 좌표가 동일한지 비교합니다. */
export function sameCoord(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y;
}

/** 체비쇼프 거리(8방향 격자 거리)를 계산합니다. */
export function chebyshevDistance(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** 좌표가 맵 범위 내인지 확인합니다. */
export function inBounds(
  map: Pick<DungeonMap, 'width' | 'height'>,
  pos: Coord,
): boolean {
  return pos.x >= 0 && pos.x < map.width && pos.y >= 0 && pos.y < map.height;
}

/** 주어진 방향만큼 이동한 좌표를 반환합니다. */
export function offsetCoord(pos: Coord, dir: Direction): Coord {
  const delta = DIRECTION_DELTAS[dir];
  return { x: pos.x + delta.x, y: pos.y + delta.y };
}
