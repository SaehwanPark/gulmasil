import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { weaponShape } from '../src/adventure/models.ts';

const pack = getNodeContentPack();

it.each([
  ['steel_spear', 'spear'], ['iron_sword', 'sword'], ['iron_mace', 'mace'], ['battle_axe', 'axe'],
  ['heavy_crossbow', 'crossbow'], ['hunting_bow', 'bow'], ['apprentice_staff', 'staff'],
])('%s 모델은 공격 계열 대신 장착 정의를 따른다', (id, shape) => {
  const item = pack.items.get(id);
  if (!item) throw new Error(id);
  expect(weaponShape({ ...item, defId: id })).toBe(shape);
});
