import { expanded } from '../application/fieldShape.ts';
import { ledgeHint } from './guidance.ts';
import { Atlas, Destination, compass, EntryMark, entryBearing, FieldMap, returnLane } from './FieldMap.tsx';
import { QuickBar } from './QuickBar.tsx';
import { interaction } from './interaction.ts';
import { practiceStage } from '../content/stroll.ts';
import { MAX_INVENTORY_SIZE } from '../engine/index.ts';
import { Settings } from './Settings.tsx';
import { keyName, labels, type Action } from './options.ts';
import { decodeAdventure } from '../application/adventureSave.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import { adventureSlot } from '../platform/adventureStorage.ts';
import type { Launch } from '../application/launch.ts';
import { useEffect, useRef, useState } from 'react';
import { connect, type Hud } from './controller.ts';
import { Casting } from './Casting.tsx';
import { Boss, ThreatHud, Warning } from './ThreatHud.tsx';
import { markedEnemies } from './sightings.ts';
import { dangerTiles, relativeArrow } from './threats.ts';
import { Encounter, Pack } from './Pack.tsx';
import { Lab } from './Lab.tsx';
import './adventure.css';

function objective(view: Hud['view'], formations: boolean) {
  if (view.hall === 'heart') return view.gateSealed ? '심연의 수호자 처치'
    : view.relicCollected ? '마력원을 들고 남쪽 입구로 탈출' : '북쪽 마력원 회수';
  if (view.hall === 'fort') {
    if (!view.relicCollected) return '양쪽 장치 켜기 · ' + view.switches + '/2';
    return formations ? '양쪽 길 확장 · 중앙 계단으로 남문 통과' : '중앙 계단으로 올라 남쪽 문 통과';
  }
  if (formations && !view.gateSealed) {
    if (view.hall === 'shrine') return '북문 열림 · 서쪽 무기 또는 동쪽 회복약';
    if (view.hall === 'gallery') return '북문 열림 · 동쪽 방어구 또는 서쪽 회복약';
  }
  if (view.hall === 'shrine' || view.hall === 'gallery') return view.gateSealed
    ? view.hall === 'shrine' ? '성소 수호자 처치' : '급강하를 피하고 망령 처치' : '열린 북쪽 길로 이동';
  if (view.hall === 'doors' && view.relicCollected && expanded(view.hall, view.rules)) return '북문 개방 · 남쪽 입구 양옆의 지름길도 열림';
  if (view.hall && view.relicCollected) return '중앙문 열림 · 북쪽으로 이동';
  if (view.hall === 'prison') return '세 감방 중 두 곳의 빗장 풀기 · ' + view.switches + '/2';
  if (view.hall === 'mine') return '서쪽 손잡이 또는 중앙 결정으로 운반로 열기';
  if (view.hall === 'doors') return '중앙 봉인 해제 · 서쪽 곁방에 보급';
  if (view.street === 'bridge') return view.relicCollected ? '도개교를 건너 북쪽으로 탈출' : '북쪽 도개교 손잡이 찾기 · 서쪽 우회 가능';
  if (view.street === 'market' && formations) {
    return view.relicCollected ? '경사로나 양옆 골목으로 남쪽 문 복귀' : '중앙 경사로나 양옆 골목을 지나 북쪽 인장 찾기';
  }
  if (view.street === 'market') return view.relicCollected ? '남쪽 상단 문으로 복귀' : '지붕 또는 양옆 골목을 지나 북쪽 인장 찾기';
  if (view.court && view.relicCollected) return '북문 개방 · 중앙 계단과 측면 통로 열림 · 북문에서 탈출';
  if (view.court && view.relicHere) return '종을 울려 북문 열기';
  if (view.court) return '동쪽 계단 또는 서쪽 회랑으로 종탑 찾기 · 북문 잠김';
  if (view.gateSealed) return '구역 보스를 쓰러뜨려 관문 열기';
  if (view.journal && view.visitedNodeIds.length === 1) return '북쪽 가도 · 왼쪽 숲 · 오른쪽 구릉';
  if (view.journal && view.sealPending) return '수호자를 처치해 봉인 풀기 · 남쪽으로 퇴각 가능';
  if (view.journal && !view.isExitNode) return view.collectedSeals.length
    ? '북부 산맥 → 요새 또는 산길 돌파 → 영주 처치 후 탈출' : '은광 · 왕실 납골당 · 폐성채 중 한 곳의 봉인 풀기';
  if (view.sealPending) return '군주를 쓰러뜨리고 인장 획득 · 관문으로 퇴각 가능';
  if (view.isExitNode) return '탈출 계단 찾기';
  if (view.isHub) return '가방에서 성채 관문 선택';
  if (view.currentNodeId) return '관문 찾기 · 가방에서 발견한 경로 확인';
  if (view.currentFloor < view.totalFloors) return '아래층 계단 찾기';
  if (view.relicRequired && !view.relicCollected) return view.relicName + ' 찾기';
  return '탈출 계단 찾기';
}

function Awareness({ view, facing, fieldSigns, sightings }: Pick<Hud, 'view' | 'facing' | 'fieldSigns' | 'sightings'>) {
  const distance = (pos: { x: number; y: number }) => Math.hypot(pos.x - view.position.x, pos.y - view.position.y);
  // 가까운 경계 표식이 이미 시작된 추격을 가리지 않게 한다.
  const alerts = markedEnemies(view, fieldSigns ? sightings : undefined).filter(enemy => enemy.reaction).sort((a, b) =>
    Number(b.reaction === '추격') - Number(a.reaction === '추격') || distance(a.pos) - distance(b.pos));
  const alert = alerts[0];
  if (!alert) return null;
  const counts = new Map<string, number>();
  for (const { reaction } of alerts) {
    if (reaction) counts.set(reaction, (counts.get(reaction) ?? 0) + 1);
  }
  const summary = alerts.length === 1 ? alert.reaction : Array.from(counts, ([label, n]) => label + ' ' + n + '명').join(' · ');
  return <small className="awareness">
    {relativeArrow(view.position, alert.pos, facing)} {alert.name} · {summary}
  </small>;
}

function EnemyMarks({ sightings }: Pick<Hud, 'sightings'>) {
  return <>{sightings.map(mark => {
    const reaction = mark.current ? mark.reaction : undefined;
    const chase = reaction === '추격';
    const high = reaction === '고도 경계';
    const alert = reaction === '의심' ? '#ffdf79' : high ? '#ff7231' : '#ffb446';
    return <circle key={mark.id} cx={mark.pos.x + .5} cy={mark.pos.y + .5} r={chase || high ? .45 : .36}
      data-sighting={mark.current ? 'current' : 'memory'} opacity={mark.current ? 1 : mark.opacity}
      fill={!mark.current ? 'none' : chase ? '#ff403e' : reaction ? alert : '#fa806f'}
      stroke={!mark.current ? '#ffba9c' : chase ? '#fff6ce' : high ? '#ffe576' : reaction ? '#562400' : '#281524'}
      strokeWidth={reaction ? .16 : .12} strokeDasharray={reaction && !chase ? high ? '.6 .1' : '.31 .16' : undefined}>
      <title>{mark.current ? reaction ?? '목격' : '마지막 목격'}</title>
    </circle>;
  })}</>;
}

function MapPanel({ sightings, view, facing, trail, guide, aiming, settings, fixture, fieldSigns, destination }: Hud) {
  const { x, y } = view.player.pos;
  const visited = new Set(trail?.filter(p => p.depth === view.currentFloor).map(p => p.x + ',' + p.y));
  visited.add(x + ',' + y);
  const known = (p: { x: number; y: number }) => visited.has(Math.round(p.x) + ',' + Math.round(p.y));
  const hint = aiming ? undefined : guide;
  const entry = entryBearing({ view, trail, fieldSigns });
  const label = `지도 ${x}, ${y} · ${compass[facing]}쪽` + (entry ? ' · ' + entry.label : '') +
    (destination ? ' · 목적지 ' + destination.x + ', ' + destination.y : '');
  const rare = view.loot.find(item => item.rarity === 'rare');
  const angle = hint?.step ? Math.atan2(hint.step.x - x, y - hint.step.y) * 180 / Math.PI : 0;
  return <div className="mini">
    <svg viewBox={`${x - 6} ${y - 6} 13 13`} role="img" aria-label={label}>
      {view.tiles.slice(Math.max(0, y - 6), y + 7).map((row, dy) =>
        row.slice(Math.max(0, x - 6), x + 7).map((tile, dx) => {
          const i = Math.max(0, x - 6) + dx, j = Math.max(0, y - 6) + dy;
          if (tile === 'unknown' || !known({ x: i, y: j })) return null;
          const fill = tile === 'wall' ? '#46404b' : tile.startsWith('stairs') ? '#62e6df' : tile === 'floor' ? '#ab9779' : '#e87c35';
          return <rect key={i} x={i} y={j} width=".96" height=".96" fill={fill} opacity={view.visible[j]?.[i] ? 1 : 0.48}/>;
        }))}
      {view.visiblePortals.filter(p => !view.campaign || known(p.pos)).map(({id, pos, conquered, bossLocked, requiredSealCount}) => <path key={id} transform={`translate(${pos.x} ${pos.y})`}
        d="M.5 0L1 .5 .5 1 0 .5Z" fill={view.gateSealed || bossLocked || (requiredSealCount ?? 0) > view.collectedSeals.length ? '#ff7354' : conquered ? '#ffd36c' : '#66ffdf'} stroke="#134043" strokeWidth=".1"/>)}
      {view.forge && <text x={view.forge.x} y={view.forge.y + .9} fontSize="1" fill="#ff9056">⚒</text>}
      {view.encounters.filter(known).map(({x, y}) => <rect key={x + ':' + y} x={x + .2} y={y + .2} width=".6" height=".6" fill="#cf8fff"/>)}
      {view.visibleRelicPos && known(view.visibleRelicPos) && <text x={view.visibleRelicPos.x} y={view.visibleRelicPos.y + .9} fontSize="1" fill="#fff493">★</text>}
      {view.shop && known(view.shop) && <rect x={view.shop.x + .15} y={view.shop.y + .15} width=".7" height=".7" fill="#ffd36c"/>}
      {view.loot.filter(item => known(item.pos)).map(({pos}, index) => <circle key={index} cx={pos.x + .5} cy={pos.y + .5} r=".21" fill="white"/>)}
      {entry && <EntryMark {...entry}/>}
      {destination && <Destination point={destination} origin={{ x, y }}/> }
      {dangerTiles(view).filter(known).map(({x, y}) => <path key={x + ',' + y} d={`M${x} ${y}l1 1m-1 0l1 -1`} stroke="#ff5b45" strokeWidth=".21"/>)}
      {fieldSigns ? <EnemyMarks sightings={sightings}/> : view.visibleEnemies.filter(e => known(e.pos)).map(e => <circle key={e.id} cx={e.pos.x + 0.5} cy={e.pos.y + 0.5} r=".38" fill="#ff4331"/>)}
      {hint?.step && <path transform={`translate(${x + .5} ${y + .5}) rotate(${angle})`}
        d="M-.85 -1.95L0 -2.7 .85 -1.95 .85 -1.45 0 -2.05 -.85 -1.45Z" fill="#7ffff4" stroke="#10282f" strokeWidth=".13"/>}
      <path transform={`translate(${view.position.x + 0.5} ${view.position.y + 0.5}) rotate(${45 * facing})`} d="M0 -.83 L.58 .6 L0 .3 L-.58 .6Z" fill="#ffed92" stroke="#211524" strokeWidth=".12"/>
    </svg>
    {view.sneakHeld && <small className="sneaking">{view.sneaking ? '잠행 중' : '잠행 중단'}</small>}
    <Awareness view={view} facing={facing} fieldSigns={fieldSigns} sightings={sightings}/>
    {!aiming && rare && <small className="prize" data-kind={rare.kind}>
      {relativeArrow(view.position, rare.pos, facing)} 희귀 {rare.kind === 'weapon' ? '무기' : '방어구'} · 선택
      {rare.prize && <b>{rare.prize.name}</b>}
    </small>}
    {fixture && <small className="fixture">시각 실험 · 저장 제외</small>}
    {hint && <small>{hint.step ? compass[(Math.round(angle / 45) + 8) % 8] : keyName(settings, 'KeyI')} · {hint.label}</small>}
  </div>;
}

const controls = ['ArrowLeft', 'KeyA', 'KeyW', 'KeyS', 'KeyD', 'ArrowRight', 'KeyO', 'KeyR', 'KeyI', 'KeyK', 'KeyE', 'KeyF', 'KeyP'] as const;

export default function Adventure({ launch }: { launch: Launch }) {
  const query = new URLSearchParams(location.search);
  const training = query.get('resume') === 'practice';
  const resume = training || query.get('resume') === '1';
  const lab = !resume && query.get('lab') === '1';
  const [saved] = useState(() => {
    if (!resume) return;
    const slot = decodeAdventure(adventureSlot(training) ?? '', getBrowserContentPack());
    return Boolean(practiceStage(slot?.state.game.scenarioId)) === training ? slot : undefined;
  });
  const game = saved?.state.game;
  const scenario = game?.scenarioId ?? launch.scenarioId;
  const practice = practiceStage(scenario);
  const retry = game ? '?' + new URLSearchParams({ mode: 'adventure', hero: game.classId, scenario: game.scenarioId, seed: game.seed }) : location.search;
  const canvas = useRef<HTMLCanvasElement>(null);
  const driver = useRef<ReturnType<typeof connect> | null>(null);
  const [hud, setHud] = useState<Hud>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    if (!canvas.current.getContext('webgl2')) { setError(true); return; }
    const session = connect(canvas.current, setHud, launch, saved);
    driver.current = session;
    return () => { session.dispose(); driver.current = null; };
  }, [launch, saved]);
  if (resume && !saved) return <main className="crypt"><section role="alert">
    저장된 모험이 없거나 현재 규칙으로 읽을 수 없습니다. <a href="?">시작 화면</a>
  </section></main>;
  const key = (action: Action) => hud ? keyName(hud.settings, action) : '';
  const view = hud?.view;
  const player = view?.player;
  const goal = view && objective(view, view.rules >= 26 && (Boolean(practice) || scenario === 'hell_stroll'));
  const tip = view?.loot.some(item => item.prize) ? key('KeyP') + ' → 전장 지도에서 장비 비교' : hud && returnLane(hud);
  const prompt = view && interaction(view).label;
  const encounter = view?.encounterHere;
  const portal = view?.portalHere;
  const biome = view?.court ? '종탑의 중정' : view && {crypt: '납골당', fungal_cavern: '포자 동굴', obsidian_sanctum: '흑요석 성소'}[view.biome];
  return <main className="crypt">
    <canvas ref={canvas} tabIndex={hud?.paused ? -1 : 0} aria-label="납골당 시점"/>
    {error && <section>WebGL 2를 사용할 수 없습니다. <a href="?">시작 화면</a></section>}
    {hud && view && player && <>
      {hud.hurt > 0 && <div aria-hidden="true" className="wound" style={{ opacity: hud.hurt }}/>}
      <div className="vitals">
        <aside>
          <b>{view.className} Lv.{view.level}</b>　<span className="health">HP {player.hp} / {player.maxHp}</span>
          <div><div style={{ width: `${100 * player.hp / player.maxHp}%` }}/></div>
          <span>MP {player.mana}</span>　<em>ST {player.stamina}</em>
          <label className="experience">
            XP {player.experience.earned}/{player.experience.required} · {player.experience.remaining} XP 남음
            <progress aria-label="현재 레벨 경험치" value={player.experience.earned} max={player.experience.required}/>
          </label>
          <dl className="loadout">
            <dt>무기</dt><dd>{view.weapon?.name ?? '맨손'}</dd>
            <dt>{{ melee: '근접', ranged: '원거리', spell: '마법' }[view.combat.attackKind]} 공격</dt><dd>{view.combat.power}</dd>
            <dt>방어구</dt><dd>{view.armor?.name ?? '없음'}</dd>
            <dt>방어</dt><dd>{view.combat.defense}</dd>
          </dl>
          {player.statuses.length > 0 && <ul className="conditions" aria-label="상태 효과">
            {player.statuses.map(({ statusId, remainingTurns }) => {
              const status = getBrowserContentPack().statuses.get(statusId);
              const buff = status && status.defenseBonus > 0;
              return <li key={statusId} data-buff={buff}>
                {buff ? '↑ 강화' : '↓ 약화'} {status?.name ?? statusId} · {remainingTurns}틱
              </li>;
            })}
          </ul>}
        </aside>
        {hud.damage && <div className="incoming">{hud.damage}</div>}
        <ThreatHud {...hud}/>
      </div>
      <div className="location">
        <header className={view.visibleBoss ? "compact" : ""}>{view.currentNodeId || (view.street || view.court || view.hall) && view.zoneName ? view.zoneName : biome + '　' + view.currentFloor + '층'}
          {view.requiredSeals && ` · 인장 ${view.collectedSeals.length}/${view.requiredSeals}`} · {compass[hud.facing]}<br/>
          <small>{view.campaign?.weather && view.campaign.weather + ' · '}{(hud.timeMs / 1000).toFixed(1)} s
            {view.pulse && <><br/>{view.pulse.kind === 'wave' ? '지면 충격파 · 점프' : view.pulse.kind === 'flame' ? '높은 불기둥 · 옆으로' : '마력구 · 옆으로'}
              {view.pulse.arrives > hud.timeMs ? ` · 현재 줄까지 ${((view.pulse.arrives - hud.timeMs) / 1000).toFixed(1)} s` : ' · 통과 중'}</>}
            {view.grip === 'hanging' ? ' · 턱 잡음' : view.grip === 'pulling' ? ' · 올라가는 중'
              : view.verticalSpeed !== undefined && (view.verticalSpeed > 0 ? ' · 상승' : ' · 낙하')}</small>
        </header>
        <Boss {...hud}/>
      </div>
      <MapPanel {...hud}/>
      {!hud.paused && (hud.focus || hud.phase) && <div className={view.visibleBoss && !hud.focus ? "reticle-info under" : "reticle-info"}>
        {hud.phase && hud.focus && <div className="combat-target">{hud.focus}</div>}
        <div className="aim">{hud.phase || hud.focus}</div>
        {hud.progress !== undefined && <progress aria-label="공격 진행" value={hud.progress} max={1}/>}
      </div>}
      <strong aria-hidden="true" className={hud.flash ? "hit" : ""}>＋</strong>
      {lab && driver.current ? <Lab hud={hud} driver={driver.current}/> : (view.lootChoice || view.pendingBossReward || hud.packOpen) && driver.current
        ? <Pack key={view.lootChoice?.id ?? String(hud.packOpen)} hud={hud} driver={driver.current}/> : view.status !== 'playing' ? <section><h2>{practice && '연습 · '}{view.status === 'victory' ? '탈출 성공' : '탐험 종료'}</h2><p>{hud.note}</p><a href={retry}>{practice ? '다시 연습' : '다시 탐험'}</a>　<a href="?">시작 화면</a></section>
      : hud.aiming && driver.current ? <Casting hud={hud} driver={driver.current}/>
      : hud.paused ? <section className="pause" role="dialog" aria-modal="true" aria-label="탐험 정지">
        <b>G U L M A S I L · 3D 모험</b>
        <h1>{view.zoneName ?? biome}</h1>
        <Warning {...hud}/>
        {view.keep && view.portalHere && view.player.pos.y > view.keep.y &&
          <div>성소로 · 북쪽 능선은 노출, 서쪽 골짜기는 엄폐</div>}
        <p>{hud.note}</p>
        {prompt && (encounter || view.portalHere) && <p>{key('KeyE')} {prompt}</p>}
        {view.grip && <p>재개 직후 점프 키를 누르면 올라갑니다. 놓으면 떨어집니다.</p>}
        {hud.fieldSigns && <button onClick={() => driver.current?.command('KeyM')}>{key('KeyM')} 큰 지도</button>}
        {hud.atlasOpen && <Atlas {...hud} close={() => driver.current?.command('KeyM')}
          mark={point => driver.current?.markDestination(point)}/>}
        {expanded(view.court ? 'court' : view.street ?? view.hall, view.rules) && <FieldMap {...hud}/>}
        <dl className="shortcuts">
          {[
            [key('KeyW') + key('KeyA') + key('KeyS') + key('KeyD'), '이동'], ['방향키', '시점 조절'],
            [key('KeyF'), '근접 공격'], [key('KeyT'), '활 사격'],
            ['1~4', '물약 사용'], [key('KeyQ') + ' / ' + key('KeyG'), '좌 / 우클릭 기술'],
            [key('KeyZ') + key('KeyX') + key('KeyC') + key('KeyV'), '단축 기술'], ['Tab', '조준 중 지도'],
            [key('KeyE'), view.reforgeShards === null ? '장치 / 줍기 / 계단' : '장치 / 줍기 / 이동 / 대장간'], [key('KeyO'), '자동 탐색·줍기'],
            [key('KeyR'), '휴식'], [key('KeyP') + (view.jumpEnabled ? '' : ' / Space'), '정지'],
            ...(view.rules >= 29 ? [[hud.settings.sneak.replace(/^Key/, ''), '잠행']] : []),
            ...(view.jumpEnabled ? [[hud.settings.jump.replace(/^Key/, ''), '점프']] : []),
          ].map(([code, action]) => <div key={action}><dt>{code}</dt><dd>{action}</dd></div>)}
        </dl>
        <p>화면 클릭으로 마우스 잠금 · Esc로 해제</p>
        <p>{view.scenarioName} · {view.currentNodeId ? '방문 ' + view.visitedNodeIds.length + '곳' : view.currentFloor + '/' + view.totalFloors + '층'} · 시드 {view.seed}<br/>{goal}</p>
        {hud.timeMs > 0 && <div>{view.skills.map((skill, index) => skill.aoe &&
          <button key={skill.id} onClick={() => driver.current?.command('Skill' + (index + 1))}>{skill.name} 예약</button>)}</div>}
        <div className="pause-actions">
          <button onClick={() => driver.current?.command('KeyI')}>{key('KeyI')} 가방{view.currentNodeId && '·관문'}</button>
          <button onClick={() => driver.current?.command('KeyK')}>{key('KeyK')} 기술</button>
          {view.rules >= 10 && <label>
            <input type="checkbox" checked={!view.unlimitedInventory} disabled={view.inventory.length > MAX_INVENTORY_SIZE}
              onChange={event => driver.current?.limitBag(event.target.checked)}/>
            가방 {MAX_INVENTORY_SIZE}칸 제한{view.inventory.length > MAX_INVENTORY_SIZE && ' · 물건을 먼저 줄이세요'}
          </label>}
          <Settings fieldSigns={hud.fieldSigns} directional={hud.fieldSigns && view.rules >= 37} jump={Boolean(view.jumpEnabled)} sneak={view.rules >= 29} initial={hud.settings} apply={value => driver.current?.configure(value)}/>
          {!hud.fixture && <button onClick={() => driver.current?.save()}>{practice ? '연습 저장' : '모험 저장'}</button>}
          <button autoFocus onClick={() => driver.current?.command('KeyP')}>탐험 {hud.timeMs ? '계속' : '시작'}</button>
          {(hud.timeMs === 0 || hud.saved) && <a href="?">시작 화면</a>}
        </div>
      </section> : <footer>
        <Warning {...hud}/>
        {view.keep && view.portalHere && view.player.pos.y > view.keep.y &&
          <div>성소로 · 북쪽 능선은 노출, 서쪽 골짜기는 엄폐</div>}
        {view.isHub && view.ground && <div>서쪽 상점 · 동쪽 대장간{view.forgeSpent && ' (제작 완료)'} · 정복 {view.collectedSeals.length}/7 · 마왕의 성 {view.collectedSeals.length >= (view.requiredSeals ?? 4) ? '개방' : '잠김'} · {key('KeyE')} {prompt} · Esc 닫기</div>}
        <p>{view.pendingSkillChoices.length > 0 && key('KeyK') + ' 기술 학습 가능 · '}{hud.note || (!prompt && (ledgeHint(view, hud.facing, hud.settings.jump) ?? tip ?? goal))}
          {!hud.choosing && prompt && !(view.isHub && view.ground) && <>
            {hud.note && ' · '}{key('KeyE')} {prompt}
            {encounter && <small> · {encounter.description}</small>}
          </>}
        </p>
        {hud.choosing && encounter && <div className="field-choices">
          <Encounter view={view} reserve={false} onChoice={id => driver.current?.choose(encounter.id, id)}/>
        </div>}
        {hud.choosing && !encounter && portal && <div className="field-choices">
          <p role="alert">{portal.label} · {portal.oneWayWarning ?? '이 관문은 일방통행입니다.'}</p>
          <button autoFocus onClick={() => driver.current?.confirmTravel(portal.id)}>편도 이동 확정</button>
          <button onClick={() => driver.current?.command('Escape')}>취소 Esc</button>
        </div>}
        {driver.current && <QuickBar hud={hud} driver={driver.current}/>}
        <div className="field-controls">
          {view.shootRange > 0 && <button onClick={() => driver.current?.command('KeyT')}>{key('KeyT')} 사격</button>}
          {controls.map(code => <button key={code} onClick={() => { canvas.current?.focus(); driver.current?.command(code); }}>
            {code === 'ArrowLeft' ? '↶' : code === 'ArrowRight' ? '↷' : key(code) + ' ' + labels[code]}</button>)}
        </div>
      </footer>}
    </>}
  </main>;
}
