import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { cemetery, ossuary } from '../src/application/burialSites.ts';
import { createExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { LayoutError } from '../src/application/fieldPlan.ts';
import { arrangeSites, checkSite } from '../src/application/site.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it('선형 층에서 지상만으로 제단·보상·계단에 닿고 같은 시드의 적과 재고, 다음 층의 RNG를 보존한다', () => {
  const base = createNewRun('sites-11', pack, undefined, 'deep_campaign');
  const game = arrangeSites(base, () => ossuary);
  expect(game.rng).toEqual(base.rng);
  expect(arrangeSites(base, () => ossuary).floors).toEqual(game.floors);
  for (const [i, floor] of game.floors.entries()) {
    const original = base.floors[i];
    if (!original) throw new Error('층 누락');
    expect(floor.enemies.map(e => e.id)).toEqual(original.enemies.map(e => e.id));
    expect(floor.groundItems.map(e => e.item)).toEqual(original.groundItems.map(e => e.item));
    expect(floor.shop?.stock).toEqual(original.shop?.stock);
    expect(floor.gateBossId).toBe(original.gateBossId);
    const goal = floor.map.stairsDownPos ?? floor.map.exitPos;
    if (!goal) throw new Error('계단 누락');
    expect(checkSite(floor).distance(goal)).toBeGreaterThan(0);
  }
  expect(decodeAdventure(encodeAdventure(createExperimentalClock(game)), pack)?.state.game.floors).toEqual(game.floors);
});

it('첫 출정과 거점 귀환 뒤에 같은 관문으로 재진입하면 첫 묘지의 적과 물품이 그대로 남는다', () => {
  const original = startAdventure(createNewRun('sites-40', pack, undefined, 'seven_citadels'), pack, 58);
  const arrival = visit(original, 'sc_bone_1');
  const game = arrangeSites(arrival.game, () => cemetery);
  const field = getCurrentFloorState(game);
  const back = visit({ ...arrival, game }, 'sc_hub');
  const returned = visit(back, 'sc_bone_1');
  const again = getCurrentFloorState(arrangeSites(returned.game, () => ossuary));
  expect(again.map).toEqual(field.map);
  expect(again.enemies).toEqual(field.enemies);
  expect(again.groundItems).toEqual(field.groundItems);
  expect(returned.game.player.pos).toEqual(field.portals?.find(p => p.targetNodeId === 'sc_hub')?.pos);
});

it('적과 보상이 겹치거나 벽·높이로 착지점이 고립되면 배치를 거부한다', () => {
  const base = createNewRun('sites-64', pack, undefined, 'deep_campaign');
  const field = getCurrentFloorState(arrangeSites(base, f => f.depth === 1 ? ossuary : undefined));
  const item = field.groundItems[0];
  if (!item) throw new Error('보상 누락');
  expect(() => checkSite({ ...field, relicPos: item.pos })).toThrow(LayoutError);
  const { map } = field;
  const ground = map.ground?.map((row, y) => row.map((s, x) =>
    x === item.pos.x && y === item.pos.y ? { ...s, level: s.level + 2 } : s));
  expect(() => checkSite({ ...field, map: { ...map, ground } })).toThrow(LayoutError);
  const tiles = map.tiles.map((row, y) => row.map((t, x) => x === 1 && y === 1 ? 'floor' as const : t));
  expect(() => checkSite({ ...field, map: { ...map, tiles } })).toThrow(LayoutError);
});
