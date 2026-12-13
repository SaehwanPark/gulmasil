import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { GameState, ItemInstance } from '../src/engine/types.ts';

const content = getNodeContentPack();
const base = createNewRun('travel-1', content, undefined, 'deep_gauntlet');
const pos = { x: 19, y: 7 };
const move = { command: 'submit', at: 0, intent: { kind: 'move', dir: 'nw' } };
const potion = base.player.inventory[0];
if (!potion) throw new Error('시작 물약 누락');
const inventory = Array.from({ length: 12 }, (_, i) => ({ ...potion, id: 'bag-' + i }));

function setup(game: GameState, items: ItemInstance[]) {
  const groundItems = items.map(item => ({ pos, item }));
  return { ...game, player: { ...game.player, inventory },
    floors: game.floors.map((floor, index) => index ? floor : { ...floor, groundItems }) };
}

function play(state: ReturnType<typeof createExperimentalClock>, inputs: unknown) {
  const result = replayClock(state, clockTrace.parse(inputs), content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each(['warrior', 'paladin', 'rogue', 'pyromancer', 'ranger'])('%s 주 공격력과 방어력이 오를 때만 장착한다', hero => {
  const game = createNewRun('travel-1', content, undefined, 'deep_gauntlet', hero);
  const { equippedWeapon, equippedArmor } = game.player;
  if (!equippedWeapon || !equippedArmor) throw new Error('초기 장비 누락');
  const bonus = hero === 'ranger' ? { rangedPowerBonus: 30 } : hero === 'pyromancer' ? { spellPowerBonus: 30 } : { meleePowerBonus: 30 };
  const weapon = { ...equippedWeapon, id: 'upgrade', ...bonus };
  const armor = { ...equippedArmor, id: 'defense', defenseBonus: 10 };
  const items = [weapon, { ...weapon, id: 'equal' }, armor, { ...armor, id: 'weak', defenseBonus: 1 },
    { ...weapon, id: 'wrong', weaponType: hero === 'pyromancer' ? 'bow' as const : 'staff' as const,
      spellPowerBonus: 50, rangedPowerBonus: 50, meleePowerBonus: 50 }];
  const run = setup(game, items);
  const next = play(createExperimentalClock(run), [move, { at: 100, command: 'advance' }]);
  expect(next.game.player.equippedArmor).toEqual(armor);
  expect(next.game.player.equippedWeapon).toEqual(weapon);
  expect(next.game.player.inventory).toHaveLength(17);
  expect(next.game.player.inventory).toEqual(expect.arrayContaining([equippedArmor, equippedWeapon]));
  expect(getCurrentFloorState(next.game).groundItems).toEqual([]);
  expect(next.game.turn).toBe(1);
  expect(next.playerReadyAt).toBe(300);
  expect(play(createExperimentalClock(run, 9), [move, { at: 100, command: 'advance' }]).game.player.inventory).toEqual(inventory);
});

it('자유 이동 진입 시 만석 정지와 교환·포기 순서를 저장하고 재현한다', () => {
  const items = ['first', 'second'].map(id => ({ ...potion, id }));
  const initial = createExperimentalClock(setup(base, items));
  const start = play(initial, [{ at: 0, command: 'pause' }, { at: 0, command: 'bagLimit', limited: true },
    { at: 0, command: 'resume' }, { at: 0, command: 'steer', yaw: -Math.PI / 4 }]);
  const result = advanceExperimentalClock(start, 500, content);
  if (!result.ok) throw new Error(result.reason);
  const state = result.state;
  expect(state.paused).toBe(true);
  expect(state.timeMs).toBeLessThan(500);
  const at = state.timeMs;
  expect(play(start, [{ command: 'advance', at: 100 }, { command: 'advance', at }])).toEqual(state);
  expect(observeExperimentalClock(state, content).observation.lootChoice).toEqual(items[0]);
  for (const input of [{ command: 'resume' }, { command: 'loot', dropId: 'missing' }]) {
    expect(replayClock(state, clockTrace.parse([{ at, ...input }]), content).ok).toBe(false);
  }
  const first = play(state, [{ at, command: 'loot', dropId: 'bag-1' }]);
  const saved = decodeAdventure(encodeAdventure(first, 0, 0), content);
  if (!saved) throw new Error('교환 저장 복원 실패');
  expect(observeExperimentalClock(saved.state, content).observation.lootChoice).toEqual(items[1]);
  const end = play(saved.state, [{ at, command: 'loot' }, { at, command: 'resume' }, { at: 500, command: 'advance' }]);
  const view = observeExperimentalClock(end, content).observation;
  expect(view.inventory).toHaveLength(12);
  expect(view.inventory).toContainEqual(items[0]);
  expect(view.itemsHere).toEqual([items[1], inventory[1]]);
  expect(view.lootChoice).toBeUndefined();
});
