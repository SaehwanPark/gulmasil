import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createBaseItemInstance, createNewRun, getCurrentFloorState } from '../src/engine/index.ts';

const pack = getNodeContentPack();
function bottle(id: string, defId = 'healing_potion') {
  const item = pack.items.get(defId);
  if (!item) throw new Error(defId);
  return createBaseItemInstance(item, id);
}
function scene() {
  const game = createNewRun('travel-1', pack, undefined, 'deep_gauntlet');
  const player = { ...game.player, gold: 10, hp: 1, inventory: [bottle('a'), bottle('b'), bottle('mana', 'mana_potion')] };
  const stock = [bottle('greater', 'greater_healing_potion'), bottle('c')].map(item => ({ item, price: 1, sold: false }));
  const shop = { id: 'shop', name: '상점', pos: player.pos, stock };
  return createExperimentalClock({ ...game, player, floors: game.floors.map(f => f === getCurrentFloorState(game) ? { ...f, enemies: [], shop } : f) });
}

function play(state: ExperimentalClockState, ...inputs: unknown[]) {
  const result = replayClock(state, clockTrace.parse(inputs), pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
function restore(state: ExperimentalClockState) {
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('저장 실패');
  return saved.state;
}
const belt = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation.belt;
const manage = (at: number, action: unknown) => ({ command: 'manage', at, action });
const use = (at: number, slot: number) => ({ command: 'submit', at, intent: { kind: 'potion', slot } });

it('같은 치유 두 칸을 독립 소모하고 상급을 건너뛰어 첫 빈 칸만 보충한다', () => {
  const start = play(scene(), { at: 0, command: 'pause' }, manage(0, { type: 'assign_belt', slot: 1, itemId: 'a' }));
  expect(belt(start).map(s => s?.count)).toEqual([1, 1, undefined, undefined]);
  expect(start.game.player.inventory).toHaveLength(3);
  const ready = play(start, { at: 0, command: 'resume' }, use(0, 0), { at: 99, command: 'advance' });
  expect(belt(ready)[0]?.itemId).toBe('a');
  const one = play(ready, { at: 100, command: 'advance' });
  expect(one.playerReadyAt).toBe(400);
  expect(belt(one).map(s => s?.itemId)).toEqual([null, 'b', undefined, undefined]);
  const empty = play(one, use(400, 1), { at: 800, command: 'pause' });
  const buy = (itemId: string) => manage(800, { type: 'buy_item', itemId });
  const upper = play(restore(empty), buy('greater'));
  expect(belt(upper).map(s => s?.itemId)).toEqual([null, null, 'greater', undefined]);
  const refill = play(restore(upper), buy('c'));
  expect(belt(refill).map(s => s?.itemId)).toEqual(['c', null, 'greater', undefined]);
  expect(refill).toEqual(play(empty, buy('greater'), buy('c')));
  expect(refill.game.player.inventory.map(i => i.id)).toEqual(['mana', 'greater', 'c']);
});

it('한 행동만 예약하며 취소와 빈 칸·잘못된 배정 거부는 물건을 소모하지 않는다', () => {
  const state = play(scene(), { at: 0, command: 'pause' },
    manage(0, { type: 'assign_belt', slot: 1, itemId: null }),
    manage(0, { type: 'bind_skill', slot: 0, binding: { skillId: 'iron_guard' } }));
  const queued = play(state, { ...use(0, 0), command: 'queue' });
  expect(replayClock(queued, clockTrace.parse([{ ...use(0, 0), command: 'queue' }]), pack)).toMatchObject({ ok: false, reason: 'busy' });
  const cancel = play(restore(queued), { at: 0, command: 'cancel' }, { at: 0, command: 'resume' }, { at: 500, command: 'advance' });
  expect(cancel.game.player.inventory).toEqual(state.game.player.inventory);
  expect(cancel.loadout).toEqual(state.loadout);
  expect(belt(cancel)[1]).toBeNull();
  for (const input of [manage(0, { type: 'assign_belt', slot: 1, itemId: 'missing' }),
    manage(0, { type: 'bind_skill', slot: 5, binding: { skillId: 'unknown' } }), { ...use(0, 1), command: 'queue' }]) {
    expect(replayClock(state, clockTrace.parse([input]), pack).ok).toBe(false);
  }
  expect(clockTrace.safeParse([use(0, 4)]).success).toBe(false);
  const raw = encodeAdventure(state);
  expect(decodeAdventure(raw.replace('"itemId":"a"', '"itemId":"mana"'), pack)).toBeUndefined();
});

it.each([
  ['deep_gauntlet', 'pyromancer', 'firebolt'],
  ['practice_02', 'fire_elemental', 'ember'],
] as const)('기존 %s 저장의 원래 장착을 유지하며 기본 주문과 물약을 분리하고 복원한다', (scenario, hero, spell) => {
  const game = createNewRun('court-1', pack, undefined, scenario, hero);
  const old = createExperimentalClock(game, 27);
  const withoutInputs = (state: ExperimentalClockState) =>
    JSON.stringify(JSON.parse(encodeAdventure(state)), (key, value: unknown) => key === 'loadout' ? undefined : value);
  const state = decodeAdventure(withoutInputs(old), pack)?.state;
  if (!state) throw new Error('이전 저장 로드 실패');
  expect(state.rules).toBe(27);
  expect(state.game.player.skills).toEqual(game.player.skills);
  expect(state.loadout.bindings.slice(0, 3)).toEqual(['primary', { skillId: 'flame_nova' }, { skillId: spell }]);
  expect(belt(state)[0]?.defId).toBe('healing_potion');
  const clear = play(state, manage(0, { type: 'bind_skill', slot: 0, binding: null }));
  expect(restore(clear).loadout.bindings[0]).toBeNull();
  expect(play(clear, manage(0, { type: 'reset_bindings' })).loadout).toEqual(state.loadout);
  expect(decodeAdventure(withoutInputs(createExperimentalClock(game)), pack)).toBeUndefined();
});
