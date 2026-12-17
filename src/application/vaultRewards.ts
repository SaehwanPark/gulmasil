import type { ContentPack } from '../content/schema.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import type { ItemInstance } from '../engine/types.ts';
import { primaryAttack } from './clockLoot.ts';
import type { District } from './fieldShape.ts';

export type Gear = 'weapon' | 'armor';
type Prize = readonly [base: string, name: string, properties: Partial<Pick<ItemInstance,
  'attackBonus' | 'range' | 'shootPierceCount' | 'aoeRadiusBonus' | 'defenseBonus' | 'onKillHealHp' | 'onKillGainMana' |
  'maxHpBonus' | 'maxManaBonus' | 'maxStaminaBonus' | 'fireResist' | 'meleePowerBonus' | 'rangedPowerBonus' | 'spellPowerBonus'>>];
type Selection = Record<ReturnType<typeof primaryAttack>['kind'], Prize>;

// 첫 무기를 끝까지 쓸 수 있도록 사거리·범위·처치 회복·위력을 함께 올리지 않는다.
const weapons = {
  watch: {
    melee: ['steel_spear', '회랑 파수창', { attackBonus: 6 }],
    ranged: ['hunting_bow', '바람구멍 단궁', { attackBonus: 4, shootPierceCount: 1 }],
    spell: ['oak_staff', '잿불꽃 지팡이', { aoeRadiusBonus: 1 }],
  },
  rampart: {
    melee: ['iron_mace', '성벽 파쇄추', { attackBonus: 6, maxHpBonus: 3 }],
    ranged: ['composite_bow', '성벽 장궁', { attackBonus: 4, maxStaminaBonus: 2 }],
    spell: ['oak_staff', '봉화 지팡이', { maxManaBonus: 6, onKillGainMana: 1 }],
  },
  hunt: {
    melee: ['iron_sword', '사냥꾼의 검', { attackBonus: 7, onKillHealHp: 1 }],
    ranged: ['hunting_bow', '사냥매의 활', { attackBonus: 5, onKillHealHp: 1 }],
    spell: ['oak_staff', '뿌리 지팡이', { attackBonus: 5, onKillHealHp: 2 }],
  },
  rush: {
    melee: ['rusty_dagger', '돌격 단검', { attackBonus: 6, maxStaminaBonus: 3 }],
    ranged: ['hunting_bow', '연쇄 단궁', { attackBonus: 5, range: 4, shootPierceCount: 2 }],
    spell: ['oak_staff', '폭풍 지팡이', { attackBonus: 5, maxManaBonus: 2, aoeRadiusBonus: 1 }],
  },
} as const satisfies Record<string, Selection>;

const armors = {
  watch: {
    melee: ['chain_mail', '종지기 사슬갑옷', { defenseBonus: 4, onKillHealHp: 1 }],
    ranged: ['leather_armor', '추적자의 가죽옷', { defenseBonus: 3, onKillHealHp: 1 }],
    spell: ['apprentice_robe', '불씨의 예복', { defenseBonus: 2, onKillGainMana: 1 }],
  },
  convoy: {
    melee: ['chain_mail', '원정대 흉갑', { defenseBonus: 4, maxHpBonus: 6 }],
    ranged: ['leather_armor', '척후대 조끼', { defenseBonus: 3, maxHpBonus: 6 }],
    spell: ['apprentice_robe', '순례자 예복', { defenseBonus: 2, maxHpBonus: 6 }],
  },
  forge: {
    melee: ['chain_mail', '화로지기 사슬갑옷', { defenseBonus: 4, fireResist: 3 }],
    ranged: ['leather_armor', '잿빛 망토', { defenseBonus: 3, fireResist: 3 }],
    spell: ['apprentice_robe', '내화 예복', { defenseBonus: 2, fireResist: 3 }],
  },
  banner: {
    melee: ['chain_mail', '돌격대 사슬갑옷', { defenseBonus: 4, meleePowerBonus: 1, maxStaminaBonus: 2 }],
    ranged: ['leather_armor', '명사수 가죽옷', { defenseBonus: 3, rangedPowerBonus: 1, maxHpBonus: 4 }],
    spell: ['apprentice_robe', '전투마법사 예복', { defenseBonus: 2, spellPowerBonus: 1, maxHpBonus: 4 }],
  },
} as const satisfies Record<string, Selection>;

// 연습은 같은 층의 전편과 같다. 관문 안쪽의 성소 무기·회랑 방어구는 별도로 남는다.
const stores = {
  bridge: { weapon: 'rampart', armor: 'convoy' },
  court: { weapon: 'watch', armor: 'watch' },
  prison: { weapon: 'hunt', armor: 'convoy' },
  market: { weapon: 'watch', armor: 'forge' },
  mine: { weapon: 'rampart', armor: 'watch' },
  doors: { weapon: 'rush', armor: 'convoy' },
  shrine: { weapon: 'hunt', armor: 'banner' },
  gallery: { weapon: 'watch', armor: 'convoy' },
  fort: { weapon: 'rush', armor: 'forge' },
  heart: { weapon: 'rampart', armor: 'banner' },
} as const satisfies Record<District, { weapon: keyof typeof weapons; armor: keyof typeof armors }>;

/** 규칙 31~35의 보관소는 전장과 관계없이 중정의 이름과 속성을 보존한다. */
export function prize(pack: ContentPack, hero: string, gear: Gear, id: string, course: District, rules: number): ItemInstance {
  const store = stores[rules >= 36 ? course : 'court'];
  const selection = gear === 'weapon' ? weapons[store.weapon] : armors[store.armor];
  const category = primaryAttack(hero).kind;
  const [base, name, properties] = hero === 'rogue' && gear === 'weapon'
    ? ['rusty_dagger', '돌격 단검', weapons[store.weapon].melee[2]] as const
    : selection[hero === 'rogue' ? 'ranged' : category];
  const def = pack.items.get(base);
  if (!def || def.kind !== gear) throw new Error('전장 장비 정의 오류 ' + base);
  return { ...createBaseItemInstance(def, id), ...properties, name, rarity: 'rare',
    description: gear === 'weapon' ? '외곽 무기고에 숨겨 둔 무기.' : '보물방을 지키던 부대의 방어구.' };
}
