import type { masters } from '../content/masters.ts';
import type { ContentPack } from '../content/schema.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import type { Coord, FloorState } from '../engine/types.ts';
import { guard } from './court.ts';
import type { Pave } from './fieldShape.ts';

type Master = typeof masters[number];

/** 입구를 기준으로 남쪽 회랑을 넓힌다. 기존 외곽 통로와 북쪽 빗장의 배치는 유지한다. */
export function openDuel(start: Coord, pave: Pave, master: Master) {
  const at = (east: number, south: number) => ({ x: start.x + east, y: start.y + south });
  if (master.form === 'longbow') {
    // 가운데 두 기둥은 엇갈리고, 양옆의 가림벽 너머로는 사격대까지 이어지는 계단이 있다.
    for (let south = 3; south <= 14; south++) {
      const level = Math.max(0, Math.min(3, south - 10)) / 4;
      for (let east = -5; east <= 5; east++) {
        const wall = Math.abs(east) === 3 && south >= 5 && south <= 12 ||
          east === 1 && south === 6 || east === -1 && south === 10;
        pave(start.x + east, start.y + south, wall ? 'wall' : 'floor', { level, riseX: 0, riseY: 0, ceiling: null });
      }
    }
    for (const east of [-1, 0, 1]) pave(start.x + east, start.y + 2);
    return { post: at(0, 14), supplies: at(0, 8) };
  }
  if (master.form === 'mage') {
    // 첫 발을 중앙에 유도하거나 입구 양쪽 기둥에 숨는다. 옆 회랑은 막지 않는다.
    for (let east = -6; east <= 6; east++) {
      for (let south = 3; south <= 13; south++) {
        pave(start.x + east, start.y + south, Math.abs(east) === 2 && south === 6 ? 'wall' : 'floor');
      }
    }
    for (const east of [-1, 0, 1]) pave(start.x + east, start.y + 2);
    return { post: at(0, 11), supplies: at(0, 13) };
  }
  for (let east = -5; east <= 6; east++) {
    for (let south = 3; south <= 12; south++) pave(start.x + east, start.y + south);
  }
  for (const east of [2, 3, 4]) pave(start.x + east, start.y + 2);
  return { post: at(3, 10), supplies: at(3, 12) };
}

/** 선택 전투는 관문·보스 보상과 독립이다. 승리하거나 지나치면 뒤쪽 보급을 주울 수 있다. */
export function postMaster(field: FloorState, pack: ContentPack, master: Master, site: ReturnType<typeof openDuel>): FloorState {
  const { kind, form } = master;
  const potion = pack.items.get('greater_healing_potion');
  if (!potion) throw new Error('결투 보급 누락 ' + kind);
  const actor = { ...guard(pack, kind, site.post), id: kind, tier: 'elite' as const, form };
  const item = createBaseItemInstance(potion, kind + '-supply');
  return { ...field, enemies: [...field.enemies, actor], groundItems: [...field.groundItems, { pos: site.supplies, item }] };
}
