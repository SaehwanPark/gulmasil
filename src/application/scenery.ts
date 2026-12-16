import { exposed } from '../engine/elevation.ts';
import type { Coord, DungeonMap, Surface } from '../engine/types.ts';
import { clearPath } from './direct.ts';

export interface SceneryCell extends Coord {
  readonly wall: boolean;
  readonly surface: Surface | undefined;
}

/** 지도에는 남기지 않는 외형만 투영한다. 계단·아이템·함정·목표는 모두 바닥과 같다. */
export function distantScenery(map: DungeonMap, origin: Coord, explored: readonly (readonly boolean[])[]) {
  const cells: SceneryCell[] = [];
  const visible = (target: Coord) => clearPath(map.tiles, origin, target) && exposed(map.ground, origin, target);
  map.tiles.forEach((row, y) => row.forEach((tile, x) => {
    if (explored[y]?.[x]) return;
    const wall = tile === 'wall';
    // 다른 벽과 맞닿은 면 바로 바깥은 반드시 막힌 칸이다. 열린 면만 원래의 시선 검사를 수행한다.
    const sx = Math.sign(origin.x - x), sy = Math.sign(origin.y - y);
    // 사선으로 이어진 외벽은 중심으로 향하는 선이 옆 벽에 먼저 닿는다.
    // 관찰자를 향하는 두 면의 바로 바깥에서 각각 시선을 검사한다.
    const face = .500001;
    const seen = wall
      ? (Math.abs(x - origin.x) > .5 && row[x + sx] !== 'wall' && visible({ x: x + sx * face, y })) ||
        (Math.abs(y - origin.y) > .5 && map.tiles[y + sy]?.[x] !== 'wall' && visible({ x, y: y + sy * face }))
      : visible({ x, y });
    if (!seen) return;
    cells.push({ x, y, wall, surface: map.ground?.[y]?.[x] });
  }));
  return cells;
}
