import type { ContentPack } from '../content/schema.ts';
import type { full } from '../content/stroll.ts';
import type { Company } from '../engine/company.ts';
import type { Coord, FloorState } from '../engine/types.ts';
import { sentry } from './court.ts';

type Course = typeof full[number]['course'];
type Post = readonly [rank: Company['rank'], x: number, y: number];
type Patrol = readonly [band: string, sight: number, ...posts: Post[]];

/** 한 부대가 동시에 준비할 수 있는 공격은 둘이다. 구역마다 시야를 제한해 이웃 전투를 분리한다. */
const patrols: Partial<Record<Course, readonly Patrol[]>> = {
  bridge: [
    ['approach', 6, ['scout', 9, 14], ['scout', 9, 13], ['scout', 9, 12], ['soldier', 10, 12]],
    ['bastion', 4, ['scout', 15, 16], ['shield', 16, 14], ['bow', 15, 11], ['scout', 16, 12]],
    ['bend', 3, ['scout', 2, 9]],
  ],
  market: [
    ['roof', 6, ['bow', 8, 13], ['hex', 9, 15], ['scout', 8, 16], ['scout', 10, 16]],
    ['stalls', 5, ['scout', 14, 17], ['scout', 14, 16], ['soldier', 15, 15], ['scout', 16, 14]],
    ['caravan', 5, ['captain', 16, 10], ['shield', 16, 11], ['bow', 16, 7], ['scout', 15, 6]],
    ['arcade', 4, ['bow', 1, 11], ['hex', 1, 7], ['bow', 1, 16]],
  ],
};

/** 시드별 기존 경비 위치를 보존하고, 목표·보급·출구를 점유한 배치나 중복 ID를 거부한다. */
export function garrison(floor: FloorState, course: Course, pack: ContentPack): FloorState {
  const bands = patrols[course];
  if (!bands) return floor;
  const { map } = floor;
  const enemies = floor.enemies.map(e => {
    if (e.stature) return e;
    const archer = e.kind === 'goblin_archer';
    const band = course === 'market' ? archer ? 'roof' : 'caravan' : 'approach';
    return { ...sentry(pack, archer ? 'bow' : 'soldier', e.pos, e.id, band), fovRadius: 5 };
  });
  for (const [band, sight, ...posts] of bands) {
    for (const [rank, x, y] of posts) {
      const id = [course, band, x, y].join('-');
      enemies.push({ ...sentry(pack, rank, { x, y }, id, band), fovRadius: sight });
    }
  }
  const used = new Set<number>();
  const reserve = (pos: Coord) => used.add(pos.y * map.width + pos.x);
  reserve(map.startPos);
  if (map.exitPos) reserve(map.exitPos);
  if (floor.relicPos) reserve(floor.relicPos);
  for (const entry of [...floor.encounters, ...floor.groundItems]) reserve(entry.pos);
  const ids = new Set<string>();
  for (const { pos, id } of enemies) {
    if (ids.has(id) || map.tiles[pos.y]?.[pos.x] !== 'floor' || used.has(pos.y * map.width + pos.x)) {
      throw new Error(`지옥 마실 ${course} 배치 충돌 ${id} (${pos.x},${pos.y})`);
    }
    reserve(pos);
    ids.add(id);
  }
  return { ...floor, enemies };
}
