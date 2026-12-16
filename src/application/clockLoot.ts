import { syncLoadout } from './loadout.ts';
import type { ContentPack } from '../content/schema.ts';
import { isClassPreferredItem } from '../engine/loot.ts';
import { getCurrentFloorState, isInventoryFull, MAX_INVENTORY_SIZE } from '../engine/step.ts';
import { effectiveDefense, effectiveMeleePower, effectiveRangedPower, effectiveSpellPower, equipFromBag, isEquipmentItemInstance } from '../engine/tactics.ts';
import { sameCoord, type GameEvent, type GameState, type ItemInstance } from '../engine/types.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

const attacks = { melee: effectiveMeleePower, ranged: effectiveRangedPower, spell: effectiveSpellPower };

/** 무기 종류와 무관하게 자동 장착과 상태창이 같은 직업 기준을 쓴다. */
export function primaryAttack(classId: string) {
  const kind = classId === 'pyromancer' || classId === 'fire_elemental' ? 'spell' : classId === 'ranger' || classId === 'goblin_archer' ? 'ranged' : 'melee';
  return { kind, power: attacks[kind] } as const;
}

/** 직업 주 공격력 또는 방어력이 같으면 수동으로 고른 장비를 유지한다. */
export function upgrade(game: GameState, item: ItemInstance, content: ContentPack, rules: ExperimentalClockState['rules']): GameState {
  const preferred = rules < 26 ? game.classId
    : game.classId === 'goblin_archer' ? 'ranger' : game.classId === 'fire_elemental' ? 'pyromancer' : game.classId;
  if (!isEquipmentItemInstance(item) || !isClassPreferredItem(item, preferred)) return game;
  if (item.kind === 'armor' && game.player.equippedArmor?.buoyant) return game;
  const player = equipFromBag(game.player, item);
  const score = item.kind === 'armor' ? effectiveDefense
    : primaryAttack(game.classId).power;
  if (score(player, content) <= score(game.player, content)) return game;
  return { ...game, player, eventLog: [...game.eventLog,
    { type: 'item_equipped', itemId: item.id, itemName: item.name, slot: item.kind }] };
}

function take(game: GameState, item: ItemInstance, content: ContentPack, rules: ExperimentalClockState['rules'], drop?: ItemInstance) {
  const { player } = game;
  const floor = getCurrentFloorState(game);
  const groundItems = floor.groundItems.filter(entry => entry.item !== item);
  const inventory = player.inventory.filter(entry => entry !== drop);
  const events: GameEvent[] = [];
  if (drop) {
    groundItems.push({ item: drop, pos: player.pos });
    events.push({ type: 'item_dropped', itemId: drop.id, itemName: drop.name });
  }
  inventory.push(item);
  events.push({ type: 'item_picked_up', itemId: item.id, itemName: item.name });
  return upgrade({
    ...game, player: { ...player, inventory }, eventLog: [...game.eventLog, ...events],
    floors: game.floors.map(entry => entry === floor ? { ...floor, groundItems } : entry),
  }, item, content, rules);
}

function publish(state: ExperimentalClockState, game: GameState): ExperimentalClockState {
  const events = game.eventLog.slice(state.game.eventLog.length);
  return { ...state, game, loadout: syncLoadout(state.loadout, state.game, game), publicEvents: [...state.publicEvents, ...events] };
}

/** 진입 당시의 물건만 처리한다. 교환으로 내려놓은 물건은 다시 진입할 때까지 제외한다. */
export function collectOnEntry(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  let game = state.game;
  const here = getCurrentFloorState(game).groundItems.filter(entry => sameCoord(entry.pos, game.player.pos));
  if (!here.length) return state;
  for (const [index, entry] of here.entries()) {
    if (isInventoryFull(game, game.player)) {
      return { ...publish(state, game), paused: true, sneakHeld: undefined, steering: undefined, primaryHeld: undefined, jumpHeld: undefined, queued: undefined,
        lootIds: here.slice(index).map(next => next.item.id) };
    }
    game = take(game, entry.item, content, state.rules);
  }
  return publish(state, game);
}

/** 명시한 가방 물건과 교환하거나 발밑에 남긴다. 마지막 선택 후에도 정지를 유지한다. */
export function resolveLoot(state: ExperimentalClockState, content: ContentPack, dropId?: string) {
  const { game, lootIds } = state;
  const item = getCurrentFloorState(game).groundItems.find(entry =>
    sameCoord(entry.pos, game.player.pos) && entry.item.id === lootIds?.[0])?.item;
  if (!item || !lootIds || !state.paused) return undefined;
  const drop = game.player.inventory.find(entry => entry.id === dropId);
  if (dropId !== undefined && !drop) return undefined;
  const next = drop ? publish(state, take(game, item, content, state.rules, drop)) : state;
  return { ...next, lootIds: lootIds.length > 1 ? lootIds.slice(1) : undefined };
}

/** 제한을 켤 때 기존 소지품을 잃지 않는다. */
export function setBagLimit(state: ExperimentalClockState, limited: boolean) {
  if (state.rules < 10 || !state.paused || state.lootIds || state.game.pendingBossReward ||
    limited && state.game.player.inventory.length > MAX_INVENTORY_SIZE) return undefined;
  return { ...state, game: { ...state.game, unlimitedInventory: !limited } };
}
