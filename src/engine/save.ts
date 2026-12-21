import { formSchema, stature } from './stature.ts';
import { companySchema } from './company.ts';
import { z } from 'zod';
import { GameEventSchema } from './events.ts';
import {
  ActorStatsSchema,
  CoordSchema,
  DeathCauseSchema,
  ForgeTierSchema,
  ObservedBossSchema,
  StatusSourceSchema,
} from './stateSchemas.ts';
import { createEmptyMajorRewardHistory } from './loot.ts';
import { SAVE_SCHEMA_VERSION } from './step.ts';
import { coverKinds, type GameState, type ItemInstance, type Surface } from './types.ts';

const ItemInstanceSchema = z.object({
  id: z.string(),
  defId: z.string(),
  name: z.string(),
  kind: z.enum(['consumable', 'weapon', 'armor']),
  weaponType: z.enum(['melee', 'dagger', 'katana', 'bow', 'staff']).optional(),
  buoyant: z.literal(true).optional(),
  armorWeight: z.enum(['light', 'medium', 'heavy', 'robe']).optional(),
  range: z.number().int().min(1).optional(),
  rarity: z.enum(['common', 'magic', 'rare', 'unique']).optional(),
  affixIds: z.array(z.string()).optional(),
  healAmount: z.number().optional(),
  manaAmount: z.number().optional(),
  cleansesStatuses: z.boolean().optional(),
  attackBonus: z.number().optional(),
  meleePowerBonus: z.number().optional(),
  rangedPowerBonus: z.number().optional(),
  spellPowerBonus: z.number().optional(),
  strBonus: z.number().optional(),
  dexBonus: z.number().optional(),
  intBonus: z.number().optional(),
  defenseBonus: z.number().optional(),
  maxHpBonus: z.number().optional(),
  maxManaBonus: z.number().optional(),
  maxStaminaBonus: z.number().optional(),
  onHitStatusId: z.string().optional(),
  onHitStatusDuration: z.number().optional(),
  onHitStatusChance: z.number().optional(),
  onKillHealHp: z.number().optional(),
  onKillGainMana: z.number().optional(),
  poisonResist: z.number().optional(),
  fireResist: z.number().optional(),
  extraMeleeHit: z.number().optional(),
  shootPierceCount: z.number().optional(),
  aoeRadiusBonus: z.number().optional(),
  description: z.string(),
});

const PendingBossRewardSchema = z.object({
  bossId: z.string(),
  bossName: z.string(),
  choices: z.array(ItemInstanceSchema),
  shardAlternative: z.number().int().positive().optional(),
});

const ForgeTierOfferSchema = z.object({
  tier: ForgeTierSchema,
  cost: z.number().int().positive(),
  choices: z.array(ItemInstanceSchema).min(2).max(3),
});
const FloorForgeSchema = z.object({
  id: z.string(),
  pos: CoordSchema,
  stage: z.number().int().min(1),
  remainingUses: z.number().int().min(0).max(1),
  offers: z.array(ForgeTierOfferSchema).length(3),
});

const MajorRewardHistorySchema = z.object({
  acquired: z
    .array(
      z.object({
        defId: z.string(),
        signature: z.string().max(2048),
        isUnique: z.boolean(),
      }),
    )
    .max(64),
  presentedSignatures: z.array(z.string().max(2048)).max(64),
  declinedSignatures: z.array(z.string().max(2048)).max(64),
});

const QueuedMajorRewardSchema = z.object({
  reward: PendingBossRewardSchema,
  requiredEnemyIds: z.array(z.string()).optional(),
});

const ActiveStatusSchema = z.object({
  statusId: z.string(),
  remainingTurns: z.number().int().min(1),
  source: StatusSourceSchema.optional(),
});

const ActorSchema = z.object({
  form: formSchema.optional(),
  stature: stature.optional(),
  company: companySchema.optional(),
  flight: z.enum(['hover', 'dive']).optional(),
  id: z.string(),
  kind: z.string().min(1),
  name: z.string(),
  pos: CoordSchema,
  hp: z.number().int().min(0),
  maxHp: z.number().int().min(1),
  stamina: z.number().int().min(0),
  maxStamina: z.number().int().min(0),
  mana: z.number().int().min(0),
  maxMana: z.number().int().min(0),
  baseMaxHp: z.number().int().min(1).optional(),
  baseMaxStamina: z.number().int().min(0).optional(),
  baseMaxMana: z.number().int().min(0).optional(),
  stats: ActorStatsSchema.optional(),
  attack: z.number().int(),
  defense: z.number().int(),
  fireResist: z.number().int().optional(),
  poisonResist: z.number().int().optional(),
  fovRadius: z.number().int().min(1),
  level: z.number().int().min(1),
  xp: z.number().int().min(0),
  nextLevelXp: z.number().int().min(0),
  xpValue: z.number().int().optional(),
  gold: z.number().int().min(0).optional(),
  tier: z.enum(['minion', 'elite', 'boss']).optional(),
  isBoss: z.boolean().optional(),
  eliteTrait: z.enum(['berserk', 'regenerating', 'venomous', 'warded']).optional(),
  isSummoned: z.boolean().optional(),
  isRespawned: z.boolean().optional(),
  summonCount: z.number().int().optional(),
  bossPhase: z.number().int().optional(),
  stunCooldown: z.number().int().min(0).optional(),
  pendingTelegraph: z
    .object({
      targetPos: CoordSchema,
      radius: z.number().int().min(0),
      damage: z.number().int().min(0),
      label: z.string(),
      turnsRemaining: z.number().int().min(0),
    })
    .optional(),
  lastSeenPlayerPos: CoordSchema.optional(),
  rangedRange: z.number().int().optional(),
  rangedDamage: z.number().int().optional(),
  inflictStatusId: z.string().optional(),
  inflictDuration: z.number().int().optional(),
  skills: z.array(z.string()),
  learnedSkills: z.array(z.string()).optional(),
  pendingSkillChoices: z
    .array(
      z.object({
        level: z.number().int().min(2),
        choices: z.array(z.string()),
      }),
    )
    .optional(),
  cooldowns: z.record(z.string(), z.number().int()),
  statuses: z.array(ActiveStatusSchema),
  inventory: z.array(ItemInstanceSchema),
  equippedWeapon: ItemInstanceSchema.nullable(),
  equippedArmor: ItemInstanceSchema.nullable(),
});

const TileKindSchema = z.enum([
  'wall',
  'floor',
  'stairs_down',
  'stairs_up',
  'stairs_exit',
  'fire_trap',
  'poison_cloud',
  'spike_trap',
]);

const FloorEncounterSchema = z.object({
  id: z.string(),
  defId: z.string(),
  name: z.string(),
  description: z.string(),
  pos: CoordSchema,
  resolved: z.boolean(),
  choiceId: z.string().min(1).optional(),
  riskHint: z.string().optional(),
  rewardCategory: z.string().optional(),
});

const FloorPortalSchema = z.object({
  landmark: z.literal('keep').optional(),
  id: z.string(),
  edgeId: z.string(),
  label: z.string(),
  pos: CoordSchema,
  targetNodeId: z.string(),
  bidirectional: z.boolean(),
  oneWayWarning: z.string().optional(),
  requiredSealCount: z.number().int().optional(),
  requiredBossIds: z.array(z.string()).optional(),
  themeHint: z.string().optional(),
  riskHint: z.string().optional(),
  rewardHint: z.string().optional(),
});

const ShopStockEntrySchema = z.object({
  item: ItemInstanceSchema,
  price: z.number().int().min(1),
  sold: z.boolean(),
});

const FloorShopSchema = z.object({
  id: z.string(),
  name: z.string(),
  pos: CoordSchema,
  stock: z.array(ShopStockEntrySchema),
});

// 큰 전장의 반복되는 바닥·벽·기억을 1칸 1문자로 보존한다. 표에 없는 문자나 과도한 확장은 허용하지 않는다.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** 종전의 이중 배열과 사전 압축 형식을 모두 같은 격자로 읽는다. */
function grid<T>(schema: z.ZodType<T>) {
  return z.union([z.array(z.array(schema)), z.strictObject({
    values: z.array(schema).min(1).max(alphabet.length), rows: z.array(z.string().min(1).max(100)).min(1).max(100),
  }).transform(/** 사전 색인을 행 순서로 풀고 미정의 코드가 나오면 저장 검증을 실패시킨다. */ ({ values, rows }, ctx) => {
    const result: T[][] = [];
    for (const row of rows) {
      const cells: T[] = [];
      for (const code of row) {
        const value = values[alphabet.indexOf(code)];
        if (value === undefined) {
          ctx.addIssue({ code: 'custom', message: '지도 색인 범위 초과' });
          return z.NEVER;
        }
        cells.push(value);
      }
      result.push(cells);
    }
    return result;
  })]);
}

/** 한 격자에는 한 종류의 값만 있다. 평지의 속성 순서가 달라도 높이와 천장이 같으면 한 번만 쓴다. */
function gridKey(cell: string | boolean | Surface) {
  if (typeof cell !== 'object') return cell;
  if (cell.cover || cell.crossing || cell.riseX || cell.riseY) return JSON.stringify(cell);
  return cell.ceiling === null ? cell.level : cell.level + '/' + cell.ceiling;
}

/** 정적 값만 압축한다. 사전에 없는 표면 종류가 많거나 큰 격자는 원래 배열로 쓴다. */
function compactGrid<T extends string | boolean | Surface>(grid: readonly (readonly T[])[]) {
  if (grid.length > 100 || grid.some(/** 100칸을 넘는 행이 있으면 압축 형식을 쓰지 않는다. */ row => row.length > 100)) return grid;
  const values: T[] = [];
  const indices = new Map<string | number | boolean, number>();
  const rows = grid.map(
    /** 격자의 행 경계를 유지한 채 색인 문자열로 바꾼다. */
    row => row.map(
      /** 처음 만난 값에만 사전 번호를 부여하고 같은 값은 기존 코드를 쓴다. */
      cell => {
        const key = gridKey(cell);
        let index = indices.get(key);
        if (index === undefined) {
          index = values.length;
          indices.set(key, index);
          values.push(cell);
        }
        return alphabet[index];
      }).join(''));
  return values.length > alphabet.length ? grid : { values, rows };
}

const FloorStateSchema = z.object({
  depth: z.number().int().min(1),
  equipmentStage: z.number().int().min(1).optional(),
  biome: z.enum(['crypt', 'fungal_cavern', 'obsidian_sanctum']),
  zoneId: z.string().optional(),
  zoneName: z.string().optional(),
  nodeId: z.string().optional(),
  isHub: z.boolean().optional(),
  grantsSealId: z.string().optional(),
  citadelId: z.string().optional(),
  citadelStage: z.number().int().min(1).optional(),
  portals: z.array(FloorPortalSchema).optional(),
  gateBossId: z.string().optional(),
  initialEnemyBudget: z.number().int().min(0).optional(),
  respawnEnabled: z.boolean().optional(),
  respawnTurnCounter: z.number().int().min(0).optional(),
  respawnCount: z.number().int().min(0).optional(),
  respawnMaxTotal: z.number().int().min(0).optional(),
  map: z.object({
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    tiles: grid(TileKindSchema),
    ground: grid(z.strictObject({
      level: z.number().finite(), ceiling: z.number().finite().nullable(),
      crossing: z.literal(true).optional(), cover: z.enum(coverKinds).optional(),
      riseX: z.number().min(-1).max(1), riseY: z.number().min(-1).max(1),
    }).refine(
      /** 천장이 있는 칸은 경사면의 가장 높은 모서리보다 높아야 한다. */
      s => s.ceiling === null || s.ceiling > s.level + (Math.abs(s.riseX) + Math.abs(s.riseY)) / 2)).optional(),
    startPos: CoordSchema,
    stairsUpPos: CoordSchema.optional(),
    stairsDownPos: CoordSchema.optional(),
    exitPos: CoordSchema.optional(),
  }),
  enemies: z.array(ActorSchema),
  groundItems: z.array(
    z.object({
      item: ItemInstanceSchema,
      pos: CoordSchema,
    }),
  ),
  encounters: z.array(FloorEncounterSchema),
  shop: FloorShopSchema.optional(),
  forge: FloorForgeSchema.optional(),
  relicPos: CoordSchema.optional(),
  explored: grid(z.boolean()),
});

const SaveStateSchema = z.object({
  runId: z.string().min(1),
  version: z.string(),
  schemaVersion: z.number().int(),
  contentVersion: z.string(),
  seed: z.string().min(1),
  rng: z.object({
    seed: z.string(),
    state: z.number().int(),
  }),
  turn: z.number().int().min(0),
  status: z.enum(['playing', 'victory', 'defeat', 'abandoned']),
  classId: z.string(),
  className: z.string(),
  scenarioId: z.string(),
  scenarioName: z.string(),
  relicRequired: z.boolean(),
  relicCollected: z.boolean(),
  relicName: z.string(),
  totalFloors: z.number().int().min(1),
  currentFloor: z.number().int().min(1),
  maxFloorReached: z.number().int().min(1),
  defeatedBossIds: z.array(z.string()),
  collectedSeals: z.array(z.string()).optional(),
  citadelStages: z.record(z.string(), z.number().int().min(1)).optional(),
  visitedNodeIds: z.array(z.string()).optional(),
  replayDepthItems: z.literal(true).optional(),
  enhancedFinalChallenge: z.boolean().optional(),
  deathCause: DeathCauseSchema.optional(),
  observedBoss: ObservedBossSchema.optional(),
  unlimitedInventory: z.boolean().optional(),
  pendingBossReward: PendingBossRewardSchema.optional(),
  pendingMajorRewards: z.array(QueuedMajorRewardSchema).max(64).optional(),
  rewardHistory: MajorRewardHistorySchema.optional(),
  reforgeEnabled: z.boolean().default(false),
  reforgeShards: z.number().int().min(0).default(0),
  floors: z.array(FloorStateSchema).min(1),
  player: ActorSchema,
  visible: grid(z.boolean()),
  eventLog: z.array(GameEventSchema),
});

export type LoadSaveResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly message: string };

/** 기본은 원래 격자를 유지한 JSON이다. compact를 켜면 지도·탐색·시야 격자에 사전 압축을 시도한다. */
export function serializeSave(state: GameState, compact = false): string {
  if (!compact) return JSON.stringify(state);
  const floors = state.floors.map(
    /** 층별 탐색 기록과 지도 격자를 저장용으로 복사·압축한다. */
    f => ({ ...f, explored: compactGrid(f.explored),
      map: { ...f.map, tiles: compactGrid(f.map.tiles), ground: f.map.ground && compactGrid(f.map.ground) },
    }));
  return JSON.stringify({ ...state, floors, visible: compactGrid(state.visible) });
}

/** 저장된 격자의 행 수와 각 행의 폭을 지도 크기와 대조한다. */
function matchesGridDimensions(
  grid: readonly (readonly unknown[])[],
  { width, height }: { readonly width: number; readonly height: number },
): boolean {
  return grid.length === height && grid.every(/** 행 길이가 하나라도 다르면 불완전한 지도로 본다. */ (row) => row.length === width);
}

/**
 * 저장 JSON의 구조와 층별 격자 크기를 검증한다. 직전 스키마는 재련을 비활성화하고 조각 0개로 옮긴다.
 * 지원하지 않는 버전과 손상된 데이터는 실패 원인을 담은 결과로 반환한다.
 */
export function readStoredGame(raw: string): LoadSaveResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return { ok: false, message: '저장 데이터가 올바른 JSON 형식이 아닙니다.' };
  }

  const parsed = SaveStateSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      message: `저장 데이터 구조 검증 실패: ${parsed.error.issues[0]?.message ?? '알 수 없는 오류'}`,
    };
  }

  const canMigrateFromPrevious = parsed.data.schemaVersion === SAVE_SCHEMA_VERSION - 1;
  if (parsed.data.schemaVersion !== SAVE_SCHEMA_VERSION && !canMigrateFromPrevious) {
    return {
      ok: false,
      message: `호환되지 않는 저장 버전입니다 (저장: v${parsed.data.schemaVersion}, 현재: v${SAVE_SCHEMA_VERSION}).`,
    };
  }

  const floor = parsed.data.floors[parsed.data.currentFloor - 1];
  if (!floor) {
    return {
      ok: false,
      message: '저장된 현재 층 번호가 유효 범위를 벗어났습니다.',
    };
  }

  for (const savedFloor of parsed.data.floors) {
    const { map, explored } = savedFloor;
    if (map.ground && !matchesGridDimensions(map.ground, map) ||
      !matchesGridDimensions(map.tiles, map) || !matchesGridDimensions(explored, map)) {
      return { ok: false, message: '저장된 지도와 탐색 격자의 크기가 일치하지 않습니다.' };
    }
  }
  if (!matchesGridDimensions(parsed.data.visible, floor.map)) {
    return { ok: false, message: '저장된 가시성 격자의 크기가 현재 층과 일치하지 않습니다.' };
  }

  return {
    ok: true,
    state: {
      ...parsed.data,
      schemaVersion: SAVE_SCHEMA_VERSION,
      reforgeEnabled: canMigrateFromPrevious ? false : parsed.data.reforgeEnabled,
      reforgeShards: canMigrateFromPrevious ? 0 : parsed.data.reforgeShards,
      rewardHistory: parsed.data.rewardHistory ?? createEmptyMajorRewardHistory(),
    },
  };
}

/**
 * 깊이가 같은 지역의 구 저장에서 한 ID를 여러 물품이 쓰던 경우를 분리한다.
 * 기존 명령이 가리킨 첫 가방 개체를 우선한다. 이미 팔린 재고와 사건 이력은 소유물이 아니다.
 */
export function separateGraphItems(state: GameState): GameState {
  if (!state.visitedNodeIds) return state;
  const used = new Set<string>();
  const next = new Map<string, number>();
  /** 중복된 두 번째 물품부터 순번을 붙인다. 다시 읽을 때도 이미 분리한 개체를 구별한다. */
  function separate(item: ItemInstance) {
    const { id } = item;
    if (!used.has(id)) {
      used.add(id);
      return item;
    }
    let index = next.get(id) ?? 2;
    while (used.has(id + '~' + index)) index++;
    const distinct = id + '~' + index;
    next.set(id, index + 1);
    used.add(distinct);
    return { ...item, id: distinct };
  }
  const { player } = state;
  const inventory = player.inventory.map(separate);
  const equippedWeapon = player.equippedWeapon && separate(player.equippedWeapon);
  const equippedArmor = player.equippedArmor && separate(player.equippedArmor);
  const floors = [...state.floors];
  // 과거에 본 다른 지역의 보관 상태가 현재 위치의 ID를 바꾸지 않도록 현재 층부터 복구한다.
  const here = state.currentFloor - 1;
  const other = [...floors.keys()].filter(/** 복원 중인 층을 두 번 세지 않는다. */ index => index !== here);
  for (const index of [here, ...other]) {
    const floor = floors[index];
    if (!floor) continue;
    const groundItems = floor.groundItems.map(/** 바닥의 위치와 순서를 유지한다. */
      entry => ({ ...entry, item: separate(entry.item) }));
    const shop = floor.shop && { ...floor.shop, stock: floor.shop.stock.map(
      /** 구매한 상품과 판매 이력은 같은 ID여도 하나의 개체다. */
      entry => entry.sold ? entry : { ...entry, item: separate(entry.item) }) };
    floors[index] = { ...floor, groundItems, shop };
  }
  return next.size ? { ...state, floors, player: { ...player, inventory, equippedWeapon, equippedArmor } } : state;
}

/** 클래식 상태 저장을 검증하고 중복된 그래프 물품을 구분한다. 모험은 벨트와 발밑 교환 검증을 먼저 한다. */
export function deserializeSave(raw: string): LoadSaveResult {
  const parsed = readStoredGame(raw);
  if (!parsed.ok) return parsed;
  if (parsed.state.replayDepthItems) return { ok: false, message: '모험 입력 재생 중인 저장입니다.' };
  return { ok: true, state: separateGraphItems(parsed.state) };
}
