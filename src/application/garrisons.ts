import type { ClockRules } from './clockRules.ts';
import type { ContentPack } from '../content/schema.ts';
import type { full } from '../content/stroll.ts';
import type { Company } from '../engine/company.ts';
import type { Coord, FloorState } from '../engine/types.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { primaryAttack } from './clockLoot.ts';
import { sentry } from './court.ts';

type Course = typeof full[number]['course'];
type Post = readonly [rank: Company['rank'], x: number, y: number];
type Patrol = readonly [band: string, sight: number, ...posts: Post[]];

/**
 * 첫 부대에 기존 경비가 합류한다. 시장 동쪽 보병만 상단에 배속한다.
 * 구역별 시야를 제한해 이웃 전투를 분리하고, 부대마다 공격은 둘까지만 준비한다.
 */
const posts = (watches: boolean): Partial<Record<Course, readonly Patrol[]>> => ({
  bridge: [
    ['approach', 6, ['scout', 9, 14], ['scout', 9, 13], ['scout', 9, 12], ['soldier', 10, 12]],
    ['bastion', 4, ['scout', 15, 16], ['shield', 16, 14], ['bow', 15, 11], ['scout', 16, 12]],
    ['bend', 3, ['scout', 2, 9]],
  ],
  prison: [
    ['grate', 4, ['soldier', 13, 6], ['bow', 15, 7]],
    ['lock', 4, ['scout', 8, 10], ['soldier', 10, 10], ['bow', 10, 7]],
    ['cells', 4, ['bow', 2, 10], ['scout', 1, 12], ['scout', 2, 14], ['hex', 2, 7]],
    ['ward', 5, ['captain', 16, 13], ['shield', 15, 14], ['scout', 13, 13], ['scout', 15, 10], ['bow', 16, 11]],
  ],
  market: [
    ['roof', 6, ['bow', 8, 13], ['hex', 9, 15], ['scout', 8, 16], ['scout', 10, 16]],
    ['stalls', 5, ['scout', 14, 17], ['scout', 14, 16], ['soldier', 15, 15], ['scout', 16, 14]],
    ['caravan', 5, ['captain', 16, 10], ['shield', 16, 11], ['bow', 16, 7], ['scout', 15, 6]],
    ['arcade', 4, ['bow', 1, 11], ['hex', 1, 7], ['bow', 1, 16]],
  ],
  mine: [
    // 방패병이 서쪽으로 돌아오는 지름길 대신 동쪽 결정을 지킨다.
    ['shaft', 4, ['hex', 8, 8], ['scout', 10, 8], ['scout', 11, 9], ['shield', watches ? 10 : 8, 7]],
    ['winch', 4, ['scout', 3, 8], ['scout', 4, 8], ['soldier', 4, 7], ['bow', 2, 6]],
    ['crystal', 4, ['bow', 12, 10], ['scout', 12, 9]],
    ['pit', 5, ['captain', 16, 12], ['bow', 16, 10], ['scout', 14, 12], ['shield', 15, 13]],
  ],
  doors: [
    ['east', 4, ['captain', 16, 12], ['scout', 14, 11], ['shield', 13, 10]],
    ['store', 4, ['scout', 3, 15], ['shield', 2, 16], ['bow', 2, 14]],
    ['west', 5, ['scout', 4, 11], ['soldier', 3, 12], ['hex', 2, 11]],
    ['rooms', 4, ['scout', 14, 15], ['bow', 16, 16], ['soldier', 15, 14]],
    ['seal', 5, ['bow', 3, 7], ['hex', 15, 7], ['scout', 14, 6]],
  ],
  shrine: [
    ['choir', 4, ['captain', 3, 13], ['scout', 3, 11], ['scout', 4, 12], ['bow', 2, 10], ['shield', 3, 14], ['hex', 2, 12]],
    ['steps', 4, ['captain', 16, 11], ['bow', 16, 13], ['scout', 15, 14], ['scout', 15, 12], ['soldier', 14, 13], ['bow', 14, 10]],
    ['vault', 3, ['scout', 4, 3], ['scout', 3, 3], ['soldier', 4, 4], ['bow', 2, 2]],
    ['altar', 3, ['scout', 14, 4], ['bow', 16, 2], ['hex', 15, 3]],
  ],
  gallery: [
    ['arches', 4, ['captain', 3, 10], ['scout', 4, 11], ['scout', 3, 13], ['scout', 2, 12], ['shield', 3, 12], ['bow', 2, 8]],
    ['pillars', 4, ['captain', 16, 14], ['scout', 15, 14], ['scout', 15, 13], ['soldier', 16, 12], ['bow', 15, 10], ['hex', 14, 9]],
    ['cistern', 3, ['scout', 4, 3], ['bow', 2, 4], ['hex', 3, 2]],
    ['armory', 3, ['scout', 15, 4], ['scout', 14, 3], ['shield', 15, 3], ['bow', 16, 2]],
  ],
  fort: [
    ['north', 5, ['captain', 10, 4], ['bow', 13, 3], ['shield', 11, 5], ['scout', 8, 4], ['scout', 7, 3]],
    // 열린 회랑을 끝까지 따라오는 척후를 남서쪽으로 물려 두 장치 사이에 퇴로를 둔다.
    ['west', 4, ['scout', watches ? 1 : 2, watches ? 16 : 14], ['scout', watches ? 1 : 2, watches ? 15 : 13], ['shield', 1, 12], ['bow', 2, 8], ['hex', 1, 10]],
    ['east', 4, ['captain', 17, 9], ['scout', 16, 10], ['shield', 16, 12], ['bow', 17, 11], ['scout', 15, 9]],
    ['roof', 5, ['bow', 7, 7], ['hex', 11, 7], ['scout', 10, 7], ['scout', 8, 7]],
  ],
});

const patrols = posts(false);
const guarded = posts(true);

/** 7·8층 수호자 뒤쪽 서고와 무기고. 중앙 출구에서는 보급도 장비 교체도 강제하지 않는다. */
function supplies(floor: FloorState, course: Course, pack: ContentPack, hero: string) {
  if (course !== 'shrine' && course !== 'gallery') return floor.groundItems;
  const kind = primaryAttack(hero).kind;
  const weapon = { melee: 'battle_axe', ranged: 'composite_bow', spell: 'crimson_staff' };
  const armor = { melee: 'plate_armor', ranged: 'ranger_cloak', spell: 'scholar_robe' };
  const caches = course === 'shrine'
    ? [hero === 'rogue' ? 'ga_midas_dagger' : weapon[kind], 'greater_healing_potion']
    : ['greater_healing_potion', hero === 'rogue' ? 'ranger_cloak' : armor[kind]];
  return [...floor.groundItems, ...caches.map(
    /** 보급 개체의 위치와 ID를 순서로 결정하고 정의 누락 시 생성을 중단한다. */
    (id, i) => {
      const def = pack.items.get(id);
      if (!def) throw new Error(course + ' 보급 누락 ' + id);
      return { pos: { x: i ? 13 : 5, y: 2 }, item: createBaseItemInstance(def, course + '-cache-' + i) };
    })];
}

/** 시드별 경비의 가로 위치를 보존하고, 목표·보급·출구를 점유한 배치나 중복 ID를 거부한다. */
export function garrison(floor: FloorState, course: Course, pack: ContentPack, hero: string, rules: ClockRules): FloorState {
  const bands = rules >= 37 ? guarded[course] : patrols[course];
  const home = bands?.[0];
  if (!home) return floor;
  const { map } = floor;
  const groundItems = supplies(floor, course, pack, hero);
  const enemies = floor.enemies.map(/** 특수 체형을 보존하고 기존 일반 적에 전장과 규칙에 맞는 병종·부대를 적용한다. */ e => {
    if (e.stature) return e;
    const archer = e.kind === 'goblin_archer';
    const band = course === 'market' && !archer ? 'caravan' : home[0];
    const pos = rules >= 27 && course === 'bridge' && archer ? { ...e.pos, y: 11 } : e.pos;
    return { ...sentry(pack, archer ? 'bow' : 'soldier', pos, e.id, band), fovRadius: 5 };
  });
  for (const [band, sight, ...posts] of bands) {
    for (const [rank, x, y] of posts) {
      const id = [course, band, x, y].join('-');
      enemies.push({ ...sentry(pack, rank, { x, y }, id, band), fovRadius: sight });
    }
  }
  const used = new Set<number>();
  /** 후속 주둔 배치와 충돌하지 않게 이미 쓰인 칸을 표시한다. */
  const reserve = (pos: Coord) => used.add(pos.y * map.width + pos.x);
  reserve(map.startPos);
  if (map.exitPos) reserve(map.exitPos);
  if (floor.relicPos) reserve(floor.relicPos);
  for (const entry of [...floor.encounters, ...groundItems]) reserve(entry.pos);
  const ids = new Set<string>();
  for (const { pos, id } of enemies) {
    if (ids.has(id) || map.tiles[pos.y]?.[pos.x] !== 'floor' || used.has(pos.y * map.width + pos.x)) {
      throw new Error(`지옥 마실 ${course} 배치 충돌 ${id} (${pos.x},${pos.y})`);
    }
    reserve(pos);
    ids.add(id);
  }
  return { ...floor, enemies, groundItems };
}
