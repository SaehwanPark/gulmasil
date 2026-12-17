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

/** 소모품의 종류와 희귀도가 물약 칸의 지정과 모두 일치해야 한다. */
function matches(item: ItemInstance, slot: Bottle) {
  return item.kind === 'consumable' && item.defId === slot.defId && (item.rarity ?? 'common') === slot.rarity;
}

/** 사용할 개체 ID와 보충에 필요한 물품 종류·희귀도를 함께 기억한다. */
function bottleOf(item: ItemInstance): Bottle {
  return { defId: item.defId, rarity: item.rarity ?? 'common', itemId: null };
}

/** 병은 가방에만 있다. 다른 칸에 꽂힌 병을 빼지 않고 비어 있는 칸부터 번호순으로 채운다. */
function refill(belt: Loadout['belt'], inventory: Inventory) {
  const used = new Set<string>();
  const kept = belt.map(/** 다른 칸에 예약됐거나 가방에서 사라진 개체와의 연결을 푼다. */ slot => {
    if (!slot?.itemId) return slot;
    if (used.has(slot.itemId) || !inventory.some(
      /** 지정한 개체가 가방에 남아 있고 물약 조건에 맞는지 확인한다. */
      i => i.id === slot.itemId && matches(i, slot))) {
      return { ...slot, itemId: null };
    }
    used.add(slot.itemId);
    return slot;
  });
  return kept.map(/** 종류 지정이 남은 빈칸만 가방 순서로 보충한다. */ slot => {
    if (!slot || slot.itemId) return slot;
    const next = inventory.find(/** 아직 다른 칸이 쓰지 않는 첫 일치 물품을 찾는다. */ i => matches(i, slot) && !used.has(i.id));
    if (!next) return slot;
    used.add(next.id);
    return { ...slot, itemId: next.id };
  });
}

/** 이미 검증한 구 저장에서 같은 위치·종류의 지정 병을 보존하고, 분리해 생긴 여분만 보충한다. */
export function restoreBelt(belt: Loadout['belt'], before: Inventory, after: Inventory) {
  const restored = belt.map(/** 같은 종류의 예비 병이 먼저 있어도 지정한 병부터 찾는다. */ slot => {
    if (!slot?.itemId) return slot;
    const index = before.findIndex(/** 옛 번호만으로는 장비와 물약을 구별할 수 없다. */
      item => item.id === slot.itemId && matches(item, slot));
    return { ...slot, itemId: after[index]?.id ?? null };
  });
  return refill(restored, after);
}

/** 수동 해제한 칸은 기존 재고를 재검사해 자동으로 되돌리지 않는다. 획득 시에만 새 종류를 등록한다. */
function stock(slots: Loadout['belt'], before: Inventory, inventory: Inventory) {
  const belt = [...slots];
  for (const item of inventory) {
    const free = belt.indexOf(null);
    if (free < 0) break;
    if (item.kind === 'consumable' && !before.some(/** 가방에 새로 들어온 개체만 자동 배정한다. */ i => i.id === item.id) &&
      !belt.some(
        /** 이미 같은 종류와 등급을 배정했다면 새 칸을 차지하지 않는다. */
        slot => slot && matches(item, slot))) belt[free] = bottleOf(item);
  }
  return refill(belt, inventory);
}

/** 기본 공격을 주문으로 쓰는 직업의 기술 ID를 찾는다. 다른 직업은 지정하지 않는다. */
export function basicSpell({ classId, player }: Pick<GameState, 'classId' | 'player'>) {
  if (classId === 'fire_elemental') return 'ember';
  if (classId === 'pyromancer') return (player.learnedSkills ?? player.skills).includes('ember') ? 'ember' : 'firebolt';
  return undefined;
}

/** 기본 공격·보조 기술과 장착 순서의 기술 네 칸을 초기화한다. */
function defaults(game: GameState): Loadout['bindings'] {
  const skills = game.player.skills;
  const second = skills.find(/** 기본 주문과 겹치지 않는 첫 장착 기술을 보조 입력에 둔다. */ id => id !== basicSpell(game));
  return ['primary', second ? { skillId: second } : null, ...Array.from({ length: 4 },
    /** 네 기술 입력에 대응하는 장착 기술이 없으면 빈칸을 유지한다. */
    (_, i) => {
      const skillId = skills[i];
      return skillId ? { skillId } : null;
    })];
}

/** 실행 시작 시 소지한 소모품을 네 칸에 채우고 기본 기술 입력을 정한다. */
export function initialLoadout(game: GameState): Loadout {
  return { belt: stock([null, null, null, null], [], game.player.inventory), bindings: defaults(game) };
}

/** 기술은 장착 순서가 바뀌어도 같은 ID를 가리킨다. 해제한 기술을 다른 기술로 대체 발동하지 않는다. */
export function syncLoadout(loadout: Loadout, before: GameState, game: GameState): Loadout {
  const { inventory, skills } = game.player;
  if (inventory === before.player.inventory && skills === before.player.skills) return loadout;
  const belt = inventory === before.player.inventory ? loadout.belt : stock(loadout.belt, before.player.inventory, inventory);
  const bindings = loadout.bindings.map(
    /** 장착이 풀린 기술의 지정만 지우고 나머지 입력은 유지한다. */
    entry => entry && entry !== 'primary' && !skills.includes(entry.skillId) ? null : entry);
  return { belt, bindings };
}

/** 저장된 물약 개체 배정과 입력 기술을 현재 가방·콘텐츠·장착 목록으로 검증한다. */
export function validLoadout(loadout: Loadout, game: GameState, pack: ContentPack) {
  const filled = refill(loadout.belt, game.player.inventory);
  return loadout.belt.every(
    /** 소모품 정의가 유효하고 다시 채워도 같은 개체가 연결되어야 한다. */
    (slot, index) => !slot || pack.items.get(slot.defId)?.kind === 'consumable' &&
    slot.itemId === filled[index]?.itemId) &&
    loadout.bindings.every(
      /** 빈칸·기본 공격 외에는 장착된 기술만 허용한다. */
      entry => !entry || entry === 'primary' || game.player.skills.includes(entry.skillId));
}

/** 기술과 물약의 지정·해제·초기화를 적용한다. 잘못된 칸이나 대상이면 undefined를 돌려준다. */
export function assign(loadout: Loadout, game: GameState, action: Assignment): Loadout | undefined {
  if (action.type === 'reset_bindings') return { ...loadout, bindings: defaults(game) };
  const { slot } = action;
  if (!Number.isInteger(slot) || slot < 0) return;
  if (action.type === 'bind_skill') {
    const { binding } = action;
    if (slot >= loadout.bindings.length || binding && binding !== 'primary' && !game.player.skills.includes(binding.skillId)) return;
    return { ...loadout, bindings: loadout.bindings.map(
      /** 선택한 기술 입력 하나에만 새 지정을 쓴다. */
      (entry, i) => i === slot ? binding : entry) };
  }
  const inventory = game.player.inventory;
  const item = inventory.find(/** 지정할 물약 개체가 가방에 실제로 있는지 조회한다. */ i => i.id === action.itemId);
  if (slot >= loadout.belt.length || action.itemId !== null && item?.kind !== 'consumable') return;
  const belt = loadout.belt.map(
    /** 선택한 물약 칸을 바꾸거나 수동으로 비운다. */
    (entry, i) => i === slot ? item ? bottleOf(item) : null : entry);
  return { ...loadout, belt: refill(belt, inventory) };
}

/** 예비 재고는 같은 종류의 첫 칸에만 합산한다. 네 숫자의 합이 실제 배정된 종류의 총 재고다. */
export function beltView(belt: Loadout['belt'], inventory: Inventory, pack: ContentPack) {
  return belt.map(/** 비어 있는 칸은 유지하고 나머지는 화면에 표시할 이름과 수량을 계산한다. */ slot => {
    if (!slot) return null;
    const same = belt.filter(
      /** 종류·희귀도가 같은 칸을 순서대로 모은다. */
      s => s?.defId === slot.defId && s.rarity === slot.rarity);
    const spare = same[0] === slot ? inventory.filter(
      /** 해당 물약과 일치하는 가방 전체 재고를 센다. */
      item => matches(item, slot)).length -
      same.filter(/** 이미 개별 칸에 배정한 수량을 예비 재고에서 뺀다. */ s => s?.itemId).length : 0;
    return { ...slot, name: pack.items.get(slot.defId)?.name ?? slot.defId, count: Number(Boolean(slot.itemId)) + spare };
  });
}
