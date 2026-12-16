import { carveVault, stockVaults, type Vault } from './vaults.ts';
import type { ContentPack } from '../content/schema.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import type { Coord, FloorState, Surface, TileKind } from '../engine/types.ts';
import { ringBell, sentry } from './court.ts';
import { generateField, validateField } from './fieldPlan.ts';

type Roll = (low: number, high: number) => number;
type Station = (column: number, row: number) => Coord;

/** 안쪽 회랑과 바깥 성벽. 사방에 하나씩은 연결하고 나머지 다리와 끊어진 구간을 시드로 정한다. */
function districts(station: Station, roll: Roll, pave: (x: number, y: number) => void) {
  function road(a: Coord, b: Coord) {
    const width = roll(1, 2);
    for (let x = Math.min(a.x, b.x) - width; x <= Math.max(a.x, b.x) + width; x++) {
      for (let y = Math.min(a.y, b.y) - width; y <= Math.max(a.y, b.y) + width; y++) pave(x, y);
    }
  }
  for (const side of [-1, 1]) {
    for (const vertical of [false, true]) {
      const point = (i: number, r: number) => vertical ? station(side * r, i) : station(i, side * r);
      const gap = vertical ? roll(-1, 0) : roll(-2, 1);
      for (let i = -2; i < 2; i++) {
        if (i !== gap) road(point(i, 2), point(i + 1, 2));
        if (i >= -1 && i < 1) road(point(i, 1), point(i + 1, 1));
      }
      // 빠진 길 양끝에서 안쪽 회랑으로 돌아설 수 있게 한다.
      for (let i = -1; i <= 1; i++) {
        if (i === Math.max(-1, gap) || i === Math.min(1, gap + 1) || roll(0, 1)) road(point(i, 1), point(i, 2));
      }
    }
  }
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      if (!i && !j) continue;
      const p = station(i, j);
      const w = roll(4, 6), h = roll(4, 6);
      const shape = roll(0, 3);
      for (let x = -w; x <= w; x++) {
        for (let y = -h; y <= h; y++) {
          const dx = Math.abs(x), dy = Math.abs(y);
          if (shape === 0 && dx + dy > w + h - 3 || shape === 1 && dx === 3 && dy === 3 ||
            shape === 2 && dx === 3 && dy > 1 && dy < h) continue;
          pave(p.x + x, p.y + y);
        }
      }
    }
  }
}

/** 입구와 명소를 한 조각으로 옮긴다. 이동 중인 부대와 소진된 물건에는 다시 적용하지 않는다. */
function moveField(base: FloorState, origin: Coord, tiles: TileKind[][], ground: Surface[][]): FloorState {
  const place = (p: Coord) => ({ x: p.x + origin.x, y: p.y + origin.y });
  const { startPos, exitPos } = base.map;
  return {
    ...base, map: { width: tiles[0]?.length ?? 0, height: tiles.length, tiles, ground,
      startPos: place(startPos), ...(exitPos && { exitPos: place(exitPos) }) },
    explored: tiles.map(row => row.map(() => false)),
    relicPos: base.relicPos && place(base.relicPos),
    enemies: base.enemies.map(e => ({ ...e, pos: place(e.pos),
      ...(e.company && { company: { ...e.company, home: place(e.company.home) } }) })),
    encounters: base.encounters.map(e => ({ ...e, pos: place(e.pos) })),
    groundItems: base.groundItems.map(e => ({ ...e, pos: place(e.pos) })),
  };
}

const posts = [[0, 2], [2, 1], [-2, 0], [2, -1], [-1, -2], [1, -2]] as const;

/** 외곽 경계는 각 초소에서 독립적이다. 다음 교전까지 열린 회랑이나 빈 마당을 하나 이상 둔다. */
function watch(field: FloorState, pack: ContentPack, station: Station, roll: Roll, course: string, countPosts: number) {
  const enemies = [...field.enemies], groundItems = [...field.groundItems];
  const potion = pack.items.get('healing_potion');
  if (!potion) throw new Error('외곽 회복약 누락');
  for (const [i, [x, y]] of posts.slice(0, countPosts).entries()) {
    const center = station(x, y);
    const band = 'watch-' + i;
    const lineup = ['soldier', 'scout', 'bow', 'shield', 'scout', 'hex'] as const;
    const count = roll(5, 6);
    for (const [index, rank] of lineup.slice(0, count).entries()) {
      const pos = { x: center.x + (index % 3 - 1) * 2, y: center.y + (index < 3 ? 1 : -1) };
      enemies.push({ ...sentry(pack, rank, pos, band + '-' + index, band), fovRadius: 5 });
    }
    groundItems.push({ pos: center, item: createBaseItemInstance(potion, course + '-' + band) });
  }
  return { ...field, enemies, groundItems };
}

/** 생성 난수는 전투와 분리한다. 전편의 층 번호 대신 연습과 공통인 전장 이름을 쓴다. */
export function expandCourt(base: FloorState, pack: ContentPack, seed: string, hero?: string) {
  return generateField(seed, 'court', attempt => {
    let rng = createRng('court:district:' + attempt + ':' + seed);
    const roll: Roll = (low, high) => {
      const draw = nextInt(rng, low, high);
      rng = draw.next;
      return draw.value;
    };
    const width = 96, height = 100;
    const cx = roll(47, 48), cy = roll(48, 51);
    const origin = { x: cx - 12, y: cy - 13 };
    const station: Station = (x, y) => ({ x: cx + 20 * x, y: cy + 20 * y });
    const tiles = Array.from({ length: height }, () => Array<TileKind>(width).fill('wall'));
    // 북쪽 성벽에서 광장으로 내려와 남쪽 배수로를 건넌다. 모든 단차는 0.25 이하다.
    const level = (y: number) => Math.max(0, Math.min(3.5, (19 - y) / 4)) -
      Math.max(0, Math.min(1.5, (y - 22) / 4, (40 - y) / 4));
    const ground = tiles.map((row, y) => row.map((): Surface => ({
      level: level(y - origin.y), ceiling: null, riseX: 0, riseY: 0,
    })));
    function pave(x: number, y: number, tile: TileKind = 'floor', surface?: Surface) {
      const row = tiles[y], levels = ground[y];
      if (!row || !levels || x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) throw new Error('외곽 범위 초과');
      row[x] = tile;
      if (surface) levels[x] = surface;
    }
    districts(station, roll, pave);
    base.map.tiles.forEach((row, y) => row.forEach((tile, x) =>
      pave(origin.x + x, origin.y + y, tile, base.map.ground?.[y]?.[x])));
    const vaults: Vault[] = [];
    for (const side of [-1, 1]) {
      const high = roll(3, 6), low = roll(19, 21);
      if (hero) vaults.push({ gear: side < 0 ? 'weapon' : 'armor',
        at: (out, north) => ({ x: cx + side * (20 + out), y: origin.y + low - north }) });
      for (const entry of [high, low]) {
        for (let d = 12; d <= 20; d++) {
          for (let dy = 0; dy <= 1; dy++) pave(cx + side * d, origin.y + entry + dy);
        }
      }
    }
    const roofs = vaults.flatMap(vault => carveVault(vault, tiles, ground));
    const defended = watch(moveField(base, origin, tiles, ground), pack, station, roll, 'court', hero ? 5 : 6);
    const field = hero ? stockVaults(defended, pack, hero, 'court', vaults) : defended;
    const opened = ringBell(field, pack, true);
    if (!field.relicPos || !opened.map.exitPos) throw new Error('종탑 목표 누락');
    validateField(field, opened, [field.relicPos], opened.map.exitPos, roofs);
    return field;
  });
}
