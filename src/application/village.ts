import type { ContentPack } from '../content/schema.ts';
import { computeFov } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { GameState, TileKind } from '../engine/types.ts';

export const plaza = { shop: 7, forge: 13, doorway: 9, start: { x: 10, y: 14 } };

/** 새 원정 시작 때만 광장을 배치한다. 재방문은 그래프가 보관한 같은 층을 쓴다. */
export function startVillage(game: GameState, pack: ContentPack): GameState {
  const floor = getCurrentFloorState(game);
  const node = pack.scenarios.get(game.scenarioId)?.graph?.nodes.find(
    /** 시작한 거점의 그래프 정의를 현재 노드 ID로 찾는다. */
    n => n.id === floor.nodeId);
  if (node?.adventureLayout !== 'village' || floor.map.ground) return game;
  const { width, height } = floor.map;
  const tiles = floor.map.tiles.map(
    /** 기존 층의 크기를 유지하며 광장 배치를 행별로 입힌다. */
    (row, y) => row.map(
      /** 광장 경계와 건물 벽·출입구를 구분한다. */
      (_, x): TileKind => {
        if (y < 5 || y > 17 || x < 3 || x > 17) return 'wall';
        if (x === 10 && y === 9) return 'wall';
        const side = Math.min(Math.abs(x - plaza.shop), Math.abs(x - plaza.forge));
        if (y <= plaza.doorway && side <= 2 &&
          (y === 5 || side === 2 || y === plaza.doorway && side !== 0)) return 'wall';
        return 'floor';
      }));
  const ground = tiles.map(
    /** 광장 타일에 맞춰 지면과 지붕 정보를 만든다. */
    (row, y) => row.map(
      /** 바닥은 평탄하게 두고 건물 안과 야외의 천장을 구분한다. */
      (_, x) => ({
        level: 0, riseX: 0, riseY: 0, ceiling: y <= plaza.doorway && x >= 5 && x <= 15 && x !== 10 ? 2.4 : null,
      })));
  const map = { width, height, tiles, ground, startPos: plaza.start };
  const player = { ...game.player, pos: plaza.start };
  const visible = computeFov(map, player.pos, player.fovRadius);
  const village = {
    ...floor, map, explored: visible,
    shop: floor.shop && { ...floor.shop, pos: { x: plaza.shop, y: 8 } },
    forge: floor.forge && { ...floor.forge, pos: { x: plaza.forge, y: 8 } },
    portals: floor.portals?.map(
      /** 관문을 정의 순서대로 광장 한 줄에 놓는다. */
      (portal, i) => ({ ...portal, pos: { x: 6 + i, y: 13 } })),
    groundItems: floor.groundItems.map(
      /** 바닥 물품은 광장 남쪽에서 오른쪽으로 늘어놓는다. */
      (entry, i) => ({ ...entry, pos: { x: 4 + i, y: 16 } })),
    encounters: floor.encounters.map(
      /** 조우 지점은 물품과 다른 행에서 왼쪽으로 배치한다. */
      (entry, i) => ({ ...entry, pos: { x: 16 - i, y: 15 } })),
  };
  return { ...game, player, visible, floors: game.floors.map(
    /** 시작 거점만 광장과 초기 시야로 바꾼다. */
    f => f === floor ? village : f) };
}
