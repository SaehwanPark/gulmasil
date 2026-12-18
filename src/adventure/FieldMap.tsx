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
  const entry = trail?.find(/** 현재 층에 처음 남은 발자취를 입구 방위의 기준으로 삼는다. */ p => p.depth === view.currentFloor);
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
  const entry = trail?.find(/** 귀환 방향을 계산할 때 이번 층의 진입 지점을 찾는다. */ p => p.depth === view.currentFloor);
  if (!entry || Math.abs(view.player.pos.y - entry.y) > 7) return;
  const gate = view.court ? (view.player.pos.x < entry.x ? -12 : 12) : -9;
  const x = entry.x + gate;
  if ((view.player.pos.x - x) * gate <= 0) return;
  const crossing = trail?.find(
    /** 입구 근처 회랑을 직접 건넌 흔적이 있는지 확인한다. */
    p => p.depth === view.currentFloor && p.x === x && Math.abs(p.y - entry.y) <= 5);
  if (!crossing || ![-1, 0, 1].every(
    /** 남쪽 이웃 세 칸이 모두 바닥으로 알려진 경우에만 우회를 제안한다. */
    dx => view.tiles[crossing.y + 1]?.[x + dx] === 'floor')) return;
  return tr('{0}으로 복귀 · 경비가 막으면 회랑 남쪽 줄로', gate > 0 ? tr('서쪽') : tr('동쪽'));
}

/** 현재 목격과 마지막으로 확인한 위치를 서로 다른 지도 기호로 그린다. */
export function EnemyMarks({ sightings }: Pick<Hud, 'sightings'>) {
  return <>{sightings.map(/** 현재 보일 때만 반응을 색으로 나타내며 과거 위치는 흐려지는 테두리로 남긴다. */ mark => {
    const reaction = mark.current ? mark.reaction : undefined;
    const chase = reaction === '추격';
    const high = reaction === '고도 경계';
    const alert = reaction === '의심' ? '#ffdf79' : high ? '#ff7231' : '#ffb446';
    return <circle key={mark.id} cx={mark.pos.x + .5} cy={mark.pos.y + .5} r={chase || high ? .45 : .36}
      data-sighting={mark.current ? 'current' : 'memory'} opacity={mark.current ? 1 : mark.opacity}
      fill={!mark.current ? 'none' : chase ? '#ff403e' : reaction ? alert : '#fa806f'}
      stroke={!mark.current ? '#ffba9c' : chase ? '#fff6ce' : high ? '#ffe576' : reaction ? '#562400' : '#281524'}
      strokeWidth={reaction ? .16 : .12} strokeDasharray={reaction && !chase ? high ? '.6 .1' : '.31 .16' : undefined}>
      <title>{mark.current ? localText(reaction) ?? tr('목격') : tr('마지막 목격')}</title>
    </circle>;
  })}</>;
}

/** 정지 중 현재 층의 관찰과 발자취만 맞춰 본다. 원경 지형과 적·보물의 내부 위치는 사용하지 않는다. */
function Survey({ view, trail, facing, fieldSigns, sightings, mark, destination }: MapProps & Pick<Hud, 'destination' | 'sightings'> & {
  mark?: (point: Coord) => void;
}) {
  const { x, y } = view.player.pos;
  const visited = trail?.filter(/** 전장 조사에 쓸 발자취를 현재 층으로 한정한다. */ p => p.depth === view.currentFloor) ?? [];
  const entry = visited[0] ?? (!trail && fieldSigns ? view.player.pos : undefined);
  const atEntry = entry?.x === x && entry.y === y;
  const bearing = entryBearing({ view, trail, fieldSigns });
  let left = x, top = y, right = x, bottom = y;
  const paths = new Map<string, string>();
  /** 색이 같은 격자의 SVG 경로를 모아 한 번에 그릴 수 있게 한다. */
  const paint = (x: number, y: number, color: string) => {
    paths.set(color, (paths.get(color) ?? '') + 'M' + x + ' ' + y + 'h1v1h-1Z');
  };
  const exits = [];
  let ledges = '';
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
      if (view.campaignCombat && level > 0 && tile !== 'wall') {
        // 두 칸 모두 확인한 높은 턱의 위쪽에만 금빛 선을 긋는다. 계단의 한 단은 제외한다.
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
          const next = view.ground?.[j + dy]?.[i + dx];
          if (!next || level - next.level <= .25 || view.tiles[j + dy]?.[i + dx] === 'wall') continue;
          ledges += 'M' + (i + (dx + 1 + dy) / 2) + ' ' + (j + (dy + 1 - dx) / 2) + 'l' + (-dy) + ' ' + dx;
        }
      }
      if (tile.startsWith('stairs')) exits.push({ x: i, y: j });
    }
  }
  for (const p of visited) paint(p.x, p.y, '#65d9d0');
  const objective = view.visibleRelicPos;
  const prizes = view.loot.flatMap(
    /** 명시적으로 공개한 장비와 그 위치만 지도 비교에 남긴다. */
    ({ pos, prize }) => prize ? [{ pos, prize }] : []);
  const nextToPrize = prizes.some(
    /** 희귀 장비와 1.5칸 이내로 가까우면 마커가 서로 가리지 않게 줄인다. */
    ({ pos }) => Math.hypot(pos.x - x, pos.y - y) <= 1.5);
  const retreat = returnLane({ view, trail });
  return <div className="survey-detail">
    <figure>
      <MapViewport bounds={{ left, top, right, bottom }} player={view.player.pos} mark={mark}
        label={tr('북쪽이 위인 전장 지도 · 현재 {0}, {1} · 방문 {2}칸', x, y, visited.length || 1)}>
        {Array.from(paths,
          /** 같은 표시색의 타일을 하나의 경로로 출력한다. */
          ([color, d]) => <path key={color} fill={color} d={d}/>)}
        <path d={visible} fill="#fff5cc" fillOpacity=".17" stroke="#fff2cb" strokeOpacity=".45" strokeWidth=".045"/>
        {ledges && <path d={ledges} fill="none" stroke="#ffdc82" strokeWidth=".21"/>}
        <g stroke="#171320" strokeWidth=".15">
          {entry && !fieldSigns && <circle cx={entry.x + .5} cy={entry.y + .5} r=".72" fill="white"/>}
          {exits.map(
            /** 발견한 계단과 출구를 사각형으로 표시한다. */
            p => <rect key={p.x + ',' + p.y} x={p.x - .25} y={p.y - .25} width="1.5" height="1.5" fill="#b7fc83"/>)}
          {entry && fieldSigns && <g transform={atEntry ? 'translate(-1.1 0)' : undefined}><EntryMark {...entry}/></g>}
          {[...view.encounters, ...(objective ? [objective] : [])].map(/** 공개된 조우와 유물 위치에 같은 목표 기호를 놓는다. */ p =>
            <path key={p.x + ',' + p.y} transform={`translate(${p.x + .5} ${p.y + .5})`} d="M0 -1L.86 0 0 1-.86 0Z" fill="#ffad74"/>)}
          {view.visiblePortals.map(
            /** 목적지가 공개된 관문만 그린다. 막힌 관문에는 빗장을 더한다. */
            portal => {
              const locked = view.gateSealed || portal.bossLocked || (portal.requiredSealCount ?? 0) > view.collectedSeals.length;
              return <g key={portal.id} transform={`translate(${portal.pos.x + .5} ${portal.pos.y + .5}) scale(.64)`}>
                <title>{localText(portal.label)}</title>
                <path d="M-.65 .68V-.25a.65 .65 0 0 1 1.3 0V.68Z" fill={locked ? '#ff7354' : portal.conquered ? '#ffd36c' : '#66ffdf'}/>
                {locked && <path d="M-.82 0H.82" strokeWidth=".3"/>}
              </g>;
            })}
          {view.shop && <rect x={view.shop.x} y={view.shop.y} width="1" height="1" fill="#ffd36c"/>}
          {view.forge && <text x={view.forge.x} y={view.forge.y + 1} fontSize="1.5" fill="#ff9056">⚒</text>}
          {view.loot.map(/** 공개된 일반 보상은 희귀 장비 별과 달리 작은 흰 점으로 구분한다. */
            ({ pos, prize }, index) => !prize && <circle key={index} cx={pos.x + .5} cy={pos.y + .5} r=".33" fill="white"/>)}
          {fieldSigns && <EnemyMarks sightings={sightings}/>}
          {prizes.map(
            /** 드러난 장비의 종류에 맞춰 별 표시의 색을 고른다. */
            ({ pos, prize }) => <path key={prize.id} transform={`translate(${pos.x + .5} ${pos.y + .5}) scale(${nextToPrize ? .54 : 1})`}
            d="M0 -.93L.24 -.25 .87 0 .24 .25 0 .93-.24 .25-.87 0-.24-.25Z"
            fill={prize.kind === 'weapon' ? '#ffba47' : '#83e4ff'}/>)}
          {destination && <Destination point={destination}/>}
          <path transform={`translate(${view.position.x + .5} ${view.position.y + .5}) rotate(${view.gaze ? view.gaze.yaw * 180 / Math.PI : 45 * facing}) scale(${nextToPrize ? .48 : atEntry ? .7 : 1})`} d="M0 -1.3L.8 .85 0 .5-.8 .85Z" fill="#ffe45d"/>
        </g>
      </MapViewport>
      <figcaption>
        <span>{tr('↑ 북쪽')}</span><span>{tr('▲ 현재')}{atEntry && ' ' + tr('· 입구에 있음')}</span><span>{fieldSigns ? tr('흰 문') : '●'} {tr('입구')}</span>
        {view.visiblePortals.length > 0 && <span>{tr('청록 문 · 관문 / 빗장 · 잠김')}</span>}
        {(view.shop || view.forge) && <span>{tr('금색 칸 · 상점 / ⚒ 대장간')}</span>}
        {sightings.length > 0 && <span>{tr('● 목격 / ○ 마지막 목격')}</span>}
        {ledges && <span>{tr('금색 선 · 높은 턱')}</span>}
        <span>{tr('◆ 목표·장치')}</span><span>{tr('■ 출구·계단')}</span><span>{tr('✦ 희귀 장비')}</span><span>{tr('밝은 격자 · 현재 시야')}</span><span>{tr('청록색 발자취')}</span>
      </figcaption>
      {bearing && <p>{localText(bearing.label)} {tr('· 직선 약')} {tr('{0}칸', bearing.distance)}</p>}
    </figure>
    <div>
      {retreat && <p>{retreat}</p>}
      {prizes.map(
        /** 지도에 표시한 장비의 이름과 교체 시 변화를 함께 보여 준다. */
        ({ prize }) => <div key={prize.id} className="survey-prize">
        <b>✦ {localText(prize.name)} {tr('· 착용 시 변화')}</b>
        <Comparison view={view} item={prize}/>
      </div>)}
    </div>
  </div>;
}

/** 정지 화면에서 현재 전장의 탐색 지도를 접거나 펼쳐 본다. */
export function FieldMap(props: MapProps & Pick<Hud, 'destination' | 'sightings'>) {
  const [open, setOpen] = useState(false);
  return <div className="survey">
    <button aria-expanded={open} onClick={
      /** 접힘 상태만 바꾸고 같은 관찰을 유지한다. */
      () => setOpen(!open)}>{open ? tr('전장 지도 접기') : tr('전장 지도 보기')}</button>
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

/** 정지한 전장을 목적지 지정이 가능한 모달 지도로 보여 주고 닫기는 컨트롤러에 맡긴다. */
export function Atlas(props: Hud & { close: () => void; mark: (point?: Coord) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(/** 첫 표시 전에 대화상자를 모달로 열어 배경 입력을 제한한다. */ () => {
    const dialog = ref.current;
    dialog?.showModal();
    return /** 지도 해제 시 열었던 모달을 닫는다. */ () => dialog?.close();
  }, []);
  const { view, destination, mark, close } = props;
  const gate = destination && view.visiblePortals.find(
    /** 키보드로도 핀을 꽂은 관문의 공개 이름을 읽을 수 있다. */
    p => p.pos.x === destination.x && p.pos.y === destination.y);
  return <dialog ref={ref} className="atlas" aria-label={tr('큰 전장 지도')} onCancel={
    /** 브라우저의 취소를 지도 닫기 명령으로 넘겨 원래 정지 상태를 복원한다. */
    event => { event.preventDefault(); close(); }}>
    <div className="atlas-bar">
      <b>{localText(view.zoneName)} {tr('· 시간 정지')}</b>
      <span role="status">{destination ? tr('⚑ 목적지 {0}, {1} · 약 {2}칸', destination.x, destination.y, Math.round(Math.hypot(
        destination.x - view.position.x, destination.y - view.position.y))) : tr('발견한 칸을 눌러 목적지 지정')}{gate && ' · ' + localText(gate.label)}</span>
      <button disabled={!destination} onClick={
        /** 좌표 없이 표시 요청을 보내 현재 핀을 지운다. */
        () => mark()}>{tr('핀 해제')}</button>
      <button onClick={close}>{keyName(props.settings, 'KeyM')} {tr('닫기')}</button>
    </div>
    <Survey {...props}/>
    <small>{tr('휠 확대·축소　드래그 이동　지도에서 방향키로 선택 후 Enter　같은 칸을 다시 누르면 해제')}</small>
  </dialog>;
}
