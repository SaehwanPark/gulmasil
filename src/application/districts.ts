import { masterAt } from '../content/masters.ts';
import { openDuel, postMaster } from './duels.ts';
import { currentClockRules } from './clockRules.ts';
import { raiseFort, unsealSanctum } from './heart.ts';
import { openHall } from './depths.ts';
import { carveVault, stockVaults } from './vaults.ts';
import type { ContentPack } from '../content/schema.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import type { Coord, FloorState, Surface, TileKind } from '../engine/types.ts';
import { ringBell, sentry } from './court.ts';
import { generateField, validateField } from './fieldPlan.ts';
import { outskirts, passages, profiles, type District, type Pave, type Roll } from './fieldShape.ts';
import { lowerBridge } from './streets.ts';

type Station = (column: number, row: number) => Coord;

/** 안쪽 회랑과 바깥 성벽. 사방에 하나씩은 연결하고 나머지 다리와 끊어진 구간을 시드로 정한다. */
function districts(station: Station, roll: Roll, pave: Pave, course: District) {
  /** 전장 종류에 따라 고정하거나 추첨한 폭으로 두 기준점 사이를 포장한다. */
  function road(a: Coord, b: Coord) {
    const width = course === 'market' || course === 'prison' ? 1 : course === 'bridge' ? roll(2, 3) : roll(1, 2);
    for (let x = Math.min(a.x, b.x) - width; x <= Math.max(a.x, b.x) + width; x++) {
      for (let y = Math.min(a.y, b.y) - width; y <= Math.max(a.y, b.y) + width; y++) pave(x, y);
    }
  }
  for (const side of [-1, 1]) {
    for (const vertical of [false, true]) {
      /** 같은 회랑 배치를 가로·세로와 양쪽 방향에 맞춰 좌표로 바꾼다. */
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
          // 좌판 사이에 사람 하나가 지나갈 골목을 두고 성벽 위에는 넓은 사선을 남긴다.
          if (course === 'fort' && dy === 2 && dx > 1 && dx < w - 1 && dx % 2 === 0) continue;
          if (course === 'gallery' && dx === 2 && dy === 2) continue;
          if (course === 'doors' && Math.max(dx, dy) === 3 && Math.min(dx, dy) > 0) continue;
          if (course === 'prison' && dy === 2 && dx >= 1 && dx < w && dx !== w - 1) continue;
          if (course === 'market' && dx === 2 && dy >= 2 && dy < h) continue;
          pave(p.x + x, p.y + y);
        }
      }
    }
  }
}

/** 입구와 명소를 한 조각으로 옮긴다. 이동 중인 부대와 소진된 물건에는 다시 적용하지 않는다. */
function moveField(base: FloorState, origin: Coord, tiles: TileKind[][], ground: Surface[][]): FloorState {
  /** 원본 전장 좌표에 외곽 지도의 시작 오프셋을 더한다. */
  const place = (p: Coord) => ({ x: p.x + origin.x, y: p.y + origin.y });
  const { startPos, exitPos } = base.map;
  return {
    ...base, map: { width: tiles[0]?.length ?? 0, height: tiles.length, tiles, ground,
      startPos: place(startPos), ...(exitPos && { exitPos: place(exitPos) }) },
    explored: tiles.map(
      /** 확장된 지도의 크기에 맞춰 탐색 기록을 새로 만든다. */
      row => row.map(
        /** 이전 좌표의 탐색 여부를 새 칸으로 옮기지 않는다. */
        () => false)),
    relicPos: base.relicPos && place(base.relicPos),
    enemies: base.enemies.map(/** 현재 적과 소속 부대의 주둔지를 동일하게 평행 이동한다. */ e => ({ ...e, pos: place(e.pos),
      ...(e.company && { company: { ...e.company, home: place(e.company.home) } }) })),
    encounters: base.encounters.map(/** 조우의 진행 상태는 유지하고 위치만 옮긴다. */ e => ({ ...e, pos: place(e.pos) })),
    groundItems: base.groundItems.map(/** 바닥 물품 개체를 보존한 채 위치를 새 지도에 맞춘다. */ e => ({ ...e, pos: place(e.pos) })),
  };
}

const originalPosts = [[0, 2], [2, 1], [-2, 0], [2, -1], [-1, -2], [1, -2]] as const;

/** 부대와 보급은 함께 옮긴다. 동쪽 두 초소 사이에 보관소가 들어선 중앙 마당을 비운다. */
function patrols(roll: Roll, course: District, rules: number) {
  if (rules < 31) return originalPosts;
  const count = profiles[course].posts;
  if (rules < 36) return originalPosts.slice(0, count);
  if (!count) return [];
  const sites = [[roll(-1, 1), 2], [2, roll(1, 2)], [-2, roll(-1, 0)],
    [2, roll(-2, -1)], [roll(-1, 0), -2]] as const;
  return sites.slice(0, count);
}

/** 외곽 경계는 각 초소에서 독립적이다. 다음 교전까지 열린 회랑이나 빈 마당을 하나 이상 둔다. */
function watch(field: FloorState, pack: ContentPack, station: Station, roll: Roll, course: District, rules: number) {
  const enemies = [...field.enemies], groundItems = [...field.groundItems];
  const potion = pack.items.get('healing_potion');
  if (!potion) throw new Error('외곽 회복약 누락');
  for (const [i, [x, y]] of patrols(roll, course, rules).entries()) {
    const center = station(x, y);
    const band = (course === 'court' ? '' : course + '-') + 'watch-' + i;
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

/** 생성 검사와 측정은 실제 출구 조작의 지형 전이를 사용한다. */
export function openedField(field: FloorState, pack: ContentPack, course: District) {
  if (course === 'court') return ringBell(field, pack, true);
  if (course === 'bridge') return lowerBridge(field);
  if (course === 'fort') return raiseFort(field, true);
  if (course === 'heart') return unsealSanctum(field, true);
  if (course === 'shrine' || course === 'gallery') return unsealSanctum(field, false);
  if (course === 'prison' || course === 'mine' || course === 'doors') return openHall(field, course === 'doors' ? 'seal' : 'gate');
  return field;
}

/** 생성 난수는 전투와 분리한다. 전편의 층 번호 대신 연습과 공통인 전장 이름을 쓴다. */
export function expandField(base: FloorState, pack: ContentPack, seed: string, course: District, hero: string, rules: number = currentClockRules) {
  return generateField(seed, course,
    /** 재시도마다 전장과 시드에서 독립 난수열을 만들어 외곽을 배치하고 개방 전후 경로를 검사한다. */
    attempt => {
      let rng = createRng(course + ':district:' + attempt + ':' + seed);
      /** 닫힌 정수 구간에서 하나를 뽑고 이 생성 시도의 난수 상태만 갱신한다. */
      const roll: Roll = (low, high) => {
        const draw = nextInt(rng, low, high);
        rng = draw.next;
        return draw.value;
      };
      const court = course === 'court';
      const width = court ? 96 : 78, height = court ? 100 : 78;
      const center = court ? { x: roll(47, 48), y: roll(48, 51) } : { x: roll(38, 39), y: roll(38, 39) };
      const origin = { x: center.x - Math.floor(base.map.width / 2), y: center.y - Math.floor(base.map.height / 2) };
      const span = court ? 20 : 15;
      /** 회랑 기준점 사이의 간격을 적용해 전역 좌표를 구한다. */
      const station: Station = (x, y) => ({ x: center.x + span * x, y: center.y + span * y });
      const tiles = Array.from({ length: height },
        /** 각 행을 독립된 벽 배열로 시작한다. */
        () => Array<TileKind>(width).fill('wall'));
      const ground = tiles.map(
        /** 확장 지형에 맞춰 높이 행을 나란히 배치한다. */
        (row, y) => row.map(
          /** 원본 기준 상대 좌표로 외곽의 표면을 계산한다. */
          (_, x) => outskirts(course, x - origin.x, y - origin.y)));
      /**
       * 로컬 타일과 선택한 높이를 함께 쓴다.
       * @throws 외벽 또는 지도 밖을 수정하려 한 경우.
       */
      const pave: Pave = (x, y, tile = 'floor', surface) => {
        const row = tiles[y], levels = ground[y];
        if (!row || !levels || x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) throw new Error('외곽 범위 초과');
        row[x] = tile;
        if (surface) levels[x] = surface;
      };
      districts(station, roll, pave, course);
      base.map.tiles.forEach(
        /** 확장 지도 중앙으로 원본 지형을 행 단위로 옮긴다. */
        (row, y) => row.forEach(
          /** 기존 타일과 표면을 같은 위치에 덮어쓴다. */
          (tile, x) =>
            pave(origin.x + x, origin.y + y, tile, base.map.ground?.[y]?.[x])));
      const vaults = passages(course, center, origin.y, base.map.startPos.y, roll, pave, rules);
      const roofs = vaults.flatMap(
        /** 지하 통로별 굴착 결과에서 착지 가능한 지붕 후보를 모은다. */
        vault => carveVault(vault, tiles, ground));
      const master = masterAt(course, rules);
      const site = master && openDuel({ x: center.x, y: origin.y + base.map.startPos.y }, pave, master);
      const defended = watch(moveField(base, origin, tiles, ground), pack, station, roll, course, rules);
      const stocked = rules >= 31 ? stockVaults(defended, pack, hero, course, vaults, rules) : defended;
      const field = master && site ? postMaster(stocked, pack, master, site) : stocked;
      const opened = openedField(field, pack, course);
      const keeper = field.enemies.find(/** 보스가 관문을 지키는 전장의 필수 도달 지점을 찾는다. */ e => e.id === field.gateBossId);
      const goals = field.relicPos ? [field.relicPos] : keeper ? [keeper.pos] : field.encounters.map(
        /** 유물과 문지기가 없을 때는 조우 위치를 도달 목표로 삼는다. */
        e => e.pos);
      if (!goals.length || !opened.map.exitPos) throw new Error(course + ' 목표 누락');
      if (site) goals.push(site.post, site.supplies);
      const lock = course === 'market' ? undefined : course === 'heart' ? opened.relicPos : opened.map.exitPos;
      if (course === 'heart' && !lock) throw new Error('심장의 마력원 누락');
      validateField(field, opened, goals, lock, roofs);
      if (course === 'mine') validateField(field, openHall(field, 'crystal'), goals, opened.map.exitPos, roofs);
      return field;
    });
}
