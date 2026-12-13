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
export function weaponModel(part: Part, item: Item) {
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
    part(0.028, 0.067, -0.04, 0.012, 0.012, 0.44, 0xeac788);
  } else if (shape === 'crossbow') {
    part(0, .11, -.1, .08, .09, .52, wood);
    part(0, .13, -.3, .53, .046, .06, steel);
    part(0, .17, -.15, .02, .02, .55, gold);
    for (const side of [-1, 1]) part(.24 * side, .13, -.25, .04, .04, .12, gold);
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
