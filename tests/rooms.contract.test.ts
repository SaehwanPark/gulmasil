import { expect, it } from 'vitest';
import { assemble, placeRooms, unreachable } from '../src/application/rooms.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';

const pack = getNodeContentPack();

it('두 진입 방향에서 모든 보행면과 조우·물품·퇴로를 잇고 생성 예산을 보존한다', () => {
  const variants = new Set<string>();
  for (let i = 0; i < 16; i++) {
    const seed = 'rooms-' + i;
    const hub = startAdventure(createNewRun(seed, pack, undefined, 'seven_citadels'), pack);
    const original = getCurrentFloorState(visit(hub, 'sc_bone_1').game);
    for (const pair of [['hall', 'workshop'], ['workshop', 'hall'], ['camp', 'hall']] as const) {
      const field = placeRooms(original, [...pair], seed);
      expect(unreachable(field.map)).toBeUndefined();
      const entries = [...field.portals ?? [], ...field.enemies, ...field.encounters, ...field.groundItems];
      expect(new Set(entries.map(e => e.pos.x + ',' + e.pos.y)).size).toBe(entries.length);
      expect(entries.map(e => 'item' in e ? e.item.id : e.id)).toEqual([
        ...original.portals ?? [], ...original.enemies, ...original.encounters, ...original.groundItems,
      ].map(e => 'item' in e ? e.item.id : e.id));
      expect(field).toEqual(placeRooms(original, [...pair], seed));
      if (pair[0] === 'hall') variants.add(JSON.stringify(field.map.tiles));
    }
  }
  expect(variants.size).toBeGreaterThan(1);
});

it('세 번 연속 작업장 들보가 접합부를 막는 rooms-5도 표준 방향으로 복구한다', () => {
  const map = assemble(['workshop', 'workshop'], 'rooms-5');
  expect(unreachable(map)).toBeUndefined();
  const ground = map.ground?.map((row, y) => row.map(s => y === 10 ? { ...s, ceiling: 2 } : s));
  expect(unreachable({ ...map, ground })).toBeDefined();
});
