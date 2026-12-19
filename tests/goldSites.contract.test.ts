import { expect, it } from 'vitest';
import { walking } from '../src/application/fieldPlan.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';

const pack = getNodeContentPack();
const base = createNewRun('audit-0', pack, undefined, 'golden_abyss', 'warrior');
const view = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation;

function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const next = replayClock(state, inputs, pack);
  if (!next.ok) throw new Error(next.reason + ' ' + next.index);
  return next.state;
}

it('광맥에 보이는 장비는 후보와 옵션을 누설하지 않고 원래 물품·상점·재련 예산을 유지한다', () => {
  const start = startAdventure(base, pack);
  const loot = view(start).loot.find(item => item.kind === 'weapon');
  expect(loot).toMatchObject({ pos: { x: 12, y: 35 } });
  expect(loot).not.toHaveProperty('prize');
  expect(loot).not.toHaveProperty('rarity');
  expect(view(start).forgeHere).toBeNull();
  for (const [i, floor] of start.game.floors.entries()) {
    const source = base.floors[i];
    expect(floor.groundItems.map(e => e.item)).toEqual(source?.groundItems.map(e => e.item));
    expect(floor.shop?.stock).toEqual(source?.shop?.stock);
    expect(floor.forge?.offers).toEqual(source?.forge?.offers);
    expect(floor.gateBossId).toBe(source?.gateBossId);
  }
});

it('독침벌을 지나 대장간에 서도 제작이 거부되고 처치한 뒤에만 같은 후보를 한 번 제작한다', () => {
  const { inputs } = simulateAdventure({ scenario: 'golden_abyss', hero: 'warrior', seed: 'audit-0',
    rules: 64, policy: 'defensive', delay: 0 }, pack, 100);
  // 제작 비용만 마련한 진단이다. 실제 계단·접근·전투 입력과 반대편 상점의 재고를 바꾸지 않는다.
  const start = startAdventure({ ...base, reforgeShards: 5 }, pack, 64);
  const advance = (at: number) => ({ at, command: 'advance' } as const);
  const steer = (at: number, yaw: number | null) => ({ at, command: 'steer', yaw } as const);
  const arrive = (at: number) => play(start, ...inputs.filter(i => i.at < at), advance(at));
  const rush = play(arrive(28_600), steer(28_950, Math.PI / 2), steer(30_750, null), { command: 'pause', at: 30_850 });
  const safe = play(arrive(31_720), steer(31_720, Math.PI), steer(32_320, Math.PI / 2), steer(34_120, null),
    { command: 'pause', at: 34_120 });
  const forge = view(rush).forgeHere;
  const item = forge?.offers.find(o => o.tier === 'magic')?.choices[0];
  if (!forge || !item) throw new Error('작업대 도달 실패');
  expect(view(safe).forgeHere).toEqual(forge);
  const action = { type: 'craft_forge_item', tier: 'magic', forgeId: forge.id, itemId: item.id } as const;
  const craft = (at: number) => ({ command: 'manage', at, action } as const);
  expect(replayClock(rush, [craft(rush.timeMs)], pack)).toMatchObject({ ok: false, reason: 'cannot_rest_in_danger' });
  const crafted = play(safe, craft(safe.timeMs));
  const loaded = decodeAdventure(encodeAdventure(crafted), pack);
  if (!loaded) throw new Error('제작 후 복원 실패');
  expect(loaded.state.timeMs).toBe(safe.timeMs);
  expect(loaded.state.game.reforgeShards).toBe(0);
  expect(loaded.state.game.player.inventory).toContainEqual(item);
  expect(view(loaded.state).forgeHere).toEqual({ ...forge, remainingUses: 0 });
  expect(replayClock(loaded.state, [craft(safe.timeMs)], pack).ok).toBe(false);
});

it('감시대 아래서 본 파수병과 금고 진열대 너머 출구까지 긴 우회 없이 걸을 수 있다', () => {
  const maze = startAdventure(createNewRun('audit-22', pack, undefined, 'golden_abyss', 'paladin'), pack, 65).game.floors[9];
  const vault = startAdventure(base, pack, 65).game.floors[12];
  if (!maze || !vault?.map.stairsDownPos) throw new Error('미궁·금고 누락');
  // 두 높이에서 번갈아 적을 보며 남쪽 계단을 왕복하던 지점이다. 중앙 횡단로에서 높이를 바꾼다.
  const steps = walking(maze.map, { x: 31, y: 17 }).distance({ x: 32, y: 10 });
  expect(steps).toBeGreaterThan(0);
  expect(steps).toBeLessThanOrEqual(16);
  const gear = vault.groundItems.find(e => e.item.kind !== 'consumable');
  if (!gear) throw new Error('왕실 진열대 누락');
  const path = walking(vault.map, gear.pos);
  const exit = path.distance(vault.map.stairsDownPos);
  expect(exit).toBeGreaterThan(0);
  expect(exit).toBeLessThan(path.distance(vault.map.startPos));
});
