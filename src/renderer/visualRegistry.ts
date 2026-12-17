import type { BiomeKind, ItemKind, TileKind } from '../engine/index.ts';

/**
 * DCSS 32×32 CC0 타일셋 기반 시각 매핑 레지스트리.
 * 엔진 도메인 로직이나 Pixi 런타임 타입에 의존하지 않는 순수 데이터 매핑입니다.
 */
export const DCSS_TEXTURE_PATHS = {
  // Biomes - floors & walls
  floor_crypt_0: './assets/dcss/floor/crypt_0.png',
  floor_crypt_1: './assets/dcss/floor/crypt_1.png',
  wall_crypt: './assets/dcss/wall/crypt.png',

  floor_fungal_0: './assets/dcss/floor/fungal_0.png',
  floor_fungal_1: './assets/dcss/floor/fungal_1.png',
  wall_fungal: './assets/dcss/wall/fungal.png',

  floor_obsidian_0: './assets/dcss/floor/obsidian_0.png',
  floor_obsidian_1: './assets/dcss/floor/obsidian_1.png',
  wall_obsidian: './assets/dcss/wall/obsidian.png',

  // Terrain features & interactables
  stairs_down: './assets/dcss/dngn/stairs_down.png',
  stairs_up: './assets/dcss/dngn/stairs_up.png',
  stairs_exit: './assets/dcss/dngn/stairs_exit.png',
  fire_trap: './assets/dcss/dngn/fire_trap.png',
  poison_cloud: './assets/dcss/dngn/poison_cloud.png',
  spike_trap: './assets/dcss/dngn/spike_trap.png',
  encounter: './assets/dcss/dngn/encounter.png',
  shrine: './assets/dcss/dngn/shrine.png',
  relic: './assets/dcss/item/relic.png',

  // Player classes
  class_warrior: './assets/dcss/actor/warrior.png',
  class_ranger: './assets/dcss/actor/ranger.png',
  class_pyromancer: './assets/dcss/actor/pyromancer.png',
  class_rogue: './assets/dcss/actor/rogue.png',
  class_paladin: './assets/dcss/actor/paladin.png',

  // Enemies
  enemy_goblin: './assets/dcss/actor/goblin.png',
  enemy_goblin_archer: './assets/dcss/actor/goblin_archer.png',
  enemy_orc: './assets/dcss/actor/orc.png',
  enemy_skeleton: './assets/dcss/actor/skeleton.png',
  enemy_skeleton_mage: './assets/dcss/actor/skeleton_mage.png',
  enemy_abyss_warden: './assets/dcss/actor/abyss_warden.png',
  enemy_necromancer: './assets/dcss/actor/necromancer.png',
  enemy_shield_bearer: './assets/dcss/actor/shield_bearer.png',
  enemy_spider: './assets/dcss/actor/spider.png',
  enemy_mushroom: './assets/dcss/actor/mushroom.png',
  enemy_fungal_queen: './assets/dcss/actor/fungal_queen.png',
  enemy_wraith: './assets/dcss/actor/wraith.png',
  enemy_fire_elemental: './assets/dcss/actor/fire_elemental.png',
  enemy_cultist: './assets/dcss/actor/cultist.png',

  // Items
  item_healing_potion: './assets/dcss/item/healing_potion.png',
  item_greater_healing_potion: './assets/dcss/item/greater_healing_potion.png',
  item_mana_potion: './assets/dcss/item/mana_potion.png',
  item_antidote_herb: './assets/dcss/item/antidote_herb.png',
  item_rusty_dagger: './assets/dcss/item/rusty_dagger.png',
  item_iron_sword: './assets/dcss/item/iron_sword.png',
  item_battle_axe: './assets/dcss/item/battle_axe.png',
  item_leather_armor: './assets/dcss/item/leather_armor.png',
  item_chain_mail: './assets/dcss/item/chain_mail.png',
  item_mace: './assets/dcss/item/mace.png',
  item_spear: './assets/dcss/item/spear.png',
  item_robe: './assets/dcss/item/robe.png',
  item_staff: './assets/dcss/item/staff.png',
  item_bow: './assets/dcss/item/bow.png',
  item_crossbow: './assets/dcss/item/crossbow.png',
} as const;

export type TextureKey = keyof typeof DCSS_TEXTURE_PATHS;

const BIOME_FLOORS: Record<BiomeKind, readonly [TextureKey, TextureKey]> = {
  crypt: ['floor_crypt_0', 'floor_crypt_1'],
  fungal_cavern: ['floor_fungal_0', 'floor_fungal_1'],
  obsidian_sanctum: ['floor_obsidian_0', 'floor_obsidian_1'],
};

const BIOME_WALLS: Record<BiomeKind, TextureKey> = {
  crypt: 'wall_crypt',
  fungal_cavern: 'wall_fungal',
  obsidian_sanctum: 'wall_obsidian',
};

const FEATURE_TILE_KEYS: Partial<Record<TileKind, TextureKey>> = {
  stairs_down: 'stairs_down',
  stairs_up: 'stairs_up',
  stairs_exit: 'stairs_exit',
  fire_trap: 'fire_trap',
  poison_cloud: 'poison_cloud',
  spike_trap: 'spike_trap',
};

const CLASS_TEXTURE_KEYS: Record<string, TextureKey> = {
  warrior: 'class_warrior',
  ranger: 'class_ranger',
  pyromancer: 'class_pyromancer',
  rogue: 'class_rogue',
  paladin: 'class_paladin',
};

const ENEMY_TEXTURE_KEYS: Record<string, TextureKey> = {
  goblin: 'enemy_goblin',
  goblin_archer: 'enemy_goblin_archer',
  orc: 'enemy_orc',
  skeleton: 'enemy_skeleton',
  skeleton_mage: 'enemy_skeleton_mage',
  abyss_warden: 'enemy_abyss_warden',
  abyss_overlord: 'enemy_abyss_warden',
  necromancer: 'enemy_necromancer',
  shield_bearer: 'enemy_shield_bearer',
  crypt_guardian: 'enemy_shield_bearer',
  spider: 'enemy_spider',
  poison_mushroom: 'enemy_mushroom',
  slime: 'enemy_mushroom',
  cave_archer: 'enemy_goblin_archer',
  spore_beast: 'enemy_orc',
  fungal_queen: 'enemy_fungal_queen',
  wraith: 'enemy_wraith',
  fire_elemental: 'enemy_fire_elemental',
  cultist: 'enemy_cultist',
  obsidian_knight: 'enemy_shield_bearer',
  abyss_fiend: 'enemy_abyss_warden',
  ga_gold_raider: 'enemy_orc',
  ga_vault_sentry: 'enemy_shield_bearer',
  ga_mine_guardian: 'enemy_shield_bearer',
  ga_caravan_raider_chief: 'enemy_orc',
  ga_vault_keeper: 'enemy_necromancer',
  ga_royal_sentinel: 'enemy_abyss_warden',
  ga_treasure_king: 'enemy_abyss_warden',
  fk_kings_hound_beast: 'enemy_wraith',
  fk_mine_overseer: 'enemy_orc',
  fk_tomb_warden: 'enemy_necromancer',
  fk_gate_champion: 'enemy_shield_bearer',
  fk_cathedral_archon: 'enemy_cultist',
  fk_garden_warden: 'enemy_fungal_queen',
  fk_fallen_king: 'enemy_abyss_warden',
  sc_lord_bone: 'enemy_necromancer',
  sc_lord_steel: 'enemy_shield_bearer',
  sc_lord_storm: 'enemy_goblin_archer',
  sc_lord_viper: 'enemy_fungal_queen',
  sc_lord_flame: 'enemy_fire_elemental',
  sc_lord_wraith: 'enemy_wraith',
  sc_lord_gold: 'enemy_orc',
  sc_demon_king: 'enemy_abyss_warden',
};

const ITEM_DEF_TEXTURE_KEYS: Record<string, TextureKey> = {
  healing_potion: 'item_healing_potion',
  greater_healing_potion: 'item_greater_healing_potion',
  elixir_of_vigor: 'item_greater_healing_potion',
  mana_potion: 'item_mana_potion',
  antidote_herb: 'item_antidote_herb',
  scroll_of_purification: 'item_antidote_herb',
  rusty_dagger: 'item_rusty_dagger',
  short_sword: 'item_iron_sword',
  hunting_bow: 'item_bow',
  composite_bow: 'item_bow',
  heavy_crossbow: 'item_crossbow',
  iron_sword: 'item_iron_sword',
  obsidian_blade: 'item_iron_sword',
  battle_axe: 'item_battle_axe',
  leather_armor: 'item_leather_armor',
  ranger_cloak: 'item_leather_armor',
  chain_mail: 'item_chain_mail',
  plate_armor: 'item_chain_mail',
  obsidian_plate: 'item_chain_mail',
  iron_mace: 'item_mace',
  steel_spear: 'item_spear',
  apprentice_robe: 'item_robe',
  scholar_robe: 'item_robe',
  apprentice_staff: 'item_staff',
  oak_staff: 'item_staff',
  crimson_staff: 'item_staff',
  guardian_halberd: 'item_spear',
  crypt_bulwark: 'item_chain_mail',
  crypt_stalker_bow: 'item_bow',
  soul_lantern: 'item_staff',
  queen_venom_fang: 'item_rusty_dagger',
  thorn_longbow: 'item_bow',
  sporeguard_mantle: 'item_leather_armor',
  mycelium_staff: 'item_staff',
  warden_ember_blade: 'item_iron_sword',
  warden_aegis: 'item_chain_mail',
  obsidian_crossbow: 'item_crossbow',
  abyssal_focus_staff: 'item_staff',
  ga_sun_staff: 'item_staff',
  ga_mana_cycle_staff: 'item_staff',
  ga_storm_longbow: 'item_bow',
  ga_giant_axe: 'item_battle_axe',
  ga_midas_dagger: 'item_rusty_dagger',
  ga_immortal_plate: 'item_chain_mail',
  ga_merchant_cloak: 'item_leather_armor',
  ga_arcane_vestment: 'item_robe',
  fk_royal_greatsword: 'item_iron_sword',
  fk_silver_longbow: 'item_bow',
  fk_cathedral_scepter: 'item_staff',
  fk_royal_guard_mail: 'item_chain_mail',
  fk_garden_cloak: 'item_leather_armor',
  fk_kings_vestment: 'item_robe',
  sc_bone_scythe: 'item_battle_axe',
  sc_steel_aegis: 'item_chain_mail',
  sc_storm_bow: 'item_bow',
  sc_viper_cloak: 'item_leather_armor',
  sc_flame_staff: 'item_staff',
  sc_wraith_lantern: 'item_staff',
  sc_golden_halberd: 'item_spear',
};

const ITEM_KIND_FALLBACK: Record<ItemKind, TextureKey> = {
  consumable: 'item_healing_potion',
  weapon: 'item_iron_sword',
  armor: 'item_leather_armor',
};

/** 엔진 RNG를 소비하지 않는 결정적 좌표 해시로 바닥 타일 변형을 선택합니다. */
export function deterministicTileVariant(
  seed: string,
  floor: number,
  x: number,
  y: number,
): 0 | 1 {
  let h = (floor * 73856093) ^ (x * 19349663) ^ (y * 83492791);
  for (let i = 0; i < seed.length; i += 1) {
    h = (Math.imul(h ^ seed.charCodeAt(i), 2654435761) >>> 0);
  }
  return (h & 7) === 0 ? 1 : 0;
}

/** 실행 난수는 소비하지 않고 시드·층·좌표로 같은 생물군계의 바닥 무늬를 고정한다. */
export function resolveFloorTextureKey(
  biome: BiomeKind,
  seed: string,
  floor: number,
  x: number,
  y: number,
): TextureKey {
  const variants = BIOME_FLOORS[biome];
  const idx = deterministicTileVariant(seed, floor, x, y);
  return variants[idx];
}

/** 벽은 같은 생물군계 안에서 한 텍스처를 공유한다. */
export function resolveWallTextureKey(biome: BiomeKind): TextureKey {
  return BIOME_WALLS[biome];
}

/** 지형에 덧씌울 표식이 없는 타일은 null로 둔다. */
export function resolveFeatureTextureKey(tile: TileKind): TextureKey | null {
  return FEATURE_TILE_KEYS[tile] ?? null;
}

/** 플레이어는 직업별 그림을 쓰고 미등록 직업·적은 각각 전사와 고블린으로 대체한다. */
export function resolveActorTextureKey(
  kind: string,
  classId?: string,
): TextureKey {
  if (kind === 'player') {
    return (classId && CLASS_TEXTURE_KEYS[classId]) || 'class_warrior';
  }
  return ENEMY_TEXTURE_KEYS[kind] ?? 'enemy_goblin';
}

/** 개별 물품 그림이 없으면 같은 종류의 기본 그림을 쓴다. */
export function resolveItemTextureKey(
  defId: string,
  kind: ItemKind,
): TextureKey {
  return ITEM_DEF_TEXTURE_KEYS[defId] ?? ITEM_KIND_FALLBACK[kind];
}
