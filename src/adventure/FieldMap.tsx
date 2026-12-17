import { tr, label as localText } from '../i18n/presentation.ts';
import { MapViewport } from './MapViewport.tsx';
import type { Coord } from '../engine/types.ts';
import { keyName } from './options.ts';
import { useLayoutEffect, useRef, useState } from 'react';
import { Comparison } from './Pack.tsx';
import type { Hud } from './controller.ts';

type MapProps = Pick<Hud, 'view' | 'trail' | 'facing' | 'fieldSigns'>;

export const compass = [tr('북'), tr('북동'), tr('동'), tr('남동'), tr('남'), tr('남서'), tr('서'), tr('북서')];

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
    label: tr('입구 {0}쪽', compass[(angle + 8) % 8]), distance: Math.round(Math.hypot(dx, dy)) };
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
  return tr('{0}으로 복귀 · 경비가 막으면 회랑 남쪽 줄로', gate > 0 ? tr('서쪽') : tr('동쪽'));
}

/** 정지 중 현재 층의 관찰과 발자취만 맞춰 본다. 원경 지형과 적·보물의 내부 위치는 사용하지 않는다. */
function Survey({ view, trail, facing, fieldSigns, mark, destination }: MapProps & Pick<Hud, 'destination'> & {
  mark?: (point: Coord) => void;
}) {
  const { x, y } = view.player.pos;
  const visited = trail?.filter(p => p.depth === view.currentFloor) ?? [];
  const entry = visited[0] ?? (!trail && fieldSigns ? view.player.pos : undefined);
  const atEntry = entry?.x === x && entry.y === y;
  const bearing = entryBearing({ view, trail, fieldSigns });
  let left = x, top = y, right = x, bottom = y;
  const paths = new Map<string, string>();
  const paint = (x: number, y: number, color: string) => {
    paths.set(color, (paths.get(color) ?? '') + 'M' + x + ' ' + y + 'h1v1h-1Z');
  };
  const exits = [];
  let visible = '';
  for (const [j, row] of view.tiles.entries()) {
    for (const [i, tile] of row.entries()) {
      if (tile === 'unknown') continue;
      left = Math.min(left, i);
      right = Math.max(right, i);
      top = Math.min(top, j);
      bottom = Math.max(bottom, j);
      if (view.visible[j]?.[i]) visible += 'M' + i + ' ' + j + 'h1v1h-1Z';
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
      <MapViewport bounds={{ left, top, right, bottom }} player={view.player.pos} mark={mark}
        label={tr('북쪽이 위인 전장 지도 · 현재 {0}, {1} · 방문 {2}칸', x, y, visited.length || 1)}>
        {Array.from(paths, ([color, d]) => <path key={color} fill={color} d={d}/>)}
        <path d={visible} fill="#fff5cc" fillOpacity=".17" stroke="#fff2cb" strokeOpacity=".45" strokeWidth=".045"/>
        <g stroke="#171320" strokeWidth=".15">
          {entry && !fieldSigns && <circle cx={entry.x + .5} cy={entry.y + .5} r=".72" fill="white"/>}
          {exits.map(p => <rect key={p.x + ',' + p.y} x={p.x - .25} y={p.y - .25} width="1.5" height="1.5" fill="#b7fc83"/>)}
          {entry && fieldSigns && <g transform={atEntry ? 'translate(-1.1 0)' : undefined}><EntryMark {...entry}/></g>}
          {[...view.encounters, ...(objective ? [objective] : [])].map(p =>
            <path key={p.x + ',' + p.y} transform={`translate(${p.x + .5} ${p.y + .5})`} d="M0 -1L.86 0 0 1-.86 0Z" fill="#ffad74"/>)}
          {prizes.map(({ pos, prize }) => <path key={prize.id} transform={`translate(${pos.x + .5} ${pos.y + .5}) scale(${nextToPrize ? .54 : 1})`}
            d="M0 -.93L.24 -.25 .87 0 .24 .25 0 .93-.24 .25-.87 0-.24-.25Z"
            fill={prize.kind === 'weapon' ? '#ffba47' : '#83e4ff'}/>)}
          {destination && <Destination point={destination}/>}
          <path transform={`translate(${view.position.x + .5} ${view.position.y + .5}) rotate(${view.gaze ? view.gaze.yaw * 180 / Math.PI : 45 * facing}) scale(${nextToPrize ? .48 : atEntry ? .7 : 1})`} d="M0 -1.3L.8 .85 0 .5-.8 .85Z" fill="#ffe45d"/>
        </g>
      </MapViewport>
      <figcaption>
        <span>{tr('↑ 북쪽')}</span><span>{tr('▲ 현재')}{atEntry && ' ' + tr('· 입구에 있음')}</span><span>{fieldSigns ? tr('흰 문') : '●'} {tr('입구')}</span>
        <span>{tr('◆ 목표·장치')}</span><span>{tr('■ 출구·계단')}</span><span>{tr('✦ 희귀 장비')}</span><span>{tr('밝은 격자 · 현재 시야')}</span><span>{tr('청록색 발자취')}</span>
      </figcaption>
      {bearing && <p>{localText(bearing.label)} {tr('· 직선 약')} {tr('{0}칸', bearing.distance)}</p>}
    </figure>
    <div>
      {retreat && <p>{retreat}</p>}
      {prizes.map(({ prize }) => <div key={prize.id} className="survey-prize">
        <b>✦ {localText(prize.name)} {tr('· 착용 시 변화')}</b>
        <Comparison view={view} item={prize}/>
      </div>)}
    </div>
  </div>;
}

export function FieldMap(props: MapProps & Pick<Hud, 'destination'>) {
  const [open, setOpen] = useState(false);
  return <div className="survey">
    <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? tr('전장 지도 접기') : tr('전장 지도 보기')}</button>
    {open && <Survey {...props}/>}
  </div>;
}

/** 가장자리에서는 입구의 흰 문 바깥에 분홍 꺾쇠를 그려 같은 방향도 구분한다. */
export function Destination({ point, origin }: { point: Coord; origin?: Coord }) {
  if (origin) {
    const dx = point.x - origin.x, dy = point.y - origin.y;
    const span = Math.max(Math.abs(dx), Math.abs(dy));
    if (span > 6) return <path transform={`translate(${origin.x + .5 + 6.36 * dx / span} ${origin.y + .5 + 6.36 * dy / span}) rotate(${Math.atan2(dx, -dy) * 180 / Math.PI})`}
      d="M-.78 .55L0 0 .78 .55" fill="none" stroke="#ff7ed9" strokeWidth=".28"/>;
  }
  return <g transform={`translate(${point.x + .5} ${point.y + .5})`} stroke="#301529" strokeWidth=".08" fill="#ff7ed9">
    <circle r=".8" fill="none" stroke="#ff7ed9" strokeWidth=".17"/>
    <path d="M-.12 -.65V-2L1 -1.6 .12 -1.28V-.65Z"/>
  </g>;
}

export function Atlas(props: Hud & { close: () => void; mark: (point?: Coord) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const { view, destination, mark, close } = props;
  return <dialog ref={ref} className="atlas" aria-label={tr('큰 전장 지도')} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="atlas-bar">
      <b>{localText(view.zoneName)} {tr('· 시간 정지')}</b>
      <span role="status">{destination ? tr('⚑ 목적지 {0}, {1} · 약 {2}칸', destination.x, destination.y, Math.round(Math.hypot(
        destination.x - view.position.x, destination.y - view.position.y))) : tr('발견한 칸을 눌러 목적지 지정')}</span>
      <button disabled={!destination} onClick={() => mark()}>{tr('핀 해제')}</button>
      <button onClick={close}>{keyName(props.settings, 'KeyM')} {tr('닫기')}</button>
    </div>
    <Survey {...props}/>
    <small>{tr('휠 확대·축소　드래그 이동　지도에서 방향키로 선택 후 Enter　같은 칸을 다시 누르면 해제')}</small>
  </dialog>;
}
