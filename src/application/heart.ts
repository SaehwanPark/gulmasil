import { anchor } from './fieldPlan.ts';
import { practiceStage } from '../content/stroll.ts';
import type { ContentPack } from '../content/schema.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { FloorState, GameState, TileKind } from '../engine/types.ts';
import { guard } from './court.ts';

type Finale = 'shrine' | 'gallery' | 'fort' | 'heart';
const entrance = { x: 9, y: 19 };
const north = { x: 9, y: 2 };

/** 성소의 높은 양익, 회랑의 교차 기둥, 요새의 양쪽 장치, 심장의 화염 복귀로. */
function tile(stage: Finale, x: number, y: number): TileKind {
  if (!x || !y || x === 18 || y === 21) return 'wall';
  if (stage === 'fort') {
    if (x === 9 && y === 17) return 'wall';
    if ((x === 6 || x === 12) && y > 5 && y < 15 && y !== 11) return 'wall';
    return 'floor';
  }
  if (y === 6) return 'wall';
  if (x === 9 && y === (stage === 'heart' ? 19 : 2)) return 'stairs_exit';
  if (stage === 'gallery' && ((x === 7 && y % 4 === 1) || (x === 11 && y % 4 === 3))) return 'wall';
  if (stage === 'heart' && (x === 6 || x === 12) && y > 8 && y < 17) return 'fire_trap';
  if (stage === 'shrine' && (x === 5 || x === 13) && y > 9 && y < 15) return 'wall';
  return 'floor';
}

export function buildFinale(base: FloorState, pack: ContentPack, stage: Finale, giants = false, caches = false): FloorState {
  const width = 19, height = 22;
  const tiles = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => tile(stage, x, y)));
  const ground = tiles.map((row, y) => row.map((_, x) => ({
    level: stage === 'shrine' && caches && y < 6 ? Math.max(0, Math.abs(x - 9) - 3) / 4
      : stage === 'shrine' && (x <= 5 || x >= 13) ? Math.min(1.5, Math.max(0, (18 - y) / 4)) : 0,
    riseX: 0, riseY: 0, ceiling: stage === 'gallery' ? giants ? 11 : 4 : null,
  })));
  const exitPos = stage === 'fort' ? { x: 9, y: 17 } : stage === 'heart' ? entrance : north;
  const map = { width, height, tiles, ground, startPos: entrance, exitPos };
  const def = pack.encounters.get('fort_lock');
  const potion = pack.items.get('greater_healing_potion');
  if (!def || !potion) throw new Error('후반 장치 또는 보급 누락');
  const encounters = stage === 'fort' ? [4, 14].map(x => ({
    defId: def.id, id: def.id + '-' + x, name: def.name, description: def.description, pos: { x, y: 11 }, resolved: false,
  })) : [];
  const kind = stage === 'gallery' ? 'wraith' : stage === 'heart' ? 'march_sluice' : 'orc';
  const enemy = guard(pack, kind, { x: 9, y: 11 });
  const hp = stage === 'gallery' ? 136 : stage === 'shrine' ? 144 : 320;
  const enemies = stage === 'fort' ? [guard(pack, 'goblin', { x: 9, y: 3 })]
    : [{ ...enemy, id: stage + '-keeper', name: stage === 'gallery' ? '급강하 망령' : stage === 'heart' ? '심연의 수호자' : '성소 수호자',
      ...(giants && { stature: stage, hp, maxHp: hp, attack: 4, defense: 1, fovRadius: 10 }),
      ...(stage === 'gallery' && { flight: 'dive' as const }) }];
  return { ...base, map, enemies, encounters, gateBossId: stage === 'fort' ? undefined : stage + '-keeper',
    groundItems: [{ pos: { x: 8, y: 18 }, item: createBaseItemInstance(potion, stage + '-tonic') }],
    relicPos: undefined, explored: tiles.map(row => row.map(() => false)), shop: undefined, forge: undefined, respawnEnabled: false };
}

/** 두 번째 장치가 귀환 계단을 올린다. 현재 플레이어는 반드시 측면 장치 앞에 있다. */
export function raiseFort(floor: FloorState, widen: boolean): FloorState {
  const at = anchor(floor.map, entrance);
  const gate = at(9, 17), first = at(9, 12);
  const ramp = (x: number, y: number) => x === gate.x && y >= first.y && y <= gate.y;
  const tiles = floor.map.tiles.map((row, y) => row.map((t, x): TileKind =>
    y === gate.y && x === gate.x ? 'stairs_exit' : widen && y === first.y && Math.abs(x - first.x) === 3 ? 'floor' : t));
  const ground = floor.map.ground?.map((row, y) => row.map((s, x) =>
    ramp(x, y) ? { ...s, level: (y - first.y + 1) / 4 } : s));
  const explored = floor.explored.map((row, y) => row.map((seen, x) =>
    seen && tiles[y]?.[x] === floor.map.tiles[y]?.[x] && !ramp(x, y)));
  return { ...floor, explored, map: { ...floor.map, tiles, ground } };
}

/** 저장된 명소에서 수호자 뒤 벽을 연다. 생성 시에는 항상 독립 전장의 출구로 검사한다. */
export function unsealSanctum(floor: FloorState, final: boolean, descend = false): FloorState {
  const at = anchor(floor.map, entrance);
  const barrier = at(9, 6);
  const tiles = floor.map.tiles.map((row, y) => row.map((t, x): TileKind =>
    x === barrier.x && y === barrier.y ? 'floor' : descend && t === 'stairs_exit' ? 'stairs_down' : t));
  const map = { ...floor.map, tiles, ...(descend && { exitPos: undefined, stairsDownPos: at(north.x, north.y) }) };
  return { ...floor, map, gateBossId: undefined, enemies: floor.enemies.filter(e => !e.isSummoned),
    relicPos: final ? at(9, 4) : undefined };
}

/** 직격과 지속 피해 모두 수호자가 사라진 직후에 통로를 열고 시야를 다시 계산한다. */
export function openSanctum(game: GameState): GameState {
  const practice = practiceStage(game.scenarioId);
  if (!practice && (game.scenarioId !== 'hell_stroll' || game.currentFloor < 7)) return game;
  const floor = getCurrentFloorState(game);
  if (!floor.gateBossId || floor.enemies.some(e => e.id === floor.gateBossId)) return game;
  const final = practice ? practice.course === 'heart' : game.currentFloor === game.totalFloors;
  const changed = unsealSanctum(floor, final, !practice && !final);
  const visible = computeFov(changed.map, game.player.pos, game.player.fovRadius);
  const opened = { ...changed, explored: mergeExplored(floor.explored, visible) };
  return { ...game, visible, relicCollected: Boolean(practice && !final), floors: game.floors.map(f => f === floor ? opened : f) };
}
