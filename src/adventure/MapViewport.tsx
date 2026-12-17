import { tr, label as localText } from '../i18n/presentation.ts';
import { useRef, useState, type ReactNode } from 'react';
import type { Coord } from '../engine/types.ts';

interface Bounds { left: number; right: number; top: number; bottom: number }
interface Camera extends Coord { zoom: number }
interface Drag { id: number; start: Coord; camera: Camera; moved: boolean }

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** SVG의 여백과 실제 화면 비율을 포함해 포인터를 지도 단위로 바꾼다. */
function local(svg: SVGSVGElement, x: number, y: number) {
  return new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()?.inverse());
}

export function MapViewport({ bounds, label, children, mark, player }: {
  bounds: Bounds; label: string; children: ReactNode; player: Coord; mark?: ((point: Coord) => void) | undefined;
}) {
  const { left, top, right, bottom } = bounds;
  const width = right - left + 5, height = bottom - top + 5;
  const fit = { x: left - 2 + width / 2, y: top - 2 + height / 2, zoom: 1 };
  const [camera, move] = useState<Camera>(fit);
  const [cursor, select] = useState<Coord>();
  const drag = useRef<Drag | null>(null);
  const { x, y, zoom } = camera;
  const center = (x: number, y: number, zoom: number) => {
    move(zoom === 1 ? fit : { x: clamp(x, left, right + 1), y: clamp(y, top, bottom + 1), zoom });
  };
  const scale = (factor: number, anchor: Coord = camera) => {
    const next = clamp(zoom * factor, 1, 8);
    center(anchor.x + (x - anchor.x) * zoom / next, anchor.y + (y - anchor.y) * zoom / next, next);
  };
  return <>
    {mark && <div className="map-controls">
      <button aria-label={tr('축소')} disabled={zoom === 1} onClick={() => scale(.8)}>−</button>
      <button onClick={() => { move(fit); select(undefined); }}>{tr('전체 보기 ·')} {Math.round(zoom * 100)}%</button>
      <button aria-label={tr('확대')} disabled={zoom === 8} onClick={() => scale(1.25)}>＋</button>
    </div>}
    <svg viewBox={`${x - width / zoom / 2} ${y - height / zoom / 2} ${width / zoom} ${height / zoom}`}
      role="img" aria-label={label + (cursor ? tr(' · 선택 {0}, {1}', cursor.x, cursor.y) : '')} tabIndex={mark ? 0 : undefined}
      onWheel={event => {
        if (mark && !event.ctrlKey) scale(event.deltaY < 0 ? 1.25 : .8, local(event.currentTarget, event.clientX, event.clientY));
      }}
      onPointerDown={event => {
        if (!mark || event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, camera, moved: false };
        select(undefined);
      }}
      onPointerMove={event => {
        const d = drag.current;
        if (!d || d.id !== event.pointerId) return;
        const dx = event.clientX - d.start.x, dy = event.clientY - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        const unit = event.currentTarget.getScreenCTM()?.a;
        if (unit) center(d.camera.x - dx / unit, d.camera.y - dy / unit, zoom);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerUp={event => {
        const d = drag.current;
        if (!d || d.id !== event.pointerId || d.moved) return;
        const point = local(event.currentTarget, event.clientX, event.clientY);
        mark?.({ x: Math.floor(point.x), y: Math.floor(point.y) });
      }}
      onKeyDown={event => {
        if (!mark) return;
        const p = cursor ?? player;
        if (event.key === 'Enter') return mark(p);
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        const i = clamp(p.x + Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft'), left, right);
        const j = clamp(p.y + Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp'), top, bottom);
        select({ x: i, y: j });
        center(i + .5, j + .5, zoom);
      }}>
      {localText(children)}
      {cursor && <rect {...cursor} width="1" height="1" fill="none" stroke="white" strokeWidth=".13"/>}
    </svg>
  </>;
}
