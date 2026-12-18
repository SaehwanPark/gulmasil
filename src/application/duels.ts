import type { masters } from '../content/masters.ts';
import type { ContentPack } from '../content/schema.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import type { Coord, FloorState } from '../engine/types.ts';
import { guard } from './court.ts';
import type { Pave } from './fieldShape.ts';

type Master = typeof masters[number];

/** 입구를 기준으로 남쪽 회랑을 넓힌다. 기존 외곽 통로와 북쪽 빗장의 배치는 유지한다. */
export function openDuel(start: Coord, pave: Pave) {
  const at = (east: number, south: number) => ({ x: start.x + east, y: start.y + south });
  for (let east = -5; east <= 6; east++) {
    for (let south = 3; south <= 12; south++) pave(start.x + east, start.y + south);
  }
  for (const east of [2, 3, 4]) pave(start.x + east, start.y + 2);
  return { post: at(3, 10), supplies: at(3, 12) };
}

/** 선택 전투는 관문·보스 보상과 독립이다. 승리하거나 지나치면 뒤쪽 보급을 주울 수 있다. */
export function postMaster(field: FloorState, pack: ContentPack, master: Master, site: ReturnType<typeof openDuel>): FloorState {
  const { kind, form } = master;
  const def = pack.enemies.get(kind);
  const potion = pack.items.get('greater_healing_potion');
  if (!potion || !def) throw new Error('결투 보급 또는 적 정의 누락 ' + kind);
  const actor = { ...guard(pack, kind, site.post), id: kind, tier: 'elite' as const, form, xpValue: def.xpValue };
  const item = createBaseItemInstance(potion, kind + '-supply');
  return { ...field, enemies: [...field.enemies, actor], groundItems: [...field.groundItems, { pos: site.supplies, item }] };
}
