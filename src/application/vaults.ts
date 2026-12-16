import type { ContentPack } from '../content/schema.ts';
import type { Company } from '../engine/company.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import type { Coord, FloorState, ItemInstance, Surface, TileKind } from '../engine/types.ts';
import { primaryAttack } from './clockLoot.ts';
import { sentry } from './court.ts';

type Gear = 'weapon' | 'armor';
type Prize = readonly [base: string, name: string, properties: Partial<Pick<ItemInstance,
  'attackBonus' | 'shootPierceCount' | 'aoeRadiusBonus' | 'defenseBonus' | 'onKillHealHp' | 'onKillGainMana'>>];

/** 초반에는 측면·관통·범위를 선택한다. 성소 무기와 회랑 방어구는 각각 위력과 직업 능력에서 이점이 남는다. */
const stock = {
  weapon: {
    melee: ['steel_spear', '회랑 파수창', { attackBonus: 6 }],
    ranged: ['hunting_bow', '바람구멍 단궁', { attackBonus: 4, shootPierceCount: 1 }],
    spell: ['oak_staff', '잿불꽃 지팡이', { aoeRadiusBonus: 1 }],
  },
  armor: {
    melee: ['chain_mail', '종지기 사슬갑옷', { defenseBonus: 4, onKillHealHp: 1 }],
    ranged: ['leather_armor', '추적자의 가죽옷', { defenseBonus: 3, onKillHealHp: 1 }],
    spell: ['apprentice_robe', '불씨의 예복', { defenseBonus: 2, onKillGainMana: 1 }],
  },
} as const satisfies Record<Gear, Record<ReturnType<typeof primaryAttack>['kind'], Prize>>;

function prize(pack: ContentPack, hero: string, gear: Gear, id: string): ItemInstance {
  const [base, name, properties] = stock[gear][primaryAttack(hero).kind];
  const def = pack.items.get(base);
  if (!def || def.kind !== gear) throw new Error('전장 장비 정의 오류 ' + base);
  return { ...createBaseItemInstance(def, id), ...properties, name, rarity: 'rare',
    description: gear === 'weapon' ? '외곽 무기고에 숨겨 둔 무기.' : '보물방을 지키던 부대의 방어구.' };
}

export interface Vault {
  readonly gear: Gear;
  readonly at: (out: number, north: number) => Coord;
}

type Post = readonly [rank: Company['rank'], out: number, north: number];
const guards: Record<Gear, readonly Post[]> = {
  weapon: [['captain', 9, 7], ['shield', 5, 7], ['scout', 7, 6], ['soldier', 10, 6], ['bow', 11, 9]],
  armor: [['captain', 9, 7], ['shield', 5, 6], ['shield', 5, 8], ['scout', 8, 6], ['bow', 11, 9],
    ['bow', 7, 10], ['hex', 11, 6]],
};

/** 심장은 중앙의 단계별 증원과 겹치지 않도록 양옆에 소수의 후위만 둔다. */
const rear: Record<Gear, readonly Post[]> = {
  weapon: [['captain', 9, 7], ['shield', 5, 7], ['bow', 11, 9]],
  armor: [['captain', 9, 7], ['shield', 5, 6], ['bow', 7, 10], ['hex', 11, 6]],
};

/** 바깥쪽을 향해 두 단을 오른다. 옆으로 떨어지면 마당, 끝에서 내려서면 경비의 뒤편이다. */
export function carveVault(vault: Vault, tiles: TileKind[][], ground: Surface[][]) {
  const roof: Coord[] = [];
  const { at } = vault;
  for (let out = 0; out <= 13; out++) {
    for (let north = -2; north <= 11; north++) {
      const p = at(out, north);
      const row = tiles[p.y], levels = ground[p.y], surface = levels?.[p.x];
      if (!row || !levels || !surface) throw new Error('보물방 범위 초과');
      const cover = north === 4 && (out === 3 || out >= 10 && out <= 11) || out === 3 && north === 9;
      row[p.x] = cover ? 'wall' : 'floor';
      if (out < 2 || out > 9 || Math.abs(north) > 1) continue;
      levels[p.x] = { ...surface, level: surface.level + (out < 5 ? .6 : 1.6) };
      roof.push(p);
    }
  }
  return roof;
}

/** 선택 지휘관은 보스 등급이어도 gateBossId나 isBoss를 부여하지 않는다. */
export function stockVaults(field: FloorState, pack: ContentPack, hero: string, course: string, vaults: readonly Vault[]) {
  const enemies = [...field.enemies], groundItems = [...field.groundItems];
  for (const { gear, at } of vaults) {
    const band = course + '-' + gear;
    groundItems.push({ pos: at(9, 2), item: prize(pack, hero, gear, band + '-prize') });
    if (gear === 'weapon') {
      const potion = pack.items.get('greater_healing_potion');
      if (!potion) throw new Error('다락 보급 누락');
      groundItems.push({ pos: at(5, 0), item: createBaseItemInstance(potion, course + '-loft') });
    }
    const posts = course === 'heart' ? rear : guards;
    for (const [i, [rank, out, north]] of posts[gear].entries()) {
      const post = sentry(pack, rank, at(out, north), band + '-' + i, band);
      const boss = rank === 'captain' && gear === 'armor';
      enemies.push({ ...post, fovRadius: rank === 'captain' ? 6 : 4,
        ...(rank === 'captain' && { name: boss ? '선택 중간보스 · 황금 깃발장' : '무기고 정예 대장' }),
        ...(boss && { tier: 'boss', attack: 5, maxHp: 88, hp: 88 }),
      });
    }
  }
  return { ...field, enemies, groundItems };
}
