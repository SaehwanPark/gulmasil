import { tr } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';

import type { CameraTileBounds } from '../renderer/camera.ts';

interface MinimapProps {
  readonly observation: PlayerObservation;
  readonly cameraBounds?: CameraTileBounds | null;
}

const CELL = 6;

/** 알려진(explored) 타일과 현재 카메라 뷰포트 범위를 표시하는 미니맵 컴포넌트입니다. */
export function Minimap({ observation, cameraBounds = null }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cell = Math.max(
    3,
    Math.min(CELL, Math.floor(240 / Math.max(observation.mapWidth, 1))),
  );
  const width = observation.mapWidth * cell;
  const height = observation.mapHeight * cell;

  useEffect(/** 최신 관찰에 맞춰 탐색한 지형과 플레이어가 알 수 있는 표식만 캔버스에 다시 그린다. */ () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, width, height);

    for (let y = 0; y < observation.mapHeight; y += 1) {
      for (let x = 0; x < observation.mapWidth; x += 1) {
        const tile = observation.tiles[y]?.[x];
        if (!tile || tile === 'unknown') continue;

        if (tile === 'wall') {
          ctx.fillStyle = '#3b4252';
        } else if (tile === 'stairs_exit' || tile === 'stairs_down') {
          ctx.fillStyle = '#ebcb8b';
        } else if (tile === 'stairs_up') {
          ctx.fillStyle = '#a3be8c';
        } else {
          ctx.fillStyle = observation.visible[y]?.[x] ? '#2e3440' : '#1b2029';
        }
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    if (observation.visibleRelicPos) {
      ctx.fillStyle = '#ebcb8b';
      ctx.fillRect(
        observation.visibleRelicPos.x * cell,
        observation.visibleRelicPos.y * cell,
        cell,
        cell,
      );
    }

    for (const enemy of observation.visibleEnemies) {
      ctx.fillStyle = '#bf616a';
      ctx.fillRect(enemy.pos.x * cell, enemy.pos.y * cell, cell, cell);
    }

    ctx.fillStyle = '#88c0d0';
    ctx.fillRect(
      observation.player.pos.x * cell,
      observation.player.pos.y * cell,
      cell,
      cell,
    );

    if (cameraBounds) {
      const rx = cameraBounds.minX * cell + 0.5;
      const ry = cameraBounds.minY * cell + 0.5;
      const rw = Math.max(cell, (cameraBounds.maxX - cameraBounds.minX + 1) * cell - 1);
      const rh = Math.max(cell, (cameraBounds.maxY - cameraBounds.minY + 1) * cell - 1);
      ctx.strokeStyle = 'rgba(236, 239, 244, 0.72)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx, ry, rw, rh);
    }
  }, [observation, cameraBounds, width, height, cell]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="minimap-canvas"
      aria-label={tr('던전 미니맵')}
    />
  );
}
