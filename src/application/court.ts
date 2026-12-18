import { courtLamp } from './fieldShape.ts';
import { anchor } from './fieldPlan.ts';
import type { ContentPack } from '../content/schema.ts';
import { exposed, eyeHeight, groundHeight } from '../engine/elevation.ts';
import { computeFov } from '../engine/fov.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord, DungeonMap, FloorState, GameState, TileKind } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import { volley } from './volley.ts';
import { groundWaypoint } from './ground.ts';

/** 남문에서 출발하는 02 중정의 고정 배치. */
const startPos = { x: 12, y: 24 };
const bell = { x: 18, y: 4 };
const northGate = { x: 12, y: 2 };
const statue = { x: 14, y: 19 };
const supply = { x: 13, y: 19 };

/** 광장 0, 동서 계단은 북쪽으로 한 칸마다 0.25씩 오른다. 배수로는 북단에서만 걸어 나온다. */
function elevation(x: number, y: number, wideStairs: boolean, rules: number) {
  if (y <= 5) return 3.5;
  if (x <= 6 || x >= 17 || x === 16 && (wideStairs || y <= 11)) return Math.max(0, (19 - y) / 4);
  if (x === 9 || x === 10) return y >= 8 && y <= 17 ? -Math.min(1.5, (y - 7) / 4) : 0;
  if (x === 14 || x === 15) {
    if (y <= 10) return 2;
    if (y <= 14) return 1.6;
    // 동쪽 계단의 0.5칸 높이에서 광장으로 걸어 내려가는 두 단.
    if (rules >= 27 && y === 17) return x === 15 ? .4 : .2;
    if (y <= 17) return .8;
    if (y <= 19) return .45;
  }
  return 0;
}

/** 중정의 외벽과 기둥·입구를 좌표에 따라 고정 배치한다. */
function tile(x: number, y: number): TileKind {
  if (!x || !y || x === 24 || y === 26 || y >= 23 && Math.abs(x - 12) > 1) return 'wall';
  if (y > 5 && y < 19 && (x === 2 || x === 7 || (x === 4 || x === 6) && y % 3 === 0)) return 'wall';
  if (y >= 11 && y <= 13 && x === 21 || x === 11 && y === 18) return 'wall';
  return 'floor';
}

/**
 * 지정 위치에 경험치를 주지 않는 중정 수비병을 만든다.
 * @throws 해당 적의 정의가 누락된 경우.
 */
export function guard(pack: ContentPack, kind: string, pos: Coord): Actor {
  const def = pack.enemies.get(kind);
  if (!def) throw new Error('중정 수비대 정의 누락 ' + kind);
  return {
    id: 'court-' + kind, kind, pos, name: def.name, hp: def.maxHp, maxHp: def.maxHp,
    attack: def.attack, defense: def.defense, fovRadius: def.fovRadius, level: 1, tier: 'minion',
    rangedRange: def.rangedRange, rangedDamage: def.rangedDamage, xp: 0, xpValue: 0, nextLevelXp: 0,
    stamina: 10, maxStamina: 10, mana: 10, maxMana: 10, inventory: [], equippedWeapon: null,
    equippedArmor: null, skills: [], cooldowns: {}, statuses: [],
  };
}

const ranks = {
  captain: ['shield_bearer', '붉은 깃 대장', 51],
  hex: ['skeleton_mage', '균열 주술사', 15],
  scout: ['goblin', '척후 졸개', 7],
  soldier: ['goblin', '회랑 보병', 16],
  bow: ['goblin_archer', '수비대 사수', 14],
  shield: ['shield_bearer', '중장 방패병', 25],
} as const;

/** 공유 적 정의의 재질·공격·시야를 유지한다. 전장 역할의 체력은 장비나 레벨과 무관하다. */
export function sentry(pack: ContentPack, rank: keyof typeof ranks, pos: Coord, id: string, band?: string): Actor {
  const [kind, name, hp] = ranks[rank];
  return { ...guard(pack, kind, pos), id, name, hp, maxHp: hp,
    ...(band && { company: { band, rank, home: pos } }),
    ...(rank === 'captain' && { tier: 'elite', attack: 3, defense: 2, fovRadius: 8 }),
    ...(rank === 'hex' && { rangedDamage: volley.magic }),
  };
}

/** 필수 보행로의 절단과 배치 겹침은 시드와 원본 좌표를 남기고 거부한다. */
function validate(map: DungeonMap, enemies: readonly Actor[], seed: string) {
  const occupied = new Set<number>();
  for (const pos of [startPos, bell, northGate, statue, supply, ...enemies.map(
    /** 시작점과 주요 시설의 충돌 검사에 모든 적의 위치를 포함한다. */
    enemy => enemy.pos)]) {
    const key = pos.y * map.width + pos.x;
    if (occupied.has(key) || tile(pos.x, pos.y) === 'wall') throw new Error(`중정 ${seed} 배치 충돌 (${pos.x},${pos.y})`);
    occupied.add(key);
  }
  for (const x of [5, 18]) {
    for (let y = 22; y > 4; y--) {
      if (!groundWaypoint(map.tiles, map.ground, { x, y }, { x, y: y - 1 })) {
        throw new Error(`중정 ${seed} 계단 단절 (${x},${y})`);
      }
    }
  }
}

/**
 * 실행 시드에서 중정 전용 난수로 수비대를 배치하고 입구 시야를 초기화한다.
 * @throws 필수 정의가 없거나 배치와 보행 검증에 실패한 경우.
 */
export function enterCourt(game: GameState, pack: ContentPack, active: boolean, wideStairs: boolean, rules = 0): GameState {
  const floor = getCurrentFloorState(game);
  const width = 25, height = 27;
  const tiles = Array.from({ length: height },
    /** 중정의 행마다 독립된 지형을 만든다. */
    (_, y) => Array.from({ length: width },
      /** 중정 좌표로 외벽과 바닥을 구분한다. */
      (_, x) => tile(x, y)));
  if (active) {
    const gate = tiles[northGate.y];
    if (gate) gate[northGate.x] = 'wall';
  }
  const ground = tiles.map(
    /** 타일과 같은 행에 높이 정보를 정렬한다. */
    (row, y) => row.map(
      /** 계단 폭과 규칙 버전에 맞춘 단차를 각 칸에 기록한다. */
      (_, x) => ({
        level: elevation(x, y, wideStairs, rules), riseX: 0, riseY: 0, ceiling: null,
      })));
  const map = { width, height, tiles, ground, startPos };
  const roll = nextInt(createRng('court:' + game.seed), 0, 1);
  // 안쪽 초소의 사수만 석상 쪽으로 내려와 척후가 가로지르는 사선을 만든다. 외곽 초소와 추첨 순서는 유지한다.
  const east = rules >= 51 && roll.value === 0 ? { x: 17, y: 16 } : { x: 19 + roll.value, y: 11 };
  const west = { x: 5, y: 13 + nextInt(roll.next, 0, 1).value };
  const tower = rules >= 24 ? 'tower' : undefined;
  const cloister = rules >= 24 ? 'cloister' : undefined;
  const enemies = rules >= 23 ? [
    sentry(pack, 'bow', east, 'court-goblin_archer', tower),
    sentry(pack, 'soldier', west, 'court-goblin', cloister),
    sentry(pack, 'scout', { x: 18, y: 15 }, 'court-18-15', tower),
    sentry(pack, 'shield', { x: 18, y: 14 }, 'court-18-14', tower),
    sentry(pack, 'scout', { x: 19, y: 15 }, 'court-19-15', tower),
    sentry(pack, 'scout', { x: 5, y: 16 }, 'court-5-16', cloister),
    sentry(pack, 'scout', { x: 3, y: 14 }, 'court-3-14', cloister),
  ] : [guard(pack, 'goblin_archer', east), guard(pack, 'goblin', west)];
  if (tower && cloister) {
    enemies.push(sentry(pack, 'captain', { x: 20, y: 13 }, 'court-captain', tower),
      sentry(pack, 'hex', { x: 5, y: 10 }, 'court-hex', cloister));
  }
  validate(map, enemies, game.seed);
  const potion = pack.items.get('healing_potion');
  if (!potion) throw new Error('중정 석상 회복 물약 누락');
  const groundItems = [{ pos: supply, item: createBaseItemInstance(potion, 'court-supply') }];
  const visible = computeFov(map, startPos, game.player.fovRadius);
  const next = { ...floor, map, enemies, groundItems, encounters: [], explored: visible,
    relicPos: active ? bell : undefined, respawnEnabled: false, shop: undefined, forge: undefined };
  return { ...game, visible, player: { ...game.player, pos: startPos }, floors: [next] };
}

/**
 * 종 상호작용이 확정된 턴에만 호출한다. 기존 수비대는 새 지면 위에 그대로 선다.
 * 비어 있는 지점에만 증원을 배치하며 주변 후보가 모두 막혀도 출구는 열린다.
 */
export function ringBell(floor: FloorState, pack: ContentPack, high = false): FloorState {
  const at = anchor(floor.map, startPos);
  const gate = at(northGate.x, northGate.y), passage = at(11, 18);
  const stair = at(12, 19);
  const tiles = floor.map.tiles.map(
    /** 종을 친 뒤의 벽과 통로를 새 지도에 반영한다. */
    (row, y) => row.map(
      /** 북문은 출구로, 막힌 통로는 일반 바닥으로 연다. */
      (tile, x): TileKind => {
        if (x === gate.x && y === gate.y) return 'stairs_exit';
        return x === passage.x && y === passage.y ? 'floor' : tile;
      }));
  const ground = floor.map.ground?.map(
    /** 기존 높이 격자를 보존하면서 계단 구간을 교체한다. */
    (row, y) => row.map(
      /** 계단 중심선을 따라 한 칸마다 1/4칸씩 올린다. */
      (cell, x) =>
        x === stair.x && y > stair.y - 14 && y < stair.y ? { ...cell, level: (stair.y - y) / 4 } : cell));
  const enemies = [...floor.enemies];
  /** 추가 수비병이 기존 배치를 덮지 않도록 점유 여부를 본다. */
  const occupied = ({ x, y }: Coord) => enemies.some(
    /** 새 수비병을 포함해 두 좌표가 같은 적을 찾는다. */
    e => e.pos.x === x && e.pos.y === y);
  const dive = [15, 16, 14].find(/** 급강하 망령을 둘 첫 빈 열을 고른다. */ x => !occupied(at(x, 3)));
  if (dive !== undefined) enemies.push({ ...guard(pack, 'wraith', at(dive, 3)),
    flight: 'dive', ...(high && { stature: 'specter', attack: 4 }), name: '급강하 망령' });
  const chase = [6, 7, 8].find(/** 추격병을 계단 축의 첫 빈 행에 배치한다. */ y => !occupied(at(12, y)));
  if (chase !== undefined) enemies.push({ ...guard(pack, 'goblin', at(12, chase)), id: 'court-chase' });
  const potion = pack.items.get('greater_healing_potion');
  if (!potion) throw new Error('중정 성벽 보상 누락');
  const bonus = { pos: at(3, 3), item: createBaseItemInstance(potion, 'court-bonus') };
  // 변한 칸과 새 보상은 다시 보일 때까지 지도에서 보류한다.
  const explored = floor.explored.map(
    /** 종을 친 뒤에도 유효한 탐색 기억을 행별로 추린다. */
    (row, y) => row.map(
      /** 지형이 바뀌거나 보상이 생긴 칸은 다시 보일 때까지 숨긴다. */
      (known, x) => known &&
        tiles[y]?.[x] === floor.map.tiles[y]?.[x] && ground?.[y]?.[x] === floor.map.ground?.[y]?.[x] &&
        (x !== bonus.pos.x || y !== bonus.pos.y)));
  return { ...floor, explored, enemies, groundItems: [...floor.groundItems, bonus],
    map: { ...floor.map, tiles, ground, exitPos: gate } };
}

/** 노출된 구조물만 전달한다. 석상의 소모품과 수비대는 일반 관찰을 따른다. */
export function courtLandmarks(map: DungeonMap, from: Coord, rules: number, foot = groundHeight(map.ground, from)) {
  // 잠긴 문도 표면은 보인다. 시선이 문에 들어가기 직전까지만 차폐를 확인한다.
  const at = anchor(map, startPos);
  const gate = at(northGate.x, northGate.y);
  const dx = from.x - gate.x, dy = from.y - gate.y;
  const fraction = .50001 / Math.max(.50001, Math.abs(dx), Math.abs(dy));
  const face = { x: gate.x + dx * fraction, y: gate.y + dy * fraction };
  const eye = eyeHeight + (foot - groundHeight(map.ground, from));
  return [
    { ...at(bell.x, bell.y), kind: 'bell' as const, height: 4.5 },
    { ...gate, kind: 'gate' as const, height: 4 },
    { ...at(statue.x, statue.y), kind: 'statue' as const, height: .6 },
    ...(rules >= 52 ? courtLamp(map, startPos.y) : []),
  ].flatMap(
    /** 북문은 문 앞을 기준으로 시선을 검사하고 가려진 명소는 제외한다. */
    point => clearPath(map.tiles, from, point.kind === 'gate' ? face : point) && exposed(map.ground, from, point, eye, point.height)
    ? [{ ...point, level: groundHeight(map.ground, point) }] : []);
}
