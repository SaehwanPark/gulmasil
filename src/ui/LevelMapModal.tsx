import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useMemo, useRef } from 'react';
import {
  findKnownPath,
  isKnownHazardTile,
  type PlayerObservation,
} from '../application/session.ts';
import { sameCoord, type Coord } from '../engine/index.ts';
import { describeTileAt } from './inputMode.ts';

interface LevelMapModalProps {
  readonly observation: PlayerObservation;
  readonly cursor: Coord;
  readonly onSelectCursor: (coord: Coord) => void;
  readonly onConfirmTravel: (coord: Coord) => void;
  readonly onClose: () => void;
}

/** 현재 층의 공개 정보만으로 커서를 옮기고 안전 경로가 있는 목적지의 이동을 요청한다. */
export function LevelMapModal({
  observation,
  cursor,
  onSelectCursor,
  onConfirmTravel,
  onClose,
}: LevelMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  const cellSize = useMemo(/** 지도 크기에 따라 한 칸을 6~18픽셀 사이로 맞춘다. */ () => {
    const maxW = 720;
    const maxH = 440;
    return Math.max(
      6,
      Math.min(
        18,
        Math.floor(maxW / Math.max(1, observation.mapWidth)),
        Math.floor(maxH / Math.max(1, observation.mapHeight)),
      ),
    );
  }, [observation.mapWidth, observation.mapHeight]);

  const width = observation.mapWidth * cellSize;
  const height = observation.mapHeight * cellSize;

  const travelCheck = useMemo(
    /** 현재 위치·미탐색·벽·위험·가시 적을 걸러 낸 뒤 알려진 안전 경로 길이나 거절 사유를 구한다. */
    () => {
      if (sameCoord(cursor, observation.player.pos)) {
        return { ok: false, reason: tr('현재 플레이어 위치입니다.') };
      }
      const tile = observation.tiles[cursor.y]?.[cursor.x];
      if (!tile || tile === 'unknown') {
        return { ok: false, reason: tr('미탐색 영역으로는 자동 이동할 수 없습니다.') };
      }
      if (tile === 'wall') {
        return { ok: false, reason: tr('벽 타일로는 이동할 수 없습니다.') };
      }
      if (isKnownHazardTile(tile)) {
        return {
          ok: false,
          reason: tr('알려진 위험 지형입니다. 자동 이동 대신 직접 이동으로 진입하세요.'),
        };
      }
      if (observation.visibleEnemies.length > 0) {
        return {
          ok: false,
          reason: tr('시야에 적이 있어 원거리 자동 이동을 시작할 수 없습니다.'),
        };
      }
      const path = findKnownPath(observation, cursor);
      if (!path || path.length === 0) {
        return { ok: false, reason: tr('알려진 안전한 경로로 도달할 수 없습니다.') };
      }
      return { ok: true, reason: tr('안전 경로 {0}칸 (Enter로 이동)', path.length) };
    }, [cursor, observation]);

  useEffect(/** 지도를 열면 카드가 방향키 입력을 받게 한다. */ () => {
    modalCardRef.current?.focus();
  }, []);

  useEffect(/** 관찰이나 커서가 바뀌면 캔버스에 알려진 지형과 표식을 다시 그린다. */ () => {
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
        const vis = Boolean(observation.visible[y]?.[x]);
        if (tile === 'wall') {
          ctx.fillStyle = vis ? '#4c566a' : '#3b4252';
        } else if (tile === 'stairs_exit' || tile === 'stairs_down') {
          ctx.fillStyle = '#ebcb8b';
        } else if (tile === 'stairs_up') {
          ctx.fillStyle = '#a3be8c';
        } else if (isKnownHazardTile(tile)) {
          ctx.fillStyle = '#d08770';
        } else {
          ctx.fillStyle = vis ? '#2e3440' : '#1b2029';
        }
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }

    for (const item of observation.visibleGroundItems) {
      ctx.fillStyle = '#81a1c1';
      ctx.fillRect(
        item.pos.x * cellSize + 2,
        item.pos.y * cellSize + 2,
        Math.max(2, cellSize - 4),
        Math.max(2, cellSize - 4),
      );
    }

    if (observation.visibleRelicPos) {
      ctx.fillStyle = '#ebcb8b';
      ctx.fillRect(
        observation.visibleRelicPos.x * cellSize + 1,
        observation.visibleRelicPos.y * cellSize + 1,
        Math.max(3, cellSize - 2),
        Math.max(3, cellSize - 2),
      );
    }

    for (const enemy of observation.visibleEnemies) {
      ctx.fillStyle = '#bf616a';
      ctx.fillRect(
        enemy.pos.x * cellSize + 1,
        enemy.pos.y * cellSize + 1,
        Math.max(3, cellSize - 2),
        Math.max(3, cellSize - 2),
      );
    }

    ctx.fillStyle = '#88c0d0';
    ctx.fillRect(
      observation.player.pos.x * cellSize + 1,
      observation.player.pos.y * cellSize + 1,
      Math.max(3, cellSize - 2),
      Math.max(3, cellSize - 2),
    );

    ctx.strokeStyle = '#eceff4';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      cursor.x * cellSize + 1,
      cursor.y * cellSize + 1,
      Math.max(2, cellSize - 2),
      Math.max(2, cellSize - 2),
    );
  }, [observation, cursor, cellSize, width, height]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="level-map-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        className="modal-card level-map-modal"
        tabIndex={-1}
        onClick={/** 경로를 고르는 클릭으로 지도창이 닫히지 않게 한다. */ (e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="level-map-title">
            {tr('전체 지도 — 지하')} {observation.currentFloor}{tr('층 (0턴)')}
          </h2>
          <button type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>
        <div className="level-map-canvas-wrap">
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            className="level-map-canvas"
            aria-label={tr('현재 층 전체 지도')}
            onClick={/** 클릭 위치를 정수 칸 좌표로 바꾸고 지도 범위 안에서만 커서를 옮긴다. */ (e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const tx = Math.floor((e.clientX - rect.left) / cellSize);
              const ty = Math.floor((e.clientY - rect.top) / cellSize);
              if (
                tx >= 0 &&
                tx < observation.mapWidth &&
                ty >= 0 &&
                ty < observation.mapHeight
              ) {
                onSelectCursor({ x: tx, y: ty });
              }
            }}
          />
        </div>
        <div className="level-map-legend">
          <span>{tr('■ 하늘: 플레이어')}</span>
          <span>{tr('■ 빨강: 시야 내 적')}</span>
          <span>{tr('■ 금색: 계단/유물')}</span>
          <span>{tr('■ 주황: 알려진 함정')}</span>
          <span>{tr('□ 밝음: 현재 시야 / 어두움: 기억')}</span>
        </div>
        <div className="level-map-footer">
          <div>
            <div>
              <strong>
                ({cursor.x}, {cursor.y})
              </strong>{' '}
              {localText(describeTileAt(observation, cursor))}
            </div>
            <div className="muted">{localText(travelCheck.reason)}</div>
          </div>
          <button
            type="button"
            disabled={!travelCheck.ok}
            onClick={/** 확인 시점의 커서 좌표로 자동 이동을 요청한다. */ () => onConfirmTravel(cursor)}
          >
            {tr('이 위치로 이동 (Enter)')}
          </button>
        </div>
      </div>
    </div>
  );
}
