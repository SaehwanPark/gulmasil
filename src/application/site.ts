import type { ContentPack } from '../content/schema.ts';
import { guard as createGuard } from './court.ts';
import { transformEnemy } from './encounterForms.ts';
import { computeFov } from '../engine/fov.ts';
import { getCurrentFloorState, scaleCitadelEnemy } from '../engine/step.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import { sameCoord, type Coord, type DungeonMap, type FloorState, type GameState, type Surface, type TileKind } from '../engine/types.ts';
import { generateField, LayoutError, walking } from './fieldPlan.ts';
import type { Roll } from './fieldShape.ts';
import { headroom } from './ground.ts';

/** 3D 명소는 입구·출구와 전투 지점만 고정한다. 실제 적·장비·관문은 원래 생성 예산에서 순서대로 배분한다. */
export interface Site {
  readonly map: DungeonMap;
  readonly forward: readonly Coord[];
  /** 지형 조립 후에 배치되는 입장 지점·고정 순찰대가 아이템과 겹치지 않게 비워 둔다. */
  readonly reserved?: readonly Coord[];
  /** 발견된 관문에만 표시하는 다음 지역의 전술 단서. 원본의 보상과 편도 경고는 유지한다. */
  readonly hints?: Readonly<Record<string, string>>;
  readonly back: readonly Coord[];
  readonly throne: Coord;
  /** 진입 직후 정해진 사거리를 가르치는 보스는 일반 적의 최소 이격 거리와 별도로 제자리를 확보한다. */
  readonly fixedBoss?: true;
  readonly loot: Coord;
  /** 단서를 읽고 돌아갈 수 있도록 첫 조우의 위치를 장비와 별도로 예약한다. */
  readonly encounter?: Coord;
  /** 장비가 생성되면 첫 무기나 방어구만 따로 진열한다. 종류·옵션과 나머지 아이템 순서는 유지한다. */
  readonly equipment?: Coord;
  /** 황금 성채의 선택 금고에는 원래 있던 정예 한 명과 가장 희귀한 바닥 장비만 옮긴다. */
  readonly treasury?: { readonly guard: Coord; readonly shelf: Coord };
  readonly shop?: Coord;
  readonly forge?: Coord;
  readonly posts: readonly Coord[];
  readonly watch: Coord;
  /** 원본에 적이 없는 정찰 구간에만 별도 궁수를 둔다. 경험치와 전리품을 추가하지 않는다. */
  readonly lookout?: 'goblin_archer';
  readonly traps: readonly Coord[];
  /** existing은 같은 병종이 실제 원본에 있을 때만 해당 초소로 옮긴다. */
  readonly guard?: readonly { readonly kind: string; readonly pos: Coord; readonly existing?: true; readonly flight?: 'dive' }[];
}

export type SitePlan = (roll: Roll) => Site;

/** 좌우를 바꿔도 층의 남북 방향은 유지한다. 열과 행의 양 끝을 포함하며 높이 단위는 칸이다. */
export function yard(width: number, height: number, mirror: boolean, ceiling: number | null = null) {
  const tiles: TileKind[][] = Array.from({ length: height }, () => Array<TileKind>(width).fill('wall'));
  const base = { level: 0, riseX: 0, riseY: 0, ceiling };
  const ground: Surface[][] = tiles.map(row => row.map(() => base));
  const point = (x: number, y: number) => ({ x: mirror ? width - 1 - x : x, y });

  /** 외곽 한 칸은 항상 막는다. 잘못된 명소 좌표는 시드 재시도 대상이 아니다. */
  function paint(x1: number, y1: number, x2: number, y2: number, level: number | 'wall' | 'poison_cloud' | 'fire_trap' | 'spike_trap' = 0) {
    if (x1 < 1 || x2 >= width - 1 || y1 < 1 || y2 >= height - 1 || x1 > x2 || y1 > y2) {
      throw new RangeError('명소 범위 오류 ' + [x1, y1, x2, y2].join(','));
    }
    for (let y = y1; y <= y2; y++) {
      const row = tiles[y], surfaces = ground[y];
      if (!row || !surfaces) throw new RangeError('명소 행 누락');
      for (let i = x1; i <= x2; i++) {
        const { x } = point(i, y);
        if (typeof level === 'number') {
          row[x] = 'floor';
          surfaces[x] = { ...base, level };
        } else {
          if (level !== 'wall' && row[x] !== 'floor') throw new RangeError('위험 지대는 빈 바닥에 놓는다');
          row[x] = level;
        }
      }
    }
  }

  /** 엄폐는 벽이므로 발판의 높이를 보존하고 벽면에만 형식을 부여한다. */
  function cover(kind: NonNullable<Surface['cover']>, x1: number, y1: number, x2 = x1, y2 = y1) {
    paint(x1, y1, x2, y2, 'wall');
    for (let y = y1; y <= y2; y++) {
      const row = ground[y];
      for (let i = x1; i <= x2; i++) {
        const { x } = point(i, y);
        const surface = row?.[x];
        if (row && surface) row[x] = { ...surface, cover: kind };
      }
    }
  }

  /** 높은 끝 바로 다음 줄부터 지정한 남북 방향으로 0까지 0.25칸씩 낮춘다. */
  function stairs(x1: number, x2: number, edge: number, level: number, direction: 1 | -1) {
    if (!Number.isInteger(level * 4) || level <= 0) throw new RangeError('계단 높이 오류');
    for (let i = 1; i <= level * 4; i++) {
      const y = edge + direction * i;
      paint(x1, y, x2, y, level - i / 4);
    }
  }

  /** 북쪽과 남쪽 바닥을 한 칸 길이의 연속 경사로 잇는다. 양 끝 높이는 절대 고도다. */
  function ramp(x1: number, x2: number, y: number, north: number, south: number) {
    const level = (north + south) / 2;
    paint(x1, y, x2, y, level);
    const row = ground[y];
    if (!row) throw new RangeError('경사 행 누락');
    for (let i = x1; i <= x2; i++) row[point(i, y).x] = { ...base, level, riseY: south - north };
  }

  /** 두 발판의 단차만 부유 장화로 건널 수 있게 한다. 북쪽의 가시는 일반 보행에서만 발동한다. */
  function crossing(x: number, y: number) {
    paint(x, y - 1, x, y - 1, 'spike_trap');
    for (const j of [y - 1, y]) {
      const i = point(x, j).x;
      const row = ground[j], cell = row?.[i];
      if (!row || !cell || j === y && tiles[j]?.[i] !== 'floor') throw new RangeError('부유 발판 누락');
      row[i] = { ...cell, crossing: true };
    }
  }

  const map = (x: number, y: number): DungeonMap => ({ tiles, ground, width, height, startPos: point(x, y) });
  return { paint, point, map, cover, stairs, ramp, crossing };
}

/** 실제 보행 판정으로 모든 착지점, 귀환·목표·보상이 같은 연결 성분인지 검사한다. */
export function checkSite(floor: FloorState, reserved: readonly Coord[] = []) {
  const { map } = floor;
  const route = walking(map, map.startPos);
  const safe = walking({ ...map, tiles: map.tiles.map(row => row.map(tile =>
    tile === 'spike_trap' || tile === 'fire_trap' || tile === 'poison_cloud' ? 'wall' : tile)) }, map.startPos);
  const occupied = new Set<number>();
  function reserve(p: Coord, tile: TileKind) {
    const index = p.y * map.width + p.x;
    if (map.tiles[p.y]?.[p.x] !== tile || occupied.has(index) || route.distance(p) < 0 || safe.distance(p) < 0) {
      throw new LayoutError('고립 또는 겹침 ' + [p.x, p.y].join(','));
    }
    occupied.add(index);
  }
  if (map.stairsUpPos) reserve(map.stairsUpPos, 'stairs_up');
  else if (!floor.portals?.some(p => sameCoord(p.pos, map.startPos))) reserve(map.startPos, 'floor');
  if (map.stairsDownPos) reserve(map.stairsDownPos, 'stairs_down');
  if (map.exitPos) reserve(map.exitPos, 'stairs_exit');
  for (const p of reserved) reserve(p, 'floor');
  if (floor.relicPos) reserve(floor.relicPos, 'floor');
  for (const p of floor.portals ?? []) {
    reserve(p.pos, map.tiles[p.pos.y]?.[p.pos.x] === 'stairs_up' ? 'stairs_up' : 'stairs_down');
  }
  for (const entry of [...floor.groundItems, ...floor.encounters, ...floor.enemies, floor.shop, floor.forge]) {
    if (entry) reserve(entry.pos, 'floor');
  }
  for (const [y, row] of map.tiles.entries()) {
    for (const [x, tile] of row.entries()) {
      if (tile === 'wall') continue;
      const surface = map.ground?.[y]?.[x];
      if (!surface || !headroom(surface) || route.distance({ x, y }) < 0) {
        throw new LayoutError('착지 후 복귀 불가 ' + [x, y].join(','));
      }
    }
  }
  return route;
}

/** 금고에서는 희귀도, 그 밖의 진열대에서는 생성 순서로 고른다. 일반 바닥에는 고유 장비가 나오지 않는다. */
function displayGear(floor: FloorState, site: Site) {
  if (!site.treasury) return site.equipment && floor.groundItems.find(e => e.item.kind !== 'consumable');
  const gear = floor.groundItems.filter(e => e.item.kind !== 'consumable');
  return gear.find(e => e.item.rarity === 'rare') ?? gear.find(e => e.item.rarity === 'magic') ?? gear[0];
}

/** 명소에서 가장 가까운 빈칸을 행·열 순서로 고른다. 이미 배정한 명소와 입구는 덮지 않는다. */
function populate(floor: FloorState, site: Site, roll: Roll, pack: ContentPack): FloorState {
  const { map, forward, back } = site;
  const { startPos, width, height } = map;
  const tiles = map.tiles.map(row => [...row]);
  const available = new Set<number>();
  for (const [y, row] of tiles.entries()) {
    for (const [x, tile] of row.entries()) if (tile === 'floor') available.add(y * width + x);
  }

  function place(target: Coord | undefined, tile: TileKind = 'floor', radius = 0, safe = 0) {
    if (!target) throw new LayoutError('명소 수 부족');
    let best = -1, distance = Infinity;
    for (const index of available) {
      const x = index % width, y = Math.floor(index / width);
      const d = (x - target.x) ** 2 + (y - target.y) ** 2;
      if (d > radius ** 2 || d >= distance || (x - startPos.x) ** 2 + (y - startPos.y) ** 2 < safe ** 2) continue;
      distance = d;
      best = index;
      if (!d) break;
    }
    const x = best % width, y = Math.floor(best / width);
    const row = tiles[y];
    if (!row) throw new LayoutError('빈칸 부족 ' + [target.x, target.y].join(','));
    available.delete(best);
    row[x] = tile;
    return { x, y };
  }

  const stairsUpPos = floor.map.stairsUpPos && startPos;
  let out = 0, home = 0;
  const stairsDownPos = floor.map.stairsDownPos && place(forward[out++], 'stairs_down');
  const exitPos = floor.map.exitPos && place(forward[out++], 'stairs_exit');
  const portals = floor.portals?.map(p => {
    const returning = floor.map.tiles[p.pos.y]?.[p.pos.x] === 'stairs_up';
    const pos = returning ? place(back[home++], 'stairs_up') : place(forward[out++], 'stairs_down');
    const hint = site.hints?.[p.targetNodeId];
    return hint ? { ...p, pos, themeHint: hint } : { ...p, pos };
  });
  // 양방향 관문으로 들어온 자리에서는 E 한 번으로 바로 돌아갈 수 있다.
  if (!portals?.some(p => sameCoord(p.pos, startPos))) place(startPos, stairsUpPos ? 'stairs_up' : 'floor');
  for (const p of site.reserved ?? []) place(p);
  const boss = site.fixedBoss && floor.enemies.some(e => e.isBoss) ? place(site.throne) : undefined;
  const relicPos = floor.relicPos && place(site.throne, 'floor', 3);
  const shop = floor.shop && { ...floor.shop, pos: place(site.shop ?? { x: startPos.x - 2, y: startPos.y }, 'floor', 3) };
  const forge = floor.forge && { ...floor.forge, pos: place(site.forge ?? { x: startPos.x + 2, y: startPos.y }, 'floor', 3) };
  // 첫 전투에서 익힐 병종만 고정한다. 같은 종류를 먼저 쓰고 부족한 자리만 일반 졸개로 교체한다.
  const guard = new Map<string, FloorState['enemies'][number]>();
  if (site.treasury) {
    const elite = floor.enemies.find(e => e.eliteTrait && !e.isBoss);
    if (elite) guard.set(elite.id, { ...elite, pos: place(site.treasury.guard) });
  }
  for (const { kind, pos, existing, flight } of site.guard ?? []) {
    const def = pack.enemies.get(kind);
    const slots = floor.enemies.filter(e => !guard.has(e.id) && !e.isBoss &&
      (existing || !e.eliteTrait && e.tier === 'minion'));
    const actor = slots.find(e => e.kind === kind) ?? (existing ? undefined : slots[0]);
    if (existing && !actor) continue;
    if (!def || !actor) throw new Error('지정 병종 또는 일반 적 부족 ' + kind);
    place(pos);
    // 교체한 병종은 정의의 기본 능력치로 돌아간다. 기존 병종의 보정은 중복하지 않는다.
    const assigned = actor.kind === kind ? { ...actor, pos }
      : scaleCitadelEnemy(transformEnemy(actor, def, pos), floor.citadelStage ?? 1);
    guard.set(actor.id, flight ? { ...assigned, flight, name: '급강하 ' + assigned.name } : assigned);
  }
  const lookout = site.lookout && createGuard(pack, site.lookout, place(site.watch));
  const encounter = site.encounter && floor.encounters.length ? place(site.encounter) : undefined;
  const equipment = displayGear(floor, site);
  const shelf = equipment && place(site.treasury?.shelf ?? site.equipment);
  const groundItems = floor.groundItems.map((item, i) => ({ ...item,
    pos: shelf && item === equipment ? shelf : place(i === 0 ? site.loot : site.posts[i % site.posts.length], 'floor', 4) }));
  const encounters = floor.encounters.map((e, i) => ({ ...e,
    pos: i === 0 && encounter ? encounter : place(site.loot, 'floor', 5) }));
  const watch = site.guard ? undefined : floor.enemies.find(e => e.kind === 'goblin_archer') ??
    floor.enemies.find(e => !e.isBoss && e.rangedRange);
  const offset = roll(0, site.posts.length - 1);
  const patrol = (i: number) => site.posts[(i + offset) % site.posts.length];
  const enemies = floor.enemies.map((enemy, i) => {
    if (boss && enemy.isBoss) return { ...enemy, pos: boss };
    const assigned = guard.get(enemy.id);
    if (assigned) return assigned;
    const post = enemy.isBoss ? site.throne : enemy === watch ? site.watch : patrol(i);
    if (!post) throw new LayoutError('초소 누락');
    const fixed = enemy.isBoss || enemy === watch;
    const target = fixed ? post : { x: post.x + roll(-3, 3), y: post.y + roll(-2, 2) };
    return { ...enemy, pos: place(target, 'floor', fixed ? 3 : 7, 7) };
  });
  if (lookout) enemies.push({ ...lookout, id: floor.nodeId + '-lookout' });
  let count = 0;
  for (const row of floor.map.tiles) {
    for (const tile of row) {
      if (tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap') {
        place(site.traps[count++ % site.traps.length], tile, 6, 6);
      }
    }
  }
  const explored = Array.from({ length: height }, () => Array<boolean>(width).fill(false));
  return { ...floor, map: { ...map, tiles, stairsUpPos, stairsDownPos, exitPos },
    portals, relicPos, shop, forge, groundItems, encounters, enemies, explored };
}

/** 배치 전용 난수열을 사용한다. 전투·전리품 RNG, 관문 조건, 방문 순서와 개체 ID는 유지한다. */
export function buildSite(floor: FloorState, seed: string, plan: SitePlan, pack: ContentPack) {
  const id = floor.nodeId ?? (floor.zoneId ?? floor.biome) + '/' + floor.depth;
  return generateField(seed, id, attempt => {
    let rng = createRng(JSON.stringify([seed, id, attempt]));
    const roll = (low: number, high: number) => {
      const result = nextInt(rng, low, high);
      rng = result.next;
      return result.value;
    };
    const site = plan(roll);
    const field = populate(floor, site, roll, pack);
    checkSite(field, site.reserved);
    return field;
  });
}

/** 선형 원정은 시작 시 모든 층을, 분기는 새 노드만 변환한다. 방문한 지역의 전리품·탐색 기억은 그대로 둔다. */
export function arrangeSites(game: GameState, pack: ContentPack, select: (floor: FloorState) => SitePlan | undefined): GameState {
  const current = getCurrentFloorState(game);
  let player = game.player, visible = game.visible, changed = false;
  const floors = game.floors.map(floor => {
    if (floor.map.ground || floor.nodeId && floor !== current) return floor;
    const plan = select(floor);
    if (!plan) return floor;
    changed = true;
    const { value } = buildSite(floor, game.seed, plan, pack);
    if (floor !== current) return value;
    const arrival = floor.portals?.find(p => sameCoord(p.pos, game.player.pos));
    const portal = arrival && value.portals?.find(p => p.id === arrival.id);
    player = { ...game.player, pos: portal?.pos ?? value.map.startPos };
    visible = computeFov(value.map, player.pos, player.fovRadius);
    return { ...value, explored: visible };
  });
  return changed ? { ...game, floors, player, visible } : game;
}
