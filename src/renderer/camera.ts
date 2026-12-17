import type { Coord } from '../engine/index.ts';

export interface CameraOffset {
  readonly x: number;
  readonly y: number;
}

export interface CameraTileBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface ComputeCameraParams {
  readonly focusTile: Coord;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly tileSize: number;
  readonly scale?: number | undefined;
  readonly currentOffset?: CameraOffset | undefined;
  readonly deadzoneTiles?: number | undefined;
}

/** 카메라 이동량이 지도 가장자리를 넘지 않도록 허용 범위로 제한한다. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 포커스 타일과 뷰포트 크기를 기준으로 월드 컨테이너의 픽셀 오프셋을 계산한다.
 * - 맵이 뷰포트보다 작으면 중앙에 배치한다.
 * - 맵이 뷰포트보다 크면 경계 클램프를 적용하며, currentOffset이 주어지면 데드존 내 미세 이동 시 흔들림을 억제한다.
 */
export function computeCameraOffset({
  focusTile,
  mapWidth,
  mapHeight,
  viewportWidth,
  viewportHeight,
  tileSize,
  scale = 1,
  currentOffset,
  deadzoneTiles = 1.5,
}: ComputeCameraParams): CameraOffset {
  const scaledTile = tileSize * scale;
  const worldWidth = mapWidth * scaledTile;
  const worldHeight = mapHeight * scaledTile;

  const focusPxX = (focusTile.x + 0.5) * scaledTile;
  const focusPxY = (focusTile.y + 0.5) * scaledTile;

  /** 작은 지도는 중앙에 두고 큰 지도는 완충 구간을 넘을 때만 한 축의 픽셀 오프셋을 옮긴다. */
  const resolveAxis = (
    worldSize: number,
    viewportSize: number,
    focusPx: number,
    prevOffset: number | undefined,
  ): number => {
    if (viewportSize <= 0) return 0;
    if (worldSize <= viewportSize) {
      return Math.round((viewportSize - worldSize) / 2);
    }
    const minOffset = viewportSize - worldSize;
    const maxOffset = 0;

    if (prevOffset === undefined) {
      return Math.round(clamp(viewportSize / 2 - focusPx, minOffset, maxOffset));
    }

    const deadzonePx = deadzoneTiles * scaledTile;
    const center = viewportSize / 2;
    const screenFocus = focusPx + prevOffset;
    let next = prevOffset;
    if (screenFocus < center - deadzonePx) {
      next = center - deadzonePx - focusPx;
    } else if (screenFocus > center + deadzonePx) {
      next = center + deadzonePx - focusPx;
    }
    return Math.round(clamp(next, minOffset, maxOffset));
  };

  return {
    x: resolveAxis(worldWidth, viewportWidth, focusPxX, currentOffset?.x),
    y: resolveAxis(worldHeight, viewportHeight, focusPxY, currentOffset?.y),
  };
}

/**
 * 뷰포트 로컬 CSS 좌표를 맵 타일 좌표로 역변환한다. 맵 바깥(여백)이면 null을 반환한다.
 */
export function screenToTile(
  screenX: number,
  screenY: number,
  offset: CameraOffset,
  scale: number,
  tileSize: number,
  mapWidth: number,
  mapHeight: number,
): Coord | null {
  const scaledTile = tileSize * scale;
  if (scaledTile <= 0) return null;
  const tx = Math.floor((screenX - offset.x) / scaledTile);
  const ty = Math.floor((screenY - offset.y) / scaledTile);
  if (tx < 0 || tx >= mapWidth || ty < 0 || ty >= mapHeight) {
    return null;
  }
  return { x: tx, y: ty };
}

/**
 * 현재 카메라 뷰포트가 덮는 타일 범위(미니맵 표시 및 가시 범위 계산용)를 반환한다.
 */
export function getCameraTileBounds(
  offset: CameraOffset,
  viewportWidth: number,
  viewportHeight: number,
  scale: number,
  tileSize: number,
  mapWidth: number,
  mapHeight: number,
): CameraTileBounds {
  const scaledTile = tileSize * scale;
  if (scaledTile <= 0 || mapWidth <= 0 || mapHeight <= 0) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  const minX = clamp(Math.floor(-offset.x / scaledTile), 0, mapWidth - 1);
  const maxX = clamp(
    Math.ceil((viewportWidth - offset.x) / scaledTile) - 1,
    0,
    mapWidth - 1,
  );
  const minY = clamp(Math.floor(-offset.y / scaledTile), 0, mapHeight - 1);
  const maxY = clamp(
    Math.ceil((viewportHeight - offset.y) / scaledTile) - 1,
    0,
    mapHeight - 1,
  );
  return { minX, maxX, minY, maxY };
}
