import type { ContentPack } from '../content/schema.ts';
import { exposed, eyeHeight, groundHeight } from '../engine/elevation.ts';
import { computeFov } from '../engine/fov.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord, DungeonMap, GameState, TileKind } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import { groundWaypoint } from './ground.ts';

/** 남문에서 출발하는 02 중정의 고정 배치. */
const startPos = { x: 12, y: 24 };
export const bell = { x: 18, y: 4 };
export const northGate = { x: 12, y: 2 };
const statue = { x: 14, y: 19 };
const supply = { x: 13, y: 19 };

/** 광장 0, 동서 계단은 북쪽으로 한 칸마다 0.25씩 오른다. 배수로는 북단에서만 걸어 나온다. */
function elevation(x: number, y: number) {
  if (y <= 5) return 3.5;
  if (x <= 6 || x >= 17 || x === 16 && y <= 11) return Math.max(0, (19 - y) / 4);
  if (x === 9 || x === 10) return y >= 8 && y <= 17 ? -Math.min(1.5, (y - 7) / 4) : 0;
  if (x === 14 || x === 15) {
    if (y <= 10) return 2;
    if (y <= 14) return 1.6;
    if (y <= 17) return .8;
    if (y <= 19) return .45;
  }
  return 0;
}

function tile(x: number, y: number): TileKind {
  if (!x || !y || x === 24 || y === 26 || y >= 23 && Math.abs(x - 12) > 1) return 'wall';
  if (y > 5 && y < 19 && (x === 2 || x === 7 || (x === 4 || x === 6) && y % 3 === 0)) return 'wall';
  if (y >= 11 && y <= 13 && x === 21 || x === 11 && y === 18) return 'wall';
  return 'floor';
}

function guard(pack: ContentPack, kind: string, pos: Coord): Actor {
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

/** 필수 보행로의 절단과 배치 겹침은 시드와 원본 좌표를 남기고 거부한다. */
function validate(map: DungeonMap, enemies: readonly Actor[], seed: string) {
  const occupied = new Set<number>();
  for (const pos of [startPos, bell, northGate, statue, supply, ...enemies.map(enemy => enemy.pos)]) {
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

export function enterCourt(game: GameState, pack: ContentPack): GameState {
  const floor = getCurrentFloorState(game);
  const width = 25, height = 27;
  const tiles = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => tile(x, y)));
  const ground = tiles.map((row, y) => row.map((_, x) => ({
    level: elevation(x, y), riseX: 0, riseY: 0, ceiling: null,
  })));
  const map = { width, height, tiles, ground, startPos };
  const roll = nextInt(createRng('court:' + game.seed), 0, 1);
  const enemies = [
    guard(pack, 'goblin_archer', { x: 19 + roll.value, y: 11 }),
    guard(pack, 'goblin', { x: 5, y: 13 + nextInt(roll.next, 0, 1).value }),
  ];
  validate(map, enemies, game.seed);
  const potion = pack.items.get('healing_potion');
  if (!potion) throw new Error('중정 석상 회복 물약 누락');
  const groundItems = [{ pos: supply, item: createBaseItemInstance(potion, 'court-supply') }];
  const visible = computeFov(map, startPos, game.player.fovRadius);
  const next = { ...floor, map, enemies, groundItems, encounters: [], explored: visible,
    relicPos: undefined, respawnEnabled: false, shop: undefined, forge: undefined };
  return { ...game, visible, player: { ...game.player, pos: startPos }, floors: [next] };
}

/** 노출된 구조물만 전달한다. 석상의 소모품과 수비대는 일반 관찰을 따른다. */
export function courtLandmarks(map: DungeonMap, from: Coord, foot = groundHeight(map.ground, from)) {
  const eye = eyeHeight + (foot - groundHeight(map.ground, from));
  return [
    { ...bell, kind: 'bell' as const, height: 4.5 },
    { ...northGate, kind: 'gate' as const, height: 4 },
    { ...statue, kind: 'statue' as const, height: .6 },
  ].flatMap(point => clearPath(map.tiles, from, point) && exposed(map.ground, from, point, eye, point.height)
    ? [{ ...point, level: groundHeight(map.ground, point) }] : []);
}
