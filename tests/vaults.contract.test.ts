import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { itemPerformanceSignature } from '../src/engine/loot.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { walking } from '../src/application/fieldPlan.ts';
import { raidInputs } from '../tools/stroll/raid.ts';
import { travel } from '../tools/stroll/travel.ts';

const pack = getNodeContentPack();
type Input = Parameters<typeof replayClock>[1][number];
function play(start: ExperimentalClockState, ...inputs: Input[]) {
  const result = replayClock(start, inputs, pack);
  if (!result.ok) throw new Error(result.reason + ' ' + result.index);
  return result.state;
}

function practice(hero: string, gear: 'weapon' | 'armor') {
  const initial = startAdventure(createNewRun('field-1', pack, undefined, 'practice_02', hero), pack);
  const field = getCurrentFloorState(initial.game);
  const prize = field.groundItems.find(e => e.item.kind === gear);
  if (!prize) throw new Error('보물 누락');
  const plan = raidInputs(0, field.map.startPos, prize.pos, 'court');
  const until = (at: number) => play(initial, ...plan.inputs.filter(i => i.at < at), { command: 'advance', at });
  return { initial, field, plan, until, prize };
}

it('첫 단을 걷거나 턱에서 손을 놓으면 지붕에 닿지 않고, 다시 뛰면 올라설 수 있다', () => {
  const { field, until, plan } = practice('orc', 'weapon');
  const loft = field.groundItems.find(i => i.item.id === 'court-loft');
  if (!loft) throw new Error('지붕 보급 누락');
  const ground = walking(field.map, field.map.startPos);
  expect(ground.distance(loft.pos)).toBe(-1);
  const normal = play(until(plan.launch), { command: 'advance', at: plan.launch + 900 });
  expect(Math.abs(normal.game.player.pos.x - field.map.startPos.x)).toBe(21);
  const at = plan.second + 250;
  const hanging = until(at);
  expect(hanging.air?.grip?.target).toEqual(loft.pos);
  const drop = play(hanging, { at, command: 'jump', down: false }, { at: at + 600, command: 'advance' });
  expect(drop.air).toBeUndefined();
  expect(drop.game.player.pos).not.toEqual(loft.pos);
  const retry = play(drop, { at: at + 600, command: 'jump', down: true }, { at: at + 1500, command: 'advance' });
  expect(retry.game.player.inventory.some(e => e.id === loft.item.id)).toBe(true);
  expect(retry.game.player.hp).toBe(hanging.game.player.hp);
});

it.each(['orc', 'goblin_archer', 'fire_elemental'])('%s는 두 보관소의 경비를 남기고 저장·복원 후에도 장비를 한 번만 얻는다', hero => {
  for (const gear of ['weapon', 'armor'] as const) {
    const { field, initial, until, plan, prize } = practice(hero, gear);
    const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;
    expect(view(initial).loot.some(i => i.rarity === 'rare')).toBe(false);
    const preview = (state: ExperimentalClockState) => view(state).equipmentPreviews.find(p => p.itemId === prize.item.id);
    expect(preview(initial)).toBeUndefined();
    const ledge = until(plan.edge);
    const known = view(ledge).loot.find(i => i.rarity === 'rare');
    expect(known?.prize).toEqual(prize.item);
    expect(preview(ledge)?.slot).toBe(gear);
    const officer = view(ledge).visibleEnemies.find(e => e.rank === 'captain');
    expect(officer?.tier).toBe(gear === 'armor' ? 'boss' : 'elite');
    expect(view(ledge).gateSealed).toBe(false);
    const got = until(plan.pickup);
    expect(view(got)[gear]?.id).toBe(prize.item.id);
    expect(view(got).combat[gear === 'weapon' ? 'power' : 'defense'])
      .toBeGreaterThan(view(initial).combat[gear === 'weapon' ? 'power' : 'defense']);
    const recovered = decodeAdventure(encodeAdventure(got), pack);
    if (!recovered) throw new Error('장비 복원 누락');
    const back = play(recovered.state, { command: 'resume', at: plan.pickup }, ...plan.inputs.filter(i => i.at >= plan.pickup));
    const departed = getCurrentFloorState(back.game);
    expect(back.game.player.pos).toEqual(field.map.startPos);
    expect(departed.enemies).toHaveLength(field.enemies.length);
    expect(departed.groundItems.some(e => e.item.id === prize.item.id)).toBe(false);
    expect(back.publicEvents.filter(e => e.type === 'item_picked_up' && e.itemId === prize.item.id)).toHaveLength(1);
    expect(view(back)[gear]?.id).toEqual(prize.item.id);
  }
});

it('중정에서 얻은 창의 좁고 빠른 공격은 감옥과 마지막 수호자까지 이어진다', () => {
  const { initial, state, summary } = travel({ classId: 'orc', route: 'armory', aim: 'body', seed: 'route-1' }, pack);
  expect(summary.stages[2]?.weapon).toBe('steel_spear');
  expect(summary.stop).toBe('victory');
  const before = observeExperimentalClock(initial, pack).observation.meleeProfiles?.current;
  const after = observeExperimentalClock(state, pack).observation.meleeProfiles?.current;
  if (!before || !after) throw new Error('근접 공격 정보 누락');
  expect(after.halfAngle).toBeLessThan(before.halfAngle);
  expect(after.cycleMs).toBeLessThan(before.cycleMs);
});

it.each(['orc', 'goblin_archer', 'fire_elemental'])('%s의 연속 전장에서 같은 장비를 반복하지 않고 과거 저장은 원래 조합을 쓴다', hero => {
  const game = createNewRun('field-1', pack, undefined, 'hell_stroll', hero);
  const rewards = (state: ExperimentalClockState) => state.game.floors.map(floor =>
    (['weapon', 'armor'] as const).map(kind => {
      const prize = floor.groundItems.find(g => g.item.kind === kind && g.item.rarity === 'rare');
      if (!prize) throw new Error('외곽 장비 누락');
      return itemPerformanceSignature(prize.item);
    }));
  const current = startAdventure(game, pack);
  const sets = rewards(current);
  expect(new Set(sets.map(pair => JSON.stringify(pair))).size).toBe(10);
  for (const [i, pair] of sets.entries()) {
    if (i > 0) pair.forEach((item, slot) => expect(item).not.toBe(sets[i - 1]?.[slot]));
  }
  const prior = decodeAdventure(encodeAdventure(startAdventure(game, pack, 35)), pack);
  if (!prior) throw new Error('규칙 35 복원 실패');
  expect(rewards(prior.state)).toEqual(sets.map(() => sets[1]));
});

it('장비를 남기고 돌아오면 지도 기억에 바닥만 남고 교체 후보도 사라진다', () => {
  const { plan, until, prize } = practice('orc', 'weapon');
  const at = plan.edge;
  const retreat = play(until(at),
    { command: 'look', at, yaw: Math.PI, pitch: 0 }, { command: 'steer', at, yaw: Math.PI },
    { command: 'look', at: at + 300, yaw: Math.PI / 2, pitch: 0 },
    { command: 'steer', at: at + 300, yaw: Math.PI / 2 }, { command: 'advance', at: at + 3900 });
  const view = observeExperimentalClock(retreat, pack).observation;
  expect(getCurrentFloorState(retreat.game).groundItems).toContainEqual(prize);
  expect(view.tiles[prize.pos.y]?.[prize.pos.x]).toBe('floor');
  expect(view.loot.some(i => i.prize?.id === prize.item.id)).toBe(false);
  expect(view.equipmentPreviews.some(p => p.itemId === prize.item.id)).toBe(false);
  expect(view.meleeProfiles?.candidates.some(p => p.itemId === prize.item.id)).toBe(false);
});
