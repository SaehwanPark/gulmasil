import { useState } from 'react';
import { Comparison } from './Pack.tsx';
import type { Hud } from './controller.ts';

type MapProps = Pick<Hud, 'view' | 'trail' | 'facing' | 'fieldSigns'>;

export const compass = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];

/** 북쪽이 위인 지도에서 첫 발자취가 화면 밖으로 나갈 때만 테두리에 표시한다. 통로를 추정하지 않는다. */
export function entryBearing({ view, trail, fieldSigns }: Omit<MapProps, 'facing'>) {
  if (!fieldSigns) return;
  const entry = trail?.find(p => p.depth === view.currentFloor);
  if (!entry) return;
  const { x, y } = view.player.pos;
  const dx = entry.x - x, dy = entry.y - y;
  const span = Math.max(Math.abs(dx), Math.abs(dy));
  if (span <= 6) return;
  const angle = Math.round(Math.atan2(dx, -dy) * 4 / Math.PI);
  return { x: x + dx * 5.8 / span, y: y + dy * 5.8 / span,
    label: '입구 ' + compass[(angle + 8) % 8] + '쪽', distance: Math.round(Math.hypot(dx, dy)) };
}

/** 실제 입구와 미니맵 밖의 방향 표식에 같은 흰 문을 쓴다. */
export function EntryMark({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x + .5} ${y + .5})`}>
    <circle r=".68" fill="#171320" stroke="none"/>
    <path d="M-.48 .42V-.17Q-.48 -.56 0 -.56T.48 -.17V.42H.2V-.13Q.2 -.3 0 -.3T-.2 -.13V.42Z"
      fill="#fff" stroke="none"/>
  </g>;
}

/** 실제로 넘은 회랑의 남쪽 줄을 세 칸 이상 본 경우에만 귀환 선택을 알린다. */
export function returnLane({ view, trail }: Pick<MapProps, 'view' | 'trail'>) {
  if (view.rules < 36 || (!view.court && !(view.hall === 'doors' && view.relicCollected))) return;
  const entry = trail?.find(p => p.depth === view.currentFloor);
  if (!entry || Math.abs(view.player.pos.y - entry.y) > 7) return;
  const gate = view.court ? (view.player.pos.x < entry.x ? -12 : 12) : -9;
  const x = entry.x + gate;
  if ((view.player.pos.x - x) * gate <= 0) return;
  const crossing = trail?.find(p => p.depth === view.currentFloor && p.x === x && Math.abs(p.y - entry.y) <= 5);
  if (!crossing || ![-1, 0, 1].every(dx => view.tiles[crossing.y + 1]?.[x + dx] === 'floor')) return;
  return (gate > 0 ? '서쪽' : '동쪽') + '으로 복귀 · 경비가 막으면 회랑 남쪽 줄로';
}

/** 정지 중 현재 층의 관찰과 발자취만 맞춰 본다. 원경 지형과 적·보물의 내부 위치는 사용하지 않는다. */
function Survey({ view, trail, facing, fieldSigns }: MapProps) {
  const { x, y } = view.player.pos;
  const visited = trail?.filter(p => p.depth === view.currentFloor) ?? [];
  const entry = visited[0];
  const bearing = entryBearing({ view, trail, fieldSigns });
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
  const prizes = view.loot.flatMap(({ pos, prize }) => prize ? [{ pos, prize }] : []);
  const nextToPrize = prizes.some(({ pos }) => Math.hypot(pos.x - x, pos.y - y) <= 1.5);
  const retreat = returnLane({ view, trail });
  return <div className="survey-detail">
    <figure>
      <svg viewBox={`${left - 2} ${top - 2} ${right - left + 5} ${bottom - top + 5}`} role="img"
        aria-label={`북쪽이 위인 전장 지도 · 현재 ${x}, ${y} · 방문 ${visited.length || 1}칸`}>
        {Array.from(paths, ([color, d]) => <path key={color} fill={color} d={d}/>)}
        <g stroke="#171320" strokeWidth=".15">
          {entry && !fieldSigns && <circle cx={entry.x + .5} cy={entry.y + .5} r=".72" fill="white"/>}
          {exits.map(p => <rect key={p.x + ',' + p.y} x={p.x - .25} y={p.y - .25} width="1.5" height="1.5" fill="#b7fc83"/>)}
          {entry && fieldSigns && <EntryMark {...entry}/>}
          {[...view.encounters, ...(objective ? [objective] : [])].map(p =>
            <path key={p.x + ',' + p.y} transform={`translate(${p.x + .5} ${p.y + .5})`} d="M0 -1L.86 0 0 1-.86 0Z" fill="#ffad74"/>)}
          {prizes.map(({ pos, prize }) => <path key={prize.id} transform={`translate(${pos.x + .5} ${pos.y + .5}) scale(${nextToPrize ? .54 : 1})`}
            d="M0 -.93L.24 -.25 .87 0 .24 .25 0 .93-.24 .25-.87 0-.24-.25Z"
            fill={prize.kind === 'weapon' ? '#ffba47' : '#83e4ff'}/>)}
          <path transform={`translate(${x + .5} ${y + .5}) rotate(${45 * facing}) scale(${nextToPrize ? .48 : 1})`} d="M0 -1.3L.8 .85 0 .5-.8 .85Z" fill="#ffe45d"/>
        </g>
      </svg>
      <figcaption>
        <span>↑ 북쪽</span><span>▲ 현재</span><span>{fieldSigns ? '흰 문' : '●'} 입구</span>
        <span>◆ 목표·장치</span><span>■ 계단</span><span>청록색 발자취</span>
      </figcaption>
      {bearing && <p>{bearing.label} · 직선 약 {bearing.distance}칸</p>}
    </figure>
    <div>
      {retreat && <p>{retreat}</p>}
      {prizes.map(({ prize }) => <div key={prize.id} className="survey-prize">
        <b>✦ {prize.name} · 착용 시 변화</b>
        <Comparison view={view} item={prize}/>
      </div>)}
    </div>
  </div>;
}

export function FieldMap(props: MapProps) {
  const [open, setOpen] = useState(false);
  return <div className="survey">
    <button aria-expanded={open} onClick={() => setOpen(!open)}>전장 지도 {open ? '접기' : '보기'}</button>
    {open && <Survey {...props}/>}
  </div>;
}
