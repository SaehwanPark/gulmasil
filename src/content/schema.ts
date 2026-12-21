import { longbow, masters, salvoPower } from './masters.ts';
import { validPatrol } from './patrol.ts';
import { formSchema, wingOf } from '../engine/stature.ts';
import { clues, clueError } from './clues.ts';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export const StatusDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  preventsAction: z.boolean(),
  damagePerTurn: z.number().int().min(0),
  defenseBonus: z.number().int(),
});

export const SkillEffectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('damage'),
    damageType: z.enum(['physical', 'fire', 'poison']),
    powerMultiplier: z.number().positive().optional(),
    flatDamage: z.number().int().min(0).optional(),
    armorPierce: z.number().min(0).max(1).optional(),
    resetCooldownOnKill: z.literal(true).optional(),
    bonusVsStatusId: z.string().min(1).optional(),
    bonusVsStatusMultiplier: z.number().positive().optional(),
  }),
  z.object({
    type: z.literal('knockback'),
    distance: z.number().int().min(1).max(5),
  }),
  z.object({
    type: z.literal('apply_status'),
    statusId: z.string().min(1),
    duration: z.number().int().min(1),
    probability: z.number().min(0).max(1),
  }),
  z.object({
    type: z.literal('heal'),
    amount: z.number().int().min(1),
  }),
  z.object({
    type: z.literal('guard'),
    style: z.enum(['deflect', 'shield']),
    bonusPerfectMs: z.number().int().min(0).max(120).optional(),
    riposteMultiplier: z.number().min(1).max(2).optional(),
  }),
  z.object({
    type: z.literal('multi_hit'),
    multipliers: z.array(z.number().positive()).min(2).max(5),
    armorPierce: z.number().min(0).max(1).default(0),
    finisherArmorPierce: z.number().min(0).max(1).default(0.35),
  }),
  z.object({
    type: z.literal('dash'),
    maxDistance: z.number().positive().max(6),
    windupMs: z.number().int().min(0).max(1000).default(220),
    staggerMs: z.number().int().min(0).max(2000).default(720),
  }),
]);

export const SkillAoeSchema = z.discriminatedUnion('shape', [
  z.object({
    shape: z.literal('around_self'),
    radius: z.number().int().min(1).max(3).default(1),
  }),
  z.object({
    shape: z.literal('cleave'),
    width: z.number().int().min(1).max(5).default(3),
    allowEmptyTile: z.boolean().default(true),
  }),
  z.object({
    shape: z.literal('line_pierce'),
    maxTargets: z.number().int().min(1).max(10).optional(),
    allowEmptyTile: z.boolean().default(true),
  }),
  z.object({
    shape: z.literal('burst'),
    radius: z.number().int().min(1).max(3),
    allowEmptyTile: z.boolean().default(true),
  }),
  z.object({
    shape: z.literal('visible_multi'),
    maxTargets: z.number().int().min(1).max(8),
  }),
]);

export const SkillDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  target: z.enum(['self', 'adjacent_enemy', 'ranged_enemy']),
  delivery: z.enum(['melee', 'ranged', 'spell']).optional(),
  aoe: SkillAoeSchema.optional(),
  range: z.number().int().min(0),
  requiresLos: z.boolean(),
  cost: z.object({
    stamina: z.number().int().min(0),
    mana: z.number().int().min(0),
  }),
  cooldown: z.number().int().min(0),
  effects: z.array(SkillEffectSchema).min(1),
});

/** Explicit rarity and first progression stage for a major reward candidate. */
export const MajorRewardOptionSchema = z.object({
  itemId: z.string().min(1),
  rarity: z.enum(['common', 'magic', 'rare', 'unique']),
  minStage: z.number().int().min(1),
});

export const EnemyDefinitionSchema = z.object({
  adventureForm: formSchema.optional(),
  wingCourse: z.enum(['mine', 'doors', 'prison', 'fort']).optional(),
  silhouette: z.enum(['guardian', 'queen', 'overlord', 'spider', 'beetle', 'cap', 'ooze', 'beast', 'spirit', 'flame', 'archer', 'mage', 'shield', 'soldier']).optional(),
  material: z.enum(['organic', 'bone', 'metal', 'stone', 'ethereal', 'slime']).optional(),
  id: z.string().min(1),
  name: z.string().min(1),
  maxHp: z.number().int().min(1),
  attack: z.number().int().min(0),
  defense: z.number().int().min(0),
  fovRadius: z.number().int().min(1),
  xpValue: z.number().int().min(0),
  minDepth: z.number().int().min(1),
  rangedRange: z.number().int().min(0),
  rangedDamage: z.number().int().min(0),
  fireResist: z.number().int().min(0).optional(),
  poisonResist: z.number().int().min(0).optional(),
  inflictStatusId: z.string().min(1).optional(),
  inflictDuration: z.number().int().min(1).optional(),
  isBoss: z.boolean().optional(),
  role: z
    .enum(['melee', 'ranged', 'charger', 'summoner', 'support', 'area_control'])
    .optional(),
  summonEnemyId: z.string().min(1).optional(),
  telegraphCooldown: z.number().int().min(1).optional(),
  telegraphDamage: z.number().int().min(1).optional(),
  telegraphRadius: z.number().int().min(0).max(3).optional(),
  bossRewardIds: z.array(z.string().min(1)).optional(),
  majorRewardOptions: z.array(MajorRewardOptionSchema).min(1).optional(),
});

export const AffixDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slot: z.enum(['prefix', 'suffix']),
  appliesTo: z.array(z.enum(['weapon', 'armor'])).min(1),
  weaponTypes: z.array(z.enum(['melee', 'dagger', 'katana', 'bow', 'staff'])).optional(),
  minDepth: z.number().int().min(1).default(1),
  weight: z.number().int().min(1).default(10),
  exclusiveGroup: z.string().min(1).optional(),
  attackBonus: z.number().int().min(1).optional(),
  attackBonusRange: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
  meleePowerBonus: z.number().int().min(1).optional(),
  rangedPowerBonus: z.number().int().min(1).optional(),
  spellPowerBonus: z.number().int().min(1).optional(),
  strBonus: z.number().int().min(1).optional(),
  dexBonus: z.number().int().min(1).optional(),
  intBonus: z.number().int().min(1).optional(),
  defenseBonus: z.number().int().min(1).optional(),
  defenseBonusRange: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
  maxHpBonus: z.number().int().min(1).optional(),
  maxHpBonusRange: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
  maxManaBonus: z.number().int().min(1).optional(),
  maxStaminaBonus: z.number().int().min(1).optional(),
  onHitStatusId: z.string().min(1).optional(),
  onHitStatusDuration: z.number().int().min(1).optional(),
  onHitStatusChance: z.number().min(0).max(1).optional(),
  onKillHealHp: z.number().int().min(1).optional(),
  onKillGainMana: z.number().int().min(1).optional(),
  poisonResist: z.number().int().min(1).optional(),
  fireResist: z.number().int().min(1).optional(),
});

export const ItemDefinitionSchema = z.object({
  meleeStyle: z.enum(['sword', 'dagger', 'katana', 'heavy']).optional(),
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['consumable', 'weapon', 'armor']),
  weaponType: z.enum(['melee', 'dagger', 'katana', 'bow', 'staff']).optional(),
  buoyant: z.literal(true).optional(),
  armorWeight: z.enum(['light', 'medium', 'heavy', 'robe']).optional(),
  range: z.number().int().min(1).optional(),
  isUnique: z.boolean().optional(),
  forgeOnly: z.boolean().optional(),
  healAmount: z.number().int().min(1).optional(),
  manaAmount: z.number().int().min(1).optional(),
  cleansesStatuses: z.boolean().optional(),
  attackBonus: z.number().int().min(1).optional(),
  meleePowerBonus: z.number().int().min(1).optional(),
  rangedPowerBonus: z.number().int().min(1).optional(),
  spellPowerBonus: z.number().int().min(1).optional(),
  strBonus: z.number().int().min(1).optional(),
  dexBonus: z.number().int().min(1).optional(),
  intBonus: z.number().int().min(1).optional(),
  defenseBonus: z.number().int().min(1).optional(),
  maxHpBonus: z.number().int().min(1).optional(),
  maxManaBonus: z.number().int().min(1).optional(),
  maxStaminaBonus: z.number().int().min(1).optional(),
  onHitStatusId: z.string().min(1).optional(),
  onHitStatusDuration: z.number().int().min(1).optional(),
  onHitStatusChance: z.number().min(0).max(1).optional(),
  onKillHealHp: z.number().int().min(1).optional(),
  onKillGainMana: z.number().int().min(1).optional(),
  poisonResist: z.number().int().min(1).optional(),
  fireResist: z.number().int().min(1).optional(),
  extraMeleeHit: z.number().int().min(1).max(2).optional(),
  shootPierceCount: z.number().int().min(1).max(3).optional(),
  aoeRadiusBonus: z.number().int().min(1).max(2).optional(),
  minDepth: z.number().int().min(1),
  description: z.string().min(1),
}).superRefine(/** 대장간 전용 표시가 고유 무기·방어구 이외에 붙으면 해당 필드에 오류를 남긴다. */ (item, ctx) => {
  if (item.forgeOnly && (!item.isUnique || item.kind === 'consumable')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['forgeOnly'],
      message: '대장간 전용 아이템은 고유 무기 또는 방어구여야 합니다.',
    });
  }
});

export const EncounterChoiceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  hpCost: z.number().int().min(0),
  staminaCost: z.number().int().min(0),
  attackBonus: z.number().int().min(0).optional(),
  grantStatusId: z.string().min(1).optional(),
  grantStatusDuration: z.number().int().min(1).optional(),
  inflictStatusId: z.string().min(1).optional(),
  inflictStatusDuration: z.number().int().min(1).optional(),
  grantItemIds: z.array(z.string().min(1)).optional(),
  rewardPoolIds: z.array(z.string().min(1)).optional(),
  majorRewardOptions: z.array(MajorRewardOptionSchema).min(1).optional(),
  rewardCount: z.number().int().min(1).max(3).default(3),
  spawnEnemyIds: z.array(z.string().min(1)).optional(),
  setEnhancedChallenge: z.boolean().optional(),
  xpReward: z.number().int().min(0),
});

export const EncounterDefinitionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    targetFloor: z.number().int().min(1).optional(),
    floorRange: z
      .tuple([z.number().int().min(1), z.number().int().min(1)])
      .optional(),
    zoneIds: z.array(z.string().min(1)).optional(),
    weight: z.number().positive().default(1),
    maxOccurrences: z.number().int().min(1).optional(),
    roomRole: z.enum(['any', 'alcove', 'open', 'side']).optional(),
    riskHint: z.string().min(1).optional(),
    rewardCategory: z.string().min(1).optional(),
    choices: z.array(EncounterChoiceSchema).min(1),
  })
  .superRefine(/** 배치할 층 조건이 없거나 시작과 끝이 뒤집힌 조우를 거부한다. */ (enc, ctx) => {
    if (enc.targetFloor === undefined && enc.floorRange === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'targetFloor 또는 floorRange 중 하나는 필수입니다.',
        path: ['targetFloor'],
      });
    }
    if (enc.floorRange && enc.floorRange[0] > enc.floorRange[1]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'floorRange의 시작 층이 끝 층보다 클 수 없습니다.',
        path: ['floorRange'],
      });
    }
  });

export const ScenarioZoneSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  biome: z.enum(['crypt', 'fungal_cavern', 'obsidian_sanctum']),
  floorRange: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  mapWidth: z.number().int().min(20).max(96).default(48),
  mapHeight: z.number().int().min(16).max(96).default(36),
  targetRooms: z.number().int().min(4).max(30).default(11),
  roomSizeRange: z
    .tuple([z.number().int().min(3), z.number().int().max(15)])
    .optional(),
  enemyBudget: z.number().int().min(1).max(30).optional(),
  hazardBudget: z.number().int().min(0).max(20).optional(),
  enemyPool: z.array(z.string().min(1)).optional(),
  bossFloor: z.number().int().min(1).optional(),
  bossEnemyId: z.string().min(1).optional(),
  gateSealedUntilBossDefeated: z.boolean().optional(),
  shopPlacement: z.enum(['second_floor', 'seeded_non_boss', 'none']).optional(),
  forgePlacement: z.enum(['second_floor', 'seeded_non_boss', 'none']).optional(),
  encounterBudget: z.number().int().min(0).max(5).optional(),
});

const room = z.enum(['hall', 'workshop', 'camp']);
export const ScenarioNodeSchema = z.object({
  eliteGuard: z.literal(true).optional(),
  stairsChoice: z.string().min(1).optional(),
  crossing: z.literal(true).optional(),
  settlement: z.boolean().optional(),
  sideEntry: z.string().min(1).optional(),
  rooms: z.tuple([room, room]).optional(),
  adventurePatrol: z.enum(['summit', 'valley']).optional(),
  adventureRoost: z.string().min(1).optional(),
  adventureFlight: z.string().min(1).optional(),
  adventureLayout: z.enum(['sanctuary', 'pass', 'village']).optional(),
  id: z.string().min(1),
  name: z.string().min(1),
  biome: z.enum(['crypt', 'fungal_cavern', 'obsidian_sanctum']).default('crypt'),
  depthLevel: z.number().int().min(1).default(1),
  mapWidth: z.number().int().min(20).max(96).default(36),
  mapHeight: z.number().int().min(16).max(96).default(26),
  targetRooms: z.number().int().min(3).max(30).default(8),
  roomSizeRange: z
    .tuple([z.number().int().min(3), z.number().int().max(15)])
    .optional(),
  enemyBudget: z.number().int().min(0).max(30).optional(),
  hazardBudget: z.number().int().min(0).max(20).optional(),
  enemyPool: z.array(z.string().min(1)).optional(),
  encounterIds: z.array(z.string().min(1)).optional(),
  encounterBudget: z.number().int().min(0).max(5).optional(),
  bossEnemyId: z.string().min(1).optional(),
  gateSealedUntilBossDefeated: z.boolean().optional(),
  placeShop: z.boolean().optional(),
  placeForge: z.boolean().optional(),
  isHub: z.boolean().optional(),
  isExit: z.boolean().optional(),
  grantsSealId: z.string().min(1).optional(),
  citadelId: z.string().min(1).optional(),
  themeHint: z.string().min(1).optional(),
  riskHint: z.string().min(1).optional(),
  rewardHint: z.string().min(1).optional(),
});

export const ScenarioEdgeSchema = z.object({
  id: z.string().min(1),
  fromNodeId: z.string().min(1),
  toNodeId: z.string().min(1),
  label: z.string().min(1),
  bidirectional: z.boolean().default(true),
  oneWayWarning: z.string().min(1).optional(),
  entrySide: z.enum(['west', 'east']).optional(),
  requiredBossIds: z.array(z.string().min(1)).optional(),
  requiredSealCount: z.number().int().min(1).optional(),
});

export const ScenarioGraphSchema = z.object({
  clues: clues.optional(),
  briefing: z.array(z.strictObject({
    speaker: z.string().min(1), kind: z.string().min(1), message: z.string().min(1),
    x: z.number().int().min(6).max(14), y: z.number().int().min(17).max(19),
  })).min(1).optional(),
  startNodeId: z.string().min(1),
  nodes: z.array(ScenarioNodeSchema).min(1),
  edges: z.array(ScenarioEdgeSchema),
});

export const ScenarioDefinitionSchema = z.object({
  adventureCourse: z.enum(['ledge', 'court', 'pulse', 'bridge', 'market', 'route', 'depths', 'stroll']).optional(),
  classic: z.boolean().optional(),
  adventure: z.boolean().optional(),
  adventurePatrol: z.enum(['den', 'hive']).optional(),
  adventureIntro: z.string().min(1).optional(),
  adventureAttackRecoveryMs: z.number().int().min(400).max(2400).optional(),
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  totalFloors: z.number().int().min(1),
  reforgeEnabled: z.boolean().optional(),
  relicRequired: z.boolean().optional(),
  relicFloor: z.number().int().min(1),
  relicName: z.string().min(1),
  bossEnemyId: z.string().min(1).optional(),
  encounterIds: z.array(z.string().min(1)),
  zones: z.array(ScenarioZoneSchema).min(1).optional(),
  xpMultiplier: z.number().positive().max(5).optional(),
  goldMultiplier: z.number().positive().max(5).optional(),
  requiredSealsForVictory: z.number().int().min(1).optional(),
  graph: ScenarioGraphSchema.optional(),
});

export const SkillProgressionTierSchema = z.object({
  level: z.number().int().min(2),
  choices: z.array(z.string().min(1)).min(1),
});

export const ActorStatsSchema = z.object({
  str: z.number().int().min(0),
  dex: z.number().int().min(0),
  int: z.number().int().min(0),
});

export const ClassDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  maxHp: z.number().int().min(1),
  maxStamina: z.number().int().min(0),
  maxMana: z.number().int().min(0),
  attack: z.number().int().min(0),
  defense: z.number().int().min(0),
  stats: ActorStatsSchema.optional(),
  statGrowth: ActorStatsSchema.optional(),
  skillIds: z.array(z.string().min(1)).min(1),
  startingItemIds: z.array(z.string().min(1)),
  skillProgression: z.array(SkillProgressionTierSchema).optional(),
});

export type SkillAoe = z.infer<typeof SkillAoeSchema>;
export type StatusDefinition = z.infer<typeof StatusDefinitionSchema>;
export type SkillEffect = z.infer<typeof SkillEffectSchema>;
export type SkillDefinition = z.infer<typeof SkillDefinitionSchema>;
export type EnemyDefinition = z.infer<typeof EnemyDefinitionSchema>;
export type MajorRewardOption = z.infer<typeof MajorRewardOptionSchema>;
export type ContentItemDefinition = z.infer<typeof ItemDefinitionSchema>;
export type AffixDefinition = z.infer<typeof AffixDefinitionSchema>;
export type EncounterChoiceDefinition = z.infer<typeof EncounterChoiceSchema>;
export type EncounterDefinition = z.infer<typeof EncounterDefinitionSchema>;
export type ScenarioZoneDefinition = z.infer<typeof ScenarioZoneSchema>;
export type ScenarioNodeDefinition = z.infer<typeof ScenarioNodeSchema>;
export type ScenarioEdgeDefinition = z.infer<typeof ScenarioEdgeSchema>;
export type ScenarioGraphDefinition = z.infer<typeof ScenarioGraphSchema>;
export type ScenarioDefinition = z.infer<typeof ScenarioDefinitionSchema>;
export type SkillProgressionTier = z.infer<typeof SkillProgressionTierSchema>;
export type ClassDefinition = z.infer<typeof ClassDefinitionSchema>;

export interface ContentPack {
  readonly version: string;
  readonly statuses: ReadonlyMap<string, StatusDefinition>;
  readonly skills: ReadonlyMap<string, SkillDefinition>;
  readonly enemies: ReadonlyMap<string, EnemyDefinition>;
  readonly items: ReadonlyMap<string, ContentItemDefinition>;
  readonly affixes: ReadonlyMap<string, AffixDefinition>;
  readonly encounters: ReadonlyMap<string, EncounterDefinition>;
  readonly scenarios: ReadonlyMap<string, ScenarioDefinition>;
  readonly courtHeroes?: ReadonlyMap<string, ClassDefinition>;
  readonly classes: ReadonlyMap<string, ClassDefinition>;
}

export interface RawContentFiles {
  readonly statusesYaml: string;
  readonly skillsYaml: string;
  readonly enemiesYaml: string;
  readonly itemsYaml: string;
  readonly scenariosYaml: string;
  readonly classesYaml: string;
}

export class ContentValidationError extends Error {
  public readonly sourceFile: string;
  public readonly fieldPath: string;

  /** 잘못된 정의를 바로 찾도록 파일명과 필드 경로를 오류에 기록한다. */
  constructor(sourceFile: string, fieldPath: string, message: string) {
    super(`[${sourceFile} :: ${fieldPath}] ${message}`);
    this.name = 'ContentValidationError';
    this.sourceFile = sourceFile;
    this.fieldPath = fieldPath;
  }
}

/**
 * 보상별 참조와 진행 단계에서 생성 가능한 장비·접사 조합을 검증한다.
 * @throws 생성할 수 없는 후보의 파일과 필드를 담은 ContentValidationError.
 */
function validateMajorRewardOptions(
  sourceFile: string,
  fieldPath: string,
  options: readonly MajorRewardOption[],
  items: ReadonlyMap<string, ContentItemDefinition>,
  affixes: ReadonlyMap<string, AffixDefinition>,
): void {
  const seenItemIds = new Set<string>();
  for (let i = 0; i < options.length; i += 1) {
    const option = options[i]!;
    const item = items.get(option.itemId);
    const optionPath = `${fieldPath}[${i}]`;
    if (!item) {
      throw new ContentValidationError(
        sourceFile,
        `${optionPath}.itemId`,
        `존재하지 않는 주요 보상 아이템 참조입니다: "${option.itemId}"`,
      );
    }
    if (seenItemIds.has(option.itemId)) {
      throw new ContentValidationError(
        sourceFile,
        `${optionPath}.itemId`,
        `주요 보상 풀에 중복 아이템이 있습니다: "${option.itemId}"`,
      );
    }
    seenItemIds.add(option.itemId);
    if (item.kind === 'consumable') {
      throw new ContentValidationError(
        sourceFile,
        `${optionPath}.itemId`,
        '주요 장비 보상에는 무기 또는 방어구를 지정해야 합니다.',
      );
    }
    if (item.forgeOnly) {
      throw new ContentValidationError(
        sourceFile,
        `${optionPath}.itemId`,
        '대장간 전용 고유 장비는 보스/조우 보상 풀에 지정할 수 없습니다.',
      );
    }
    const equipmentKind = item.kind === 'weapon' ? 'weapon' : 'armor';

    const isUnique = Boolean(item.isUnique);
    if ((option.rarity === 'unique') !== isUnique) {
      throw new ContentValidationError(
        sourceFile,
        `${optionPath}.rarity`,
        `아이템 "${option.itemId}"의 고유 여부와 희귀도가 일치하지 않습니다.`,
      );
    }
    if (!isUnique && option.minStage < item.minDepth) {
      throw new ContentValidationError(
        sourceFile,
        `${optionPath}.minStage`,
        `일반 장비의 보상 단계는 기본 정의 minDepth(${item.minDepth})보다 낮을 수 없습니다.`,
      );
    }
    if (option.rarity === 'magic' || option.rarity === 'rare') {
      const eligibleAffixes = [...affixes.values()].filter(
        /** 최초 보상 단계의 장비 종류와 무기 유형에 허용된 접사만 모은다. */
        (affix) =>
          affix.minDepth <= option.minStage &&
          affix.appliesTo.includes(equipmentKind) &&
          (!affix.weaponTypes ||
            (item.weaponType && affix.weaponTypes.includes(item.weaponType))),
      );
      const prefixes = eligibleAffixes.filter(/** 희귀 조합 검사에 쓸 접두사 후보를 모은다. */ (affix) => affix.slot === 'prefix');
      const suffixes = eligibleAffixes.filter(/** 함께 붙일 수 있는 접미사를 별도로 모은다. */ (affix) => affix.slot === 'suffix');
      const hasRarePair = prefixes.every(/** 어떤 접두사가 뽑혀도 조합 가능한 접미사가 있어야 한다. */ (prefix) =>
        suffixes.some(
          /** 서로 같은 배타 그룹에 속하는 접미사를 조합에서 제외한다. */
          (suffix) =>
            !prefix.exclusiveGroup ||
            suffix.exclusiveGroup !== prefix.exclusiveGroup,
        ),
      );
      if (
        (option.rarity === 'magic' && eligibleAffixes.length === 0) ||
        (option.rarity === 'rare' &&
          (prefixes.length === 0 || suffixes.length === 0 || !hasRarePair))
      ) {
        throw new ContentValidationError(
          sourceFile,
          `${optionPath}.rarity`,
          `희귀도 "${option.rarity}"를 실제 생성할 단계별 affix 풀이 없습니다 (${option.itemId}, stage ${option.minStage}).`,
        );
      }
    }
  }
}

/**
 * YAML을 해석한 뒤 스키마를 통과한 데이터만 반환한다.
 * @throws 구문 또는 첫 구조 오류에 파일·필드 경로를 붙인 ContentValidationError.
 */
function parseYamlFile<T>(
  sourceFile: string,
  rawYaml: string,
  schema: z.ZodType<T>,
): T {
  let parsed: unknown;
  try {
    parsed = parseYaml(rawYaml);
  } catch (err) {
    throw new ContentValidationError(
      sourceFile,
      '<root>',
      `YAML 파싱 오류: ${String(err)}`,
    );
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join('.') || '<root>';
    throw new ContentValidationError(
      sourceFile,
      path,
      issue?.message ?? '스키마 검증 실패',
    );
  }
  return result.data;
}

/**
 * 입력 순서를 보존해 정의 ID로 색인한다.
 * @throws 중복 ID로 앞선 정의를 덮어쓸 수 있는 경우.
 */
function indexById<T extends { id: string }>(
  sourceFile: string,
  listName: string,
  items: readonly T[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (map.has(item.id)) {
      throw new ContentValidationError(
        sourceFile,
        `${listName}[${i}].id`,
        `중복된 ID입니다: "${item.id}"`,
      );
    }
    map.set(item.id, item);
  }
  return map;
}

/**
 * 원시 YAML에서 구조·상호 참조·도달 가능성을 검사해 엔진이 공유할 팩을 만든다.
 * @throws ContentValidationError 원인 파일과 필드를 식별할 수 있는 구문·정의·진행 오류가 있을 때.
 */
export function buildContentPack(raw: RawContentFiles): ContentPack {
  const statusesDoc = parseYamlFile(
    'statuses.yaml',
    raw.statusesYaml,
    z.object({
      version: z.number().int().min(1),
      statuses: z.array(StatusDefinitionSchema).min(1),
    }),
  );
  const skillsDoc = parseYamlFile(
    'skills.yaml',
    raw.skillsYaml,
    z.object({
      version: z.number().int().min(1),
      skills: z.array(SkillDefinitionSchema).min(1),
    }),
  );
  const enemiesDoc = parseYamlFile(
    'enemies.yaml',
    raw.enemiesYaml,
    z.object({
      version: z.number().int().min(1),
      enemies: z.array(EnemyDefinitionSchema).min(1),
    }),
  );
  const itemsDoc = parseYamlFile(
    'items.yaml',
    raw.itemsYaml,
    z.object({
      version: z.number().int().min(1),
      items: z.array(ItemDefinitionSchema).min(1),
      affixes: z.array(AffixDefinitionSchema).optional(),
    }),
  );
  const scenarioFile = z.object({
    version: z.number().int().min(1),
    scenarios: z.array(ScenarioDefinitionSchema).min(1),
    encounters: z.array(EncounterDefinitionSchema),
  });
  const scenariosDoc = parseYamlFile('scenarios.yaml', raw.scenariosYaml, scenarioFile);
  const classesDoc = parseYamlFile(
    'classes.yaml',
    raw.classesYaml,
    z.object({
      version: z.number().int().min(1),
      classes: z.array(ClassDefinitionSchema).min(1),
    }),
  );

  const statuses = indexById('statuses.yaml', 'statuses', statusesDoc.statuses);
  const skills = indexById('skills.yaml', 'skills', skillsDoc.skills);
  const enemies = indexById('enemies.yaml', 'enemies', enemiesDoc.enemies);
  const items = indexById('items.yaml', 'items', itemsDoc.items);
  const affixes = indexById('items.yaml', 'affixes', itemsDoc.affixes ?? []);
  const encounters = indexById(
    'scenarios.yaml',
    'encounters',
    scenariosDoc.encounters,
  );
  const scenarios = indexById(
    'scenarios.yaml',
    'scenarios',
    scenariosDoc.scenarios,
  );
  const classes = indexById('classes.yaml', 'classes', classesDoc.classes);

  // 참조 무결성 및 타겟-효과 호환성 검증
  for (let i = 0; i < skillsDoc.skills.length; i += 1) {
    const skill = skillsDoc.skills[i]!;
    if (skill.target === 'self' && !skill.aoe && skill.range !== 0) {
      throw new ContentValidationError(
        'skills.yaml',
        `skills[${i}].range`,
        `자가(self) 대상 스킬 "${skill.id}"의 range는 0이어야 합니다.`,
      );
    }

    for (let j = 0; j < skill.effects.length; j += 1) {
      const effect = skill.effects[j]!;
      if (effect.type === 'apply_status' && !statuses.has(effect.statusId)) {
        throw new ContentValidationError(
          'skills.yaml',
          `skills[${i}].effects[${j}].statusId`,
          `존재하지 않는 상태 이상 참조입니다: "${effect.statusId}"`,
        );
      }
      if (effect.type === 'knockback' && skill.target === 'self' && !skill.aoe) {
        throw new ContentValidationError(
          'skills.yaml',
          `skills[${i}].effects[${j}]`,
          `자가(self) 대상 스킬 "${skill.id}"에는 knockback 효과를 사용할 수 없습니다.`,
        );
      }
    }
  }

  for (let i = 0; i < enemiesDoc.enemies.length; i += 1) {
    const enemy = enemiesDoc.enemies[i]!;
    const master = masters.find(m => m.kind === enemy.id || m.form === enemy.adventureForm);
    if (master && (master.kind !== enemy.id || master.form !== enemy.adventureForm || enemy.isBoss || enemy.xpValue ||
      (master.form === 'duelist' ? enemy.role !== 'melee' || !enemy.attack || enemy.rangedRange || enemy.rangedDamage
        : enemy.role !== 'ranged' || enemy.rangedRange !== enemy.fovRadius ||
          (master.form === 'mage' ? enemy.rangedDamage !== salvoPower
            : enemy.rangedDamage !== longbow.power || enemy.rangedRange !== longbow.range)))) {
      throw new ContentValidationError('enemies.yaml', `enemies[${i}].adventureForm`, '달인의 전장 명단과 공격 방식이 일치해야 합니다.');
    }
    if (Boolean(wingOf({ form: enemy.adventureForm })) !== Boolean(enemy.wingCourse) ||
      enemy.wingCourse && (enemy.isBoss || enemy.rangedRange || enemy.role !== 'melee' ||
        enemiesDoc.enemies.some(other => other !== enemy && other.wingCourse === enemy.wingCourse))) {
      throw new ContentValidationError('enemies.yaml', `enemies[${i}].wingCourse`, '비행형은 전장마다 일반 근접 적 하나만 지정합니다.');
    }
    if (enemy.inflictStatusId && !statuses.has(enemy.inflictStatusId)) {
      throw new ContentValidationError(
        'enemies.yaml',
        `enemies[${i}].inflictStatusId`,
        `존재하지 않는 상태 이상 참조입니다: "${enemy.inflictStatusId}"`,
      );
    }
    if (enemy.summonEnemyId && !enemies.has(enemy.summonEnemyId)) {
      throw new ContentValidationError(
        'enemies.yaml',
        `enemies[${i}].summonEnemyId`,
        `존재하지 않는 소환 적 참조입니다: "${enemy.summonEnemyId}"`,
      );
    }
    for (const rewardId of enemy.bossRewardIds ?? []) {
      if (!items.has(rewardId)) {
        throw new ContentValidationError(
          'enemies.yaml',
          `enemies[${i}].bossRewardIds`,
          `존재하지 않는 보스 보상 아이템 참조입니다: "${rewardId}"`,
        );
      }
    }
    if (enemy.bossRewardIds && enemy.majorRewardOptions) {
      throw new ContentValidationError(
        'enemies.yaml',
        `enemies[${i}].majorRewardOptions`,
        'legacy bossRewardIds와 majorRewardOptions를 함께 지정할 수 없습니다.',
      );
    }
    if (enemy.majorRewardOptions) {
      validateMajorRewardOptions(
        'enemies.yaml',
        `enemies[${i}].majorRewardOptions`,
        enemy.majorRewardOptions,
        items,
        affixes,
      );
    }
  }

  for (let i = 0; i < (itemsDoc.affixes ?? []).length; i += 1) {
    const affix = itemsDoc.affixes![i]!;
    if (affix.onHitStatusId && !statuses.has(affix.onHitStatusId)) {
      throw new ContentValidationError(
        'items.yaml',
        `affixes[${i}].onHitStatusId`,
        `존재하지 않는 상태 이상 참조입니다: "${affix.onHitStatusId}"`,
      );
    }
    if (
      affix.attackBonusRange &&
      affix.attackBonusRange[0] > affix.attackBonusRange[1]
    ) {
      throw new ContentValidationError(
        'items.yaml',
        `affixes[${i}].attackBonusRange`,
        'attackBonusRange[0]은 [1]보다 클 수 없습니다.',
      );
    }
    if (
      affix.defenseBonusRange &&
      affix.defenseBonusRange[0] > affix.defenseBonusRange[1]
    ) {
      throw new ContentValidationError(
        'items.yaml',
        `affixes[${i}].defenseBonusRange`,
        'defenseBonusRange[0]은 [1]보다 클 수 없습니다.',
      );
    }
    if (
      affix.maxHpBonusRange &&
      affix.maxHpBonusRange[0] > affix.maxHpBonusRange[1]
    ) {
      throw new ContentValidationError(
        'items.yaml',
        `affixes[${i}].maxHpBonusRange`,
        'maxHpBonusRange[0]은 [1]보다 클 수 없습니다.',
      );
    }
  }

  for (let i = 0; i < scenariosDoc.encounters.length; i += 1) {
    const enc = scenariosDoc.encounters[i]!;
    for (let j = 0; j < enc.choices.length; j += 1) {
      const ch = enc.choices[j]!;
      if (ch.grantStatusId && !statuses.has(ch.grantStatusId)) {
        throw new ContentValidationError(
          'scenarios.yaml',
          `encounters[${i}].choices[${j}].grantStatusId`,
          `존재하지 않는 상태 이상 참조입니다: "${ch.grantStatusId}"`,
        );
      }
      if (ch.inflictStatusId && !statuses.has(ch.inflictStatusId)) {
        throw new ContentValidationError(
          'scenarios.yaml',
          `encounters[${i}].choices[${j}].inflictStatusId`,
          `존재하지 않는 상태 이상 참조입니다: "${ch.inflictStatusId}"`,
        );
      }
      for (const itemId of ch.grantItemIds ?? []) {
        if (!items.has(itemId)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `encounters[${i}].choices[${j}].grantItemIds`,
            `존재하지 않는 아이템 참조입니다: "${itemId}"`,
          );
        }
      }
      for (const itemId of ch.rewardPoolIds ?? []) {
        if (!items.has(itemId)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `encounters[${i}].choices[${j}].rewardPoolIds`,
            `존재하지 않는 아이템 참조입니다: "${itemId}"`,
          );
        }
      }
      if (ch.rewardPoolIds && ch.majorRewardOptions) {
        throw new ContentValidationError(
          'scenarios.yaml',
          `encounters[${i}].choices[${j}].majorRewardOptions`,
          'legacy rewardPoolIds와 majorRewardOptions를 함께 지정할 수 없습니다.',
        );
      }
      if (ch.majorRewardOptions) {
        validateMajorRewardOptions(
          'scenarios.yaml',
          `encounters[${i}].choices[${j}].majorRewardOptions`,
          ch.majorRewardOptions,
          items,
          affixes,
        );
      }
      for (const enemyId of ch.spawnEnemyIds ?? []) {
        if (!enemies.has(enemyId)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `encounters[${i}].choices[${j}].spawnEnemyIds`,
            `존재하지 않는 적 참조입니다: "${enemyId}"`,
          );
        }
      }
    }
  }

  for (let i = 0; i < scenariosDoc.scenarios.length; i += 1) {
    const sc = scenariosDoc.scenarios[i]!;
    if (sc.adventurePatrol && (!sc.adventure || sc.graph || sc.totalFloors < 2 || !validPatrol(sc.adventurePatrol, enemies))) {
      throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].adventurePatrol`, '모험 두 번째 층에 놓을 적과 체형을 확인하세요.');
    }
    if (sc.adventureIntro) {
      const intro = enemies.get(sc.adventureIntro);
      if (!sc.adventure || !intro?.adventureForm || intro.adventureForm === 'wyvern' || masters.some(m => m.kind === intro.id) || intro.isBoss || intro.role !== 'melee' || intro.rangedRange) {
        throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].adventureIntro`, '모험 전용 일반 근접 체형이 필요합니다.');
      }
    }
    if (sc.classic === false && !sc.adventure) {
      throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].classic`, '지원하는 모드가 없습니다.');
    }
    if (sc.relicFloor > sc.totalFloors) {
      throw new ContentValidationError(
        'scenarios.yaml',
        `scenarios[${i}].relicFloor`,
        'relicFloor는 totalFloors보다 클 수 없습니다.',
      );
    }
    if (sc.bossEnemyId && !enemies.has(sc.bossEnemyId)) {
      throw new ContentValidationError(
        'scenarios.yaml',
        `scenarios[${i}].bossEnemyId`,
        `존재하지 않는 보스 적 참조입니다: "${sc.bossEnemyId}"`,
      );
    }
    for (const encId of sc.encounterIds) {
      if (!encounters.has(encId)) {
        throw new ContentValidationError(
          'scenarios.yaml',
          `scenarios[${i}].encounterIds`,
          `존재하지 않는 조우 참조입니다: "${encId}"`,
        );
      }
    }
    if (sc.zones) {
      const coveredFloors = new Set<number>();
      for (let zIdx = 0; zIdx < sc.zones.length; zIdx += 1) {
        const zone = sc.zones[zIdx]!;
        const [fromFloor, toFloor] = zone.floorRange;
        if (fromFloor > toFloor || toFloor > sc.totalFloors) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].zones[${zIdx}].floorRange`,
            `유효하지 않은 구역 층 범위입니다: [${fromFloor}, ${toFloor}] (총 ${sc.totalFloors}층).`,
          );
        }
        for (let f = fromFloor; f <= toFloor; f += 1) {
          if (coveredFloors.has(f)) {
            throw new ContentValidationError(
              'scenarios.yaml',
              `scenarios[${i}].zones[${zIdx}].floorRange`,
              `구역 층 범위가 중복됩니다: ${f}층.`,
            );
          }
          coveredFloors.add(f);
        }
        if (
          zone.bossFloor !== undefined &&
          (zone.bossFloor < fromFloor || zone.bossFloor > toFloor)
        ) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].zones[${zIdx}].bossFloor`,
            `bossFloor(${zone.bossFloor})가 구역 범위 [${fromFloor}, ${toFloor}] 밖입니다.`,
          );
        }
        if (zone.bossEnemyId && !enemies.has(zone.bossEnemyId)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].zones[${zIdx}].bossEnemyId`,
            `존재하지 않는 구역 보스 참조입니다: "${zone.bossEnemyId}"`,
          );
        }
        for (const enemyId of zone.enemyPool ?? []) {
          if (!enemies.has(enemyId)) {
            throw new ContentValidationError(
              'scenarios.yaml',
              `scenarios[${i}].zones[${zIdx}].enemyPool`,
              `존재하지 않는 구역 적 참조입니다: "${enemyId}"`,
            );
          }
        }
      }
      for (let f = 1; f <= sc.totalFloors; f += 1) {
        if (!coveredFloors.has(f)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].zones`,
            `구역 정의에서 ${f}층이 누락되었습니다.`,
          );
        }
      }
    }

    if (sc.graph) {
      const nodeMap = new Map<string, ScenarioNodeDefinition>();
      for (let nIdx = 0; nIdx < sc.graph.nodes.length; nIdx += 1) {
        const node = sc.graph.nodes[nIdx]!;
        if (nodeMap.has(node.id)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].graph.nodes[${nIdx}].id`,
            `중복된 그래프 노드 ID입니다: "${node.id}"`,
          );
        }
        if (node.adventureRoost) {
          const wyvern = enemies.get(node.adventureRoost);
          if (!sc.adventure || node.adventureLayout !== 'pass' || node.mapWidth < 41 || node.mapHeight < 28 ||
            wyvern?.adventureForm !== 'wyvern' || wyvern.role !== 'melee' || wyvern.isBoss || wyvern.rangedRange) {
            throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].adventureRoost`,
              '폭 41칸 이상의 고개에 모험 전용 비룡을 지정하세요.');
          }
        }
        if (node.adventurePatrol && (!sc.adventure || !validPatrol(node.adventurePatrol, enemies) ||
          (node.adventurePatrol === 'summit' ? node.rooms?.[0] !== 'camp' || node.enemyBudget !== 0 : node.adventureLayout !== 'pass'))) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].adventurePatrol`,
            '비어 있는 북쪽 야영지나 고개 골짜기와 배치할 체형을 확인하세요.');
        }
        const flyer = node.adventureFlight && enemies.get(node.adventureFlight);
        if (node.adventureFlight && (node.adventureLayout !== 'pass' || !node.enemyPool?.includes(node.adventureFlight) ||
          !flyer || flyer.role !== 'charger' || !flyer.telegraphDamage || !flyer.telegraphCooldown)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].adventureFlight`,
            '고개의 적 목록 중 예고 피해와 재사용 시간이 있는 돌진 적이 필요합니다.');
        }
        if (node.adventureLayout === 'village' && (!node.isHub || !node.placeShop || !node.placeForge ||
          node.id !== sc.graph.startNodeId || node.mapHeight < 19 ||
          sc.graph.edges.filter(/** 시작 광장이 내보내는 관문이 여덟 개인지 센다. */ e => e.fromNodeId === node.id).length !== 8)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].adventureLayout`,
            '광장은 높이 19 이상, 상점·대장간과 관문 8개가 있는 시작 거점이어야 합니다.');
        }
        if (node.adventureLayout === 'pass' && (node.mapWidth < 21 || node.mapHeight < 28 ||
          node.isHub || node.isExit || node.bossEnemyId || node.placeShop || node.placeForge ||
          sc.graph.edges.filter(/** 고개에서 전진하는 간선 수를 검사한다. */ e => e.fromNodeId === node.id).length !== 1 ||
          sc.graph.edges.filter(
            /** 고개로 들어와 되돌아갈 수 있는 입구 수를 확인한다. */
            e => e.toNodeId === node.id && e.bidirectional).length !== 1)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].adventureLayout`,
            '고개는 21×28 이상, 양방향 입구와 전진 관문 하나씩이 필요합니다.');
        }
        if (node.adventureLayout === 'sanctuary' && (node.mapWidth < 21 || node.mapHeight < 22 ||
          !node.bossEnemyId || node.isHub || node.isExit || node.placeShop || node.placeForge ||
          sc.graph.edges.filter(/** 성소에서 나가는 관문이 하나인지 확인한다. */ e => e.fromNodeId === node.id).length !== 1 ||
          sc.graph.edges.filter(
            /** 성소로 돌아올 수 있는 양방향 입구를 센다. */
            e => e.toNodeId === node.id && e.bidirectional).length !== 1)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].adventureLayout`,
            '성소는 21×22 이상, 군주와 귀환로 및 양방향 입구 하나씩이 필요합니다.');
        }
        if (node.eliteGuard && (!node.rooms || !node.enemyBudget || node.depthLevel < 2 || node.isHub)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].eliteGuard`,
            '정예는 2단계 이상 조합형 전장의 적 예산이 필요합니다.');
        }
        if (node.stairsChoice && (node.rooms?.[0] !== 'workshop' ||
          !node.encounterIds?.some(
            /** 작업장에 실제 배정된 조우에서만 계단 제어 선택지를 찾는다. */
            id => encounters.get(id)?.choices.some(
            /** 선택 ID가 노드의 계단 개방 조건과 일치해야 한다. */
            c => c.id === node.stairsChoice)))) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].stairsChoice`,
            '작업장 계단을 여는 조우 선택이 필요합니다.');
        }
        if (node.crossing && (!node.rooms || node.rooms[1] !== 'hall' || node.settlement)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].crossing`,
            '부유 길은 남쪽 함몰 전당에만 둡니다.');
        }
        if (node.settlement && (!node.rooms || node.enemyBudget !== 0 || node.hazardBudget !== 0 || node.bossEnemyId ||
          node.isExit || !sc.graph.clues)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].settlement`,
            '정착지는 적과 위험이 없는 조합형 일반 지역이어야 합니다.');
        }
        if (node.sideEntry && (!node.rooms || !sc.graph.clues?.sites.some(
          /** 측면 입구가 해결할 수 있는 곁길로 등록됐는지 검사한다. */
          site => site.destination === node.sideEntry))) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].sideEntry`,
            '옆길은 해결 조건이 있는 곁길과 조합형 지역을 지정해야 합니다.');
        }
        if (node.rooms && (node.adventureLayout || sc.classic !== false ||
          sc.graph.edges.filter(
            /** 조합형 방의 관문 한도를 셀 때 역방향 통행이 가능한 입구도 포함한다. */
            e => e.fromNodeId === node.id || e.bidirectional && e.toNodeId === node.id).length > 6)) {
          throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.nodes[${nIdx}].rooms`,
            '조합형 지역은 모험 전용이며 전용 배치 없이 관문 여섯 개까지 허용합니다.');
        }
        nodeMap.set(node.id, node);
        if (node.bossEnemyId && !enemies.has(node.bossEnemyId)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].graph.nodes[${nIdx}].bossEnemyId`,
            `존재하지 않는 보스 적 참조입니다: "${node.bossEnemyId}"`,
          );
        }
        for (const eid of node.enemyPool ?? []) {
          if (!enemies.has(eid)) {
            throw new ContentValidationError(
              'scenarios.yaml',
              `scenarios[${i}].graph.nodes[${nIdx}].enemyPool`,
              `존재하지 않는 적 참조입니다: "${eid}"`,
            );
          }
        }
        for (const encId of node.encounterIds ?? []) {
          if (!encounters.has(encId)) {
            throw new ContentValidationError(
              'scenarios.yaml',
              `scenarios[${i}].graph.nodes[${nIdx}].encounterIds`,
              `존재하지 않는 조우 참조입니다: "${encId}"`,
            );
          }
        }
      }

      if (!nodeMap.has(sc.graph.startNodeId)) {
        throw new ContentValidationError(
          'scenarios.yaml',
          `scenarios[${i}].graph.startNodeId`,
          `존재하지 않는 시작 노드입니다: "${sc.graph.startNodeId}"`,
        );
      }

      for (let eIdx = 0; eIdx < sc.graph.edges.length; eIdx += 1) {
        const edge = sc.graph.edges[eIdx]!;
        if (!nodeMap.has(edge.fromNodeId) || !nodeMap.has(edge.toNodeId)) {
          throw new ContentValidationError(
            'scenarios.yaml',
            `scenarios[${i}].graph.edges[${eIdx}]`,
            `유효하지 않은 그래프 연결입니다: "${edge.fromNodeId}" -> "${edge.toNodeId}"`,
          );
        }
        if (edge.entrySide && (edge.bidirectional || !nodeMap.get(edge.toNodeId)?.rooms)) {
          throw new ContentValidationError('scenarios.yaml', 'entrySide', '조합형 지역의 편도 입구만 방향을 지정합니다.');
        }
        for (const bossId of edge.requiredBossIds ?? []) {
          if (!enemies.has(bossId)) {
            throw new ContentValidationError(
              'scenarios.yaml',
              `scenarios[${i}].graph.edges[${eIdx}].requiredBossIds`,
              `존재하지 않는 보스 참조입니다: "${bossId}"`,
            );
          }
        }
      }

      if (sc.graph.clues) {
        const error = sc.classic === false ? clueError(sc.graph, encounters) : '모험 전용 그래프에만 단서를 둡니다.';
        if (error) throw new ContentValidationError('scenarios.yaml', `scenarios[${i}].graph.clues`, error);
      }

      // 그래프 도달 가능성 검증 (인장 획득 및 관문 조건 포함)
      const adj = new Map<
        string,
        Array<{
          to: string;
          requiredSealCount?: number | undefined;
          requiredBossIds?: string[] | undefined;
        }>
      >();
      for (const edge of sc.graph.edges) {
        const list = adj.get(edge.fromNodeId) ?? [];
        list.push({
          to: edge.toNodeId,
          requiredSealCount: edge.requiredSealCount,
          requiredBossIds: edge.requiredBossIds,
        });
        adj.set(edge.fromNodeId, list);
        if (edge.bidirectional) {
          const rev = adj.get(edge.toNodeId) ?? [];
          rev.push({ to: edge.fromNodeId });
          adj.set(edge.toNodeId, rev);
        }
      }

      const startNode = nodeMap.get(sc.graph.startNodeId)!;
      const initSeals = startNode.grantsSealId ? [startNode.grantsSealId] : [];
      const initBosses = startNode.bossEnemyId ? [startNode.bossEnemyId] : [];
      const queue: Array<{
        nodeId: string;
        seals: string[];
        bosses: string[];
      }> = [{ nodeId: sc.graph.startNodeId, seals: initSeals, bosses: initBosses }];
      const visited = new Set<string>();
      let exitReachable = false;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const stateKey = `${cur.nodeId}|${cur.seals.slice().sort().join(',')}|${cur.bosses.slice().sort().join(',')}`;
        if (visited.has(stateKey)) continue;
        visited.add(stateKey);

        const curNode = nodeMap.get(cur.nodeId)!;
        if (curNode.isExit) {
          if (
            !sc.requiredSealsForVictory ||
            cur.seals.length >= sc.requiredSealsForVictory
          ) {
            exitReachable = true;
            break;
          }
        }

        for (const nextEdge of adj.get(cur.nodeId) ?? []) {
          if (
            nextEdge.requiredSealCount !== undefined &&
            cur.seals.length < nextEdge.requiredSealCount
          ) {
            continue;
          }
          if (
            nextEdge.requiredBossIds &&
            nextEdge.requiredBossIds.some(
              /** 도달성 탐색에서 아직 처치하지 않은 필수 보스가 있으면 간선을 막는다. */
              (b) => !cur.bosses.includes(b))
          ) {
            continue;
          }
          const nextNode = nodeMap.get(nextEdge.to)!;
          const nextSeals =
            nextNode.grantsSealId && !cur.seals.includes(nextNode.grantsSealId)
              ? [...cur.seals, nextNode.grantsSealId]
              : cur.seals;
          const nextBosses =
            nextNode.bossEnemyId && !cur.bosses.includes(nextNode.bossEnemyId)
              ? [...cur.bosses, nextNode.bossEnemyId]
              : cur.bosses;
          queue.push({ nodeId: nextEdge.to, seals: nextSeals, bosses: nextBosses });
        }
      }

      if (!exitReachable) {
        throw new ContentValidationError(
          'scenarios.yaml',
          `scenarios[${i}].graph`,
          '시작 노드에서 관문/인장 조건을 만족하며 출구 노드에 도달할 수 있는 경로가 없습니다.',
        );
      }
    }
  }

  for (let i = 0; i < classesDoc.classes.length; i += 1) {
    const cls = classesDoc.classes[i]!;
    for (const skId of cls.skillIds) {
      if (!skills.has(skId)) {
        throw new ContentValidationError(
          'classes.yaml',
          `classes[${i}].skillIds`,
          `존재하지 않는 스킬 참조입니다: "${skId}"`,
        );
      }
    }
    for (const itemId of cls.startingItemIds) {
      if (!items.has(itemId)) {
        throw new ContentValidationError(
          'classes.yaml',
          `classes[${i}].startingItemIds`,
          `존재하지 않는 시작 아이템 참조입니다: "${itemId}"`,
        );
      }
    }
    const seenLevels = new Set<number>();
    for (let tIdx = 0; tIdx < (cls.skillProgression ?? []).length; tIdx += 1) {
      const tier = cls.skillProgression![tIdx]!;
      if (seenLevels.has(tier.level)) {
        throw new ContentValidationError(
          'classes.yaml',
          `classes[${i}].skillProgression[${tIdx}].level`,
          `중복된 스킬 학습 레벨입니다: ${tier.level}`,
        );
      }
      seenLevels.add(tier.level);
      for (const skId of tier.choices) {
        if (!skills.has(skId)) {
          throw new ContentValidationError(
            'classes.yaml',
            `classes[${i}].skillProgression[${tIdx}].choices`,
            `존재하지 않는 스킬 참조입니다: "${skId}"`,
          );
        }
      }
    }
  }

  return {
    version: `${statusesDoc.version}.${skillsDoc.version}.${enemiesDoc.version}.${itemsDoc.version}.${scenariosDoc.version}.${classesDoc.version}`,
    statuses,
    skills,
    enemies,
    items,
    affixes,
    encounters,
    scenarios,
    classes,
  };
}
