import type { ItemInstance } from '../engine/types.ts';

type Part = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number) => void;
type Item = Pick<ItemInstance, 'defId' | 'weaponType' | 'kind'>;

/** 공격 속도가 같은 무기도 모델은 실제 정의를 따른다. */
export function weaponShape(item: Item) {
  switch (item.defId) {
    case 'iron_mace': return 'mace';
    case 'steel_spear': return 'spear';
    case 'battle_axe': case 'ga_giant_axe': return 'axe';
    case 'guardian_halberd': case 'sc_golden_halberd': return 'halberd';
    case 'sc_bone_scythe': return 'scythe';
    case 'fk_royal_greatsword': case 'forge_titans_edge': return 'greatsword';
    case 'heavy_crossbow': case 'obsidian_crossbow': return 'crossbow';
    case 'sc_wraith_lantern': case 'soul_lantern': return 'lantern';
    default: return item.weaponType === 'melee' ? 'sword' : item.weaponType;
  }
}

/** 손잡이 중심 기준. 바닥에서도 같은 비율과 재질을 사용한다. */
export function weaponModel(part: Part, item: Item, loaded = true) {
  const shape = weaponShape(item);
  const gold = 0xe9b458;
  const steel = item.defId.startsWith('obsidian') ? 0x755ba7 : item.defId === 'rusty_dagger' ? 0xbc6d46 : 0xb7c6db;
  const wood = item.defId === 'hunting_bow' ? 0x965333 : 0x573429;
  const accent = item.defId.includes('flame') || item.defId.includes('ember') || item.defId === 'crimson_staff'
    ? 0xff5327 : item.defId.includes('venom') || item.defId === 'mycelium_staff' ? 0x87ef61
    : item.defId.includes('sun') || item.defId.includes('gold') || item.defId.includes('midas') ? gold : 0x54dfed;
  part(0, 0.05, 0, 0.043, 0.16, 0.045, wood);
  if (shape === 'bow') {
    for (let i = -5; i <= 5; i++) {
      part(0, i * 0.073, i * i * 0.005, 0.036, 0.08, 0.05, i % 4 ? wood : gold);
    }
    part(0, 0, 0.13, 0.005, 0.75, 0.005, 0xf1dcac);
    if (loaded) part(0.028, 0.067, -0.04, 0.012, 0.012, 0.44, 0xeac788);
  } else if (shape === 'crossbow') {
    part(0, .11, -.1, .08, .09, .52, wood);
    part(0, .13, -.3, .53, .046, .06, steel);
    if (loaded) part(0, .17, -.15, .02, .02, .55, gold);
    for (const side of [-1, 1]) part(.24 * side, .13, -.25, .04, .04, .12, gold);
  } else if (shape === 'katana') {
    const wrap = item.defId === 'unique_crimson_edge' ? 0x6b1d28 : item.defId === 'forge_moonlight_katana' ? 0x2f3b66 : 0x2a2433;
    const edge = item.defId === 'unique_crimson_edge' ? 0xffb3a7 : item.defId === 'obsidian_katana' ? 0xd2c0ff : 0xf2f7ff;
    // 긴 자루와 둥근 코등이(쓰바)
    part(0, -.02, 0, .036, .09, .038, wrap);
    part(0, .06, 0, .038, .09, .04, wrap);
    part(0, .125, 0, .11, .022, .11, gold);
    part(0, .125, .048, .06, .022, .035, gold);
    // 완만하게 굽은 외날 칼날(등 + 날)
    const segments = 6;
    for (let i = 0; i < segments; i++) {
      const curve = i * i * 0.0045;
      const y = .16 + i * .078;
      part(curve, y, 0, .042 - i * .002, .085, .02, steel);
      part(curve - .021, y, .003, .016, .086, .015, edge);
    }
    // 뾰족한 칼끝(킷사키)
    const tipCurve = segments * segments * 0.0045;
    part(tipCurve - .004, .16 + segments * .078, 0, .026, .065, .017, edge);
  } else if (shape === 'sword' || shape === 'greatsword' || shape === 'dagger') {
    const length = shape === 'dagger' ? .21 : shape === 'greatsword' ? .49 : .4;
    const width = shape === 'greatsword' ? .135 : .079;
    part(0, .115, 0, .235, .046, .069, gold);
    part(0, .12, .04, .052, .052, .026, accent);
    part(0, .13 + length / 2, 0, width, length, .034, steel);
    part(-width / 4, .13 + length / 2, .004, width * .45, length, .035, 0xe1e8ff);
    for (let i = 0; i < 3; i++) part(0, .14 + length + i * .021, 0, width * (3 - i) / 4, .022, .03, steel);
  } else {
    part(0, .2, 0, .043, .4, .044, wood);
    part(0, .36, 0, .066, .05, .066, gold);
    if (shape === 'staff' || shape === 'lantern') {
      part(0, .46, 0, .105, .14, .105, accent);
      part(0, .46, .04, .048, .094, .05, 0xfff2b4);
      for (const side of [-1, 1]) part(side * .075, .43, 0, .027, .15, .09, gold);
      if (shape === 'lantern') part(0, .52, 0, .19, .04, .15, steel);
    } else if (shape === 'mace') {
      for (const i of [-1, 0, 1]) part(i * .07, .42, 0, .055, .155, .16, steel);
    } else {
      if (shape === 'spear' || shape === 'halberd') {
        for (let i = 0; i < 4; i++) part(0, .405 + i * .055, 0, .104 - i * .026, .056, .043, steel);
      }
      if (shape === 'scythe') {
        for (let i = 0; i < 6; i++) part(-.049 * i, .41 - .005 * i * i, 0, .056, .09 - i * .01, .038, 0xffe0b3);
      } else if (shape !== 'spear') {
        part(-.056, .398, 0, .21, .11, .08, steel);
        part(-.17, .398, 0, .06, .21, .055, 0xe0efff);
      }
    }
  }
}

/** 카타나 전용 왼손 칼집(사야). 납도 자세와 바닥 장식에 공통으로 쓴다. */
export function katanaScabbardModel(part: Part, item: Item) {
  const gold = 0xe9b458;
  const lacquer = item.defId === 'unique_crimson_edge' ? 0x521922 : item.defId === 'forge_moonlight_katana' ? 0x222c4a : 0x211e2a;
  part(0, .04, 0, .054, .055, .046, gold);
  for (let i = 0; i < 6; i++) {
    const curve = i * i * 0.0045;
    part(curve, .09 + i * .078, 0, .052, .086, .04, lacquer);
  }
  part(36 * 0.0045, .57, 0, .048, .05, .038, gold);
}

/** 받침 높이를 제외한 바닥 모델. 서로 다른 종류는 윤곽부터 구분한다. */
export function floorModel(part: Part, item: Item & Pick<ItemInstance, 'armorWeight'>) {
  const gold = 0xffc567;
  if (item.kind === 'weapon') {
    const base = weaponShape(item) === 'bow' ? .42 : .05;
    weaponModel(
      /** 무기 부품의 높이를 바닥에서 띄운 표시 기준점으로 옮긴다. */
      (x, y, z, w, h, d, tint) => part(x, y + base, z, w, h, d, tint), item);
    return;
  }
  if (item.kind === 'armor') {
    const robe = item.armorWeight === 'robe';
    const cloak = item.defId.includes('cloak') || item.defId.includes('mantle');
    const leather = item.defId === 'leather_armor';
    const cloth = robe ? 0x9772ea : cloak ? 0x399378 : leather ? 0xb56c38 :
      item.defId === 'obsidian_plate' ? 0x74608f : 0xb6c4db;
    const hem = robe || cloak ? .2 : .03;
    part(0, hem + .17, 0, .31, .32, .16, cloth);
    part(0, hem + .082, 0, .33, .049, .18, 0x4c3028);
    part(0, hem + .082, .095, .065, .06, .02, gold);
    part(0, hem + .31, 0, .13, .06, .17, 0x292131);
    for (const side of [-1, 1]) {
      part(.19 * side, hem + .26, 0, .107, robe ? .22 : leather ? .065 : .13, .2, cloth);
      part(.09 * side, hem + .25, .085, .024, .16, .024, gold);
    }
    if (robe || cloak) {
      part(0, .11, 0, .39, .21, .19, cloth);
      part(0, .029, 0, .42, .035, .21, gold);
      if (cloak) part(0, .58, 0, .2, .17, .2, cloth);
    } else if (item.defId === 'chain_mail') {
      for (let i = 0; i < 4; i++) part(0, .16 + i * .04, .087, .28, .015, .018, 0x47506a);
    }
  } else if (item.defId === 'antidote_herb') {
    for (const side of [-1, 0, 1]) part(side * .085, .14, 0, .073, side ? .17 : .28, .07, side ? 0x78d841 : 0xccf677);
    part(0, .074, 0, .21, .05, .09, gold);
  } else if (item.defId === 'scroll_of_purification') {
    part(0, .17, 0, .23, .26, .05, 0xffebc0);
    for (const y of [.05, .29]) part(0, y, 0, .31, .075, .09, gold);
    part(0, .17, .03, .08, .08, .03, 0xb53d37);
  } else {
    const liquid = item.defId === 'mana_potion' ? 0x478eff : item.defId === 'elixir_of_vigor' ? 0x47d997 : 0xf44368;
    part(0, .12, 0, .22, .205, .22, liquid);
    part(0, .245, 0, .095, .086, .095, 0xffedc7);
    part(0, .302, 0, .13, .05, .13, gold);
    if (item.defId === 'greater_healing_potion') part(0, .12, 0, .23, .04, .23, gold);
  }
}
