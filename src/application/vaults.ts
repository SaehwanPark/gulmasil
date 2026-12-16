import type { ContentPack } from '../content/schema.ts';
import type { Company } from '../engine/company.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import type { Coord, FloorState, Surface, TileKind } from '../engine/types.ts';
import type { District } from './fieldShape.ts';
import { prize, type Gear } from './vaultRewards.ts';
import { sentry } from './court.ts';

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
export function stockVaults(field: FloorState, pack: ContentPack, hero: string, course: District, vaults: readonly Vault[], rules: number) {
  const enemies = [...field.enemies], groundItems = [...field.groundItems];
  for (const { gear, at } of vaults) {
    const band = course + '-' + gear;
    groundItems.push({ pos: at(9, 2), item: prize(pack, hero, gear, band + '-prize', course, rules) });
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
