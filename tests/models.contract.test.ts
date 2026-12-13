import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { floorModel, weaponShape } from '../src/adventure/models.ts';

const pack = getNodeContentPack();

it.each([
  ['steel_spear', 'spear'], ['iron_sword', 'sword'], ['iron_mace', 'mace'], ['battle_axe', 'axe'],
  ['heavy_crossbow', 'crossbow'], ['hunting_bow', 'bow'], ['apprentice_staff', 'staff'],
])('%s 모델은 공격 계열 대신 장착 정의를 따른다', (id, shape) => {
  const item = pack.items.get(id);
  if (!item) throw new Error(id);
  expect(weaponShape({ ...item, defId: id })).toBe(shape);
});

it('기본 팩 물건을 모두 양의 크기로 그리며 로브·가죽·판금은 색 없이도 다르다', () => {
  const shapes = new Map<string, number[][]>();
  for (const item of pack.items.values()) {
    const parts: number[][] = [];
    floorModel((x, y, z, w, h, d) => {
      expect(Math.min(w, h, d)).toBeGreaterThan(0);
      parts.push([x, y, z, w, h, d]);
    }, { ...item, defId: item.id });
    expect(parts.length).toBeGreaterThan(1);
    shapes.set(item.id, parts);
  }
  expect(shapes.get('apprentice_robe')).not.toEqual(shapes.get('leather_armor'));
  expect(shapes.get('plate_armor')).not.toEqual(shapes.get('leather_armor'));
});
