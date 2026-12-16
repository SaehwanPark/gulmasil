import { useState } from 'react';
import type { Hud } from './controller.ts';

type MapProps = Pick<Hud, 'view' | 'trail' | 'facing'>;

/** 정지 중 현재 층의 관찰과 발자취만 맞춰 본다. 원경 지형과 적·보물의 내부 위치는 사용하지 않는다. */
function Survey({ view, trail, facing }: MapProps) {
  const { x, y } = view.player.pos;
  const visited = trail?.filter(p => p.depth === view.currentFloor) ?? [];
  const entry = visited[0];
  let left = x - 6, top = y - 6, right = x + 6, bottom = y + 6;
  const paths = new Map<string, string>();
  const paint = (x: number, y: number, color: string) => {
    paths.set(color, (paths.get(color) ?? '') + 'M' + x + ' ' + y + 'h1v1h-1Z');
  };
  const exits = [];
  for (const [j, row] of view.tiles.entries()) {
    for (const [i, tile] of row.entries()) {
      if (tile === 'unknown') continue;
      left = Math.min(left, i);
      right = Math.max(right, i);
      top = Math.min(top, j);
      bottom = Math.max(bottom, j);
      const level = view.ground?.[j]?.[i]?.level ?? 0;
      paint(i, j, tile === 'wall' ? '#373343' : level < 0 ? '#466779' : level >= 1 ? '#a18c74' : '#746861');
      if (tile.startsWith('stairs')) exits.push({ x: i, y: j });
    }
  }
  for (const p of visited) paint(p.x, p.y, '#65d9d0');
  const objective = view.visibleRelicPos;
  return <>
    <svg viewBox={`${left - 2} ${top - 2} ${right - left + 5} ${bottom - top + 5}`} role="img"
      aria-label={`북쪽이 위인 전장 지도 · 현재 ${x}, ${y} · 방문 ${visited.length || 1}칸`}>
      {Array.from(paths, ([color, d]) => <path key={color} fill={color} d={d}/>)}
      <g stroke="#171320" strokeWidth=".15">
        {entry && <circle cx={entry.x + .5} cy={entry.y + .5} r=".72" fill="white"/>}
        {exits.map(p => <rect key={p.x + ',' + p.y} x={p.x - .25} y={p.y - .25} width="1.5" height="1.5" fill="#b7fc83"/>)}
        {[...view.encounters, ...(objective ? [objective] : [])].map(p =>
          <path key={p.x + ',' + p.y} transform={`translate(${p.x + .5} ${p.y + .5})`} d="M0 -1L.86 0 0 1-.86 0Z" fill="#ffad74"/>)}
        <path transform={`translate(${x + .5} ${y + .5}) rotate(${45 * facing})`} d="M0 -1.3L.8 .85 0 .5-.8 .85Z" fill="#ffe45d"/>
      </g>
    </svg>
    <p>↑ 북쪽　▲ 현재　● 입구　◆ 목표·장치　■ 계단<br/>청록색은 지나온 길입니다.</p>
  </>;
}

export function FieldMap(props: MapProps) {
  const [open, setOpen] = useState(false);
  return <div className="survey">
    <button aria-expanded={open} onClick={() => setOpen(!open)}>전장 지도 {open ? '접기' : '보기'}</button>
    {open && <Survey {...props}/>}
  </div>;
}
