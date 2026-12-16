import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import type { GameState, ItemInstance } from '../engine/types.ts';

const id = z.string().min(1);
const bottle = z.strictObject({
  defId: id, rarity: z.enum(['common', 'magic', 'rare', 'unique']), itemId: id.nullable(),
});
type Bottle = z.infer<typeof bottle>;
const binding = z.union([z.literal('primary'), z.strictObject({ skillId: id })]).nullable();
export const loadoutSchema = z.strictObject({
  belt: z.array(bottle.nullable()).length(4).readonly(),
  bindings: z.array(binding).length(6).readonly(),
});
export type Loadout = z.infer<typeof loadoutSchema>;
export const assignments = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('assign_belt'), slot: z.int().min(0).max(3), itemId: id.nullable() }),
  z.strictObject({ type: z.literal('bind_skill'), slot: z.int().min(0).max(5), binding }),
  z.strictObject({ type: z.literal('reset_bindings') }),
]);
export type Assignment = z.infer<typeof assignments>;
type Inventory = GameState['player']['inventory'];

function matches(item: ItemInstance, slot: Bottle) {
  return item.kind === 'consumable' && item.defId === slot.defId && (item.rarity ?? 'common') === slot.rarity;
}

function bottleOf(item: ItemInstance): Bottle {
  return { defId: item.defId, rarity: item.rarity ?? 'common', itemId: null };
}

/** 병은 가방에만 있다. 다른 칸에 꽂힌 병을 빼지 않고 비어 있는 칸부터 번호순으로 채운다. */
function refill(belt: Loadout['belt'], inventory: Inventory) {
  const used = new Set<string>();
  const kept = belt.map(slot => {
    if (!slot?.itemId) return slot;
    if (used.has(slot.itemId) || !inventory.some(i => i.id === slot.itemId && matches(i, slot))) {
      return { ...slot, itemId: null };
    }
    used.add(slot.itemId);
    return slot;
  });
  return kept.map(slot => {
    if (!slot || slot.itemId) return slot;
    const next = inventory.find(i => matches(i, slot) && !used.has(i.id));
    if (!next) return slot;
    used.add(next.id);
    return { ...slot, itemId: next.id };
  });
}

/** 수동 해제한 칸은 기존 재고를 재검사해 자동으로 되돌리지 않는다. 획득 시에만 새 종류를 등록한다. */
function stock(slots: Loadout['belt'], before: Inventory, inventory: Inventory) {
  const belt = [...slots];
  for (const item of inventory) {
    const free = belt.indexOf(null);
    if (free < 0) break;
    if (item.kind === 'consumable' && !before.some(i => i.id === item.id) &&
      !belt.some(slot => slot && matches(item, slot))) belt[free] = bottleOf(item);
  }
  return refill(belt, inventory);
}

export function basicSpell(hero: string) {
  return hero === 'pyromancer' ? 'firebolt' : hero === 'fire_elemental' ? 'ember' : undefined;
}

function defaults(game: GameState): Loadout['bindings'] {
  const skills = game.player.skills;
  const second = skills.find(id => id !== basicSpell(game.classId));
  return ['primary', second ? { skillId: second } : null, ...Array.from({ length: 4 }, (_, i) => {
    const skillId = skills[i];
    return skillId ? { skillId } : null;
  })];
}

export function initialLoadout(game: GameState): Loadout {
  return { belt: stock([null, null, null, null], [], game.player.inventory), bindings: defaults(game) };
}

/** 기술은 장착 순서가 바뀌어도 같은 ID를 가리킨다. 해제한 기술을 다른 기술로 대체 발동하지 않는다. */
export function syncLoadout(loadout: Loadout, before: GameState, game: GameState): Loadout {
  const { inventory, skills } = game.player;
  if (inventory === before.player.inventory && skills === before.player.skills) return loadout;
  const belt = inventory === before.player.inventory ? loadout.belt : stock(loadout.belt, before.player.inventory, inventory);
  const bindings = loadout.bindings.map(entry => entry && entry !== 'primary' && !skills.includes(entry.skillId) ? null : entry);
  return { belt, bindings };
}

export function validLoadout(loadout: Loadout, game: GameState, pack: ContentPack) {
  const filled = refill(loadout.belt, game.player.inventory);
  return loadout.belt.every((slot, index) => !slot || pack.items.get(slot.defId)?.kind === 'consumable' &&
    slot.itemId === filled[index]?.itemId) &&
    loadout.bindings.every(entry => !entry || entry === 'primary' || game.player.skills.includes(entry.skillId));
}

export function assign(loadout: Loadout, game: GameState, action: Assignment): Loadout | undefined {
  if (action.type === 'reset_bindings') return { ...loadout, bindings: defaults(game) };
  const { slot } = action;
  if (!Number.isInteger(slot) || slot < 0) return;
  if (action.type === 'bind_skill') {
    const { binding } = action;
    if (slot >= loadout.bindings.length || binding && binding !== 'primary' && !game.player.skills.includes(binding.skillId)) return;
    return { ...loadout, bindings: loadout.bindings.map((entry, i) => i === slot ? binding : entry) };
  }
  const inventory = game.player.inventory;
  const item = inventory.find(i => i.id === action.itemId);
  if (slot >= loadout.belt.length || action.itemId !== null && item?.kind !== 'consumable') return;
  const belt = loadout.belt.map((entry, i) => i === slot ? item ? bottleOf(item) : null : entry);
  return { ...loadout, belt: refill(belt, inventory) };
}

/** 예비 재고는 같은 종류의 첫 칸에만 합산한다. 네 숫자의 합이 실제 배정된 종류의 총 재고다. */
export function beltView(belt: Loadout['belt'], inventory: Inventory, pack: ContentPack) {
  return belt.map(slot => {
    if (!slot) return null;
    const same = belt.filter(s => s?.defId === slot.defId && s.rarity === slot.rarity);
    const spare = same[0] === slot ? inventory.filter(item => matches(item, slot)).length -
      same.filter(s => s?.itemId).length : 0;
    return { ...slot, name: pack.items.get(slot.defId)?.name ?? slot.defId, count: Number(Boolean(slot.itemId)) + spare };
  });
}
