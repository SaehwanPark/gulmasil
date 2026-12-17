import { anchor } from './fieldPlan.ts';
import type { ContentPack } from '../content/schema.ts';
import { computeFov } from '../engine/fov.ts';
import { createBaseItemInstance } from '../engine/loot.ts';
import { createRng, nextInt } from '../engine/rng.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { FloorState, GameState, TileKind } from '../engine/types.ts';
import { guard } from './court.ts';

const startPos = { x: 9, y: 20 };
const bridge = { x: 9, y: 7 };
const seal = { x: 9, y: 3 };

/** 성문은 중앙 직선과 서쪽 굽은 길, 시장은 양쪽 골목과 중앙 지붕을 갖는다. */
function streetTile(market: boolean, x: number, y: number): TileKind {
  if (!x || !y || x === 18 || y === 22) return 'wall';
  if (x === 9 && y === (market ? 20 : 2)) return 'stairs_exit';
  if (market) {
    if (y >= 5 && y <= 17 && [6, 12].includes(x) && y !== 11) return 'wall';
    if ((x === 3 || x === 15) && (y === 9 || y === 14)) return 'wall';
  } else {
    if (y === 5 || y === 6) return 'wall';
    if (x === 7 && y >= 9 && y <= 18 || y === 15 && x < 5 || y === 11 && x >= 5 && x < 7) return 'wall';
    if (x >= 12 && x <= 14 && y >= 11 && y <= 15) return 'wall';
  }
  return 'floor';
}

/** 지붕 양쪽 턱은 도약용이다. 새 전장은 중앙 세 칸만 양방향으로 걸을 수 있다. */
function rooftop(x: number, y: number, ramp: boolean) {
  if (x < 7 || x > 11 || y < 5 || y > 18) return 0;
  if (ramp && x >= 8 && x <= 10) return Math.min(4, y - 4, 19 - y) / 4;
  return y < 8 || y > 15 ? .5 : 1;
}

/**
 * 시장 또는 도개교를 만들고 전장 전용 시드로 경비 위치를 정한다.
 * @throws 경비 또는 보급에 필요한 정의가 없는 경우.
 */
export function enterStreet(game: GameState, pack: ContentPack, market: boolean, ramp = false): GameState {
  const width = 19, height = 23;
  const tiles = Array.from({ length: height }, /** 거리 지형을 정해진 높이만큼 생성한다. */ (_, y) =>
    Array.from({ length: width }, /** 성문과 시장 각각의 좌표별 지형을 선택한다. */ (_, x) => streetTile(market, x, y)));
  const ground = tiles.map(
    /** 지붕과 지면을 타일 격자에 맞춘다. */
    (row, y) => row.map(
      /** 시장의 지붕·경사 설정은 시장에서만 적용하고 도개교는 평지로 둔다. */
      (_, x) => ({
        level: market ? rooftop(x, y, ramp) : 0, riseX: 0, riseY: 0, ceiling: null,
      })));
  const map = { width, height, tiles, ground, startPos, exitPos: market ? startPos : { x: 9, y: 2 } };
  const visible = computeFov(map, startPos, game.player.fovRadius);
  const shift = nextInt(createRng('streets:' + game.seed), 0, 1).value;
  const enemies = market
    ? [guard(pack, 'goblin', { x: 14, y: 9 + shift }), guard(pack, 'goblin_archer', { x: 10, y: 8 + shift })]
    : [guard(pack, 'goblin_archer', { x: 10 + shift, y: 9 })];
  const groundItems = ['healing_potion', 'greater_healing_potion'].map(
    /** 두 회복 물품을 고정 위치에 두며 전장별로 ID를 구분한다. */
    (id, i) => {
      const def = pack.items.get(id);
      if (!def) throw new Error('거리 보급 누락 ' + id);
      const pos = i ? { x: 11, y: 10 } : { x: 4, y: 18 };
      return { pos, item: createBaseItemInstance(def, (market ? 'market-' : 'bridge-') + id) };
    });
  const next = { ...getCurrentFloorState(game), map, enemies, groundItems, explored: visible, encounters: [],
    respawnEnabled: false, relicPos: market ? seal : bridge, shop: undefined, forge: undefined };
  return { ...game, visible, player: { ...game.player, pos: startPos }, floors: [next] };
}

/** 도개교 손잡이를 작동한 뒤에만 가로벽 중앙 세 칸을 건널 수 있다. */
export function lowerBridge(floor: FloorState): FloorState {
  const gate = anchor(floor.map, startPos)(9, 5);
  const tiles = floor.map.tiles.map(
    /** 손잡이 작동 뒤의 다리 구역을 새 지도에 쓴다. */
    (row, y) => row.map(
      /** 가로벽 두 줄의 중앙 세 칸을 걸을 수 있게 연다. */
      (tile, x): TileKind =>
        (y === gate.y || y === gate.y + 1) && Math.abs(x - gate.x) <= 1 ? 'floor' : tile));
  return { ...floor, map: { ...floor.map, tiles } };
}
