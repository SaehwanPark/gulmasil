import { engagedByBow } from '../application/longbow.ts';
import { message } from '../i18n/messages.ts';
import { SceneCue, StoryPanel, useReading } from '../ui/Story.tsx';
import { combatKeys } from './options.ts';
import { episode } from '../application/episodes.ts';
import { JourneyLinks, VisitLog, episodeTitle } from '../ui/Chronicle.tsx';
import { inEnglish, sealProgress, tr, label as localText } from '../i18n/presentation.ts';
import { expanded } from '../application/fieldShape.ts';
import { ledgeHint } from './guidance.ts';
import { Atlas, Destination, EnemyMarks, compass, EntryMark, entryBearing, FieldMap, returnLane } from './FieldMap.tsx';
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
import type { ProjectedPopup } from './crypt.ts';
import { Casting } from './Casting.tsx';
import { Boss, ThreatHud, Warning } from './ThreatHud.tsx';
import { markedEnemies } from './sightings.ts';
import { dangerTiles, relativeArrow } from './threats.ts';
import { Encounter, Pack } from './Pack.tsx';
import { Lab } from './Lab.tsx';
import './adventure.css';

/** 전장과 목표 진행도·부대 규칙에 따라 지금 해야 할 일을 한영 문구로 안내한다. */
function objective(view: Hud['view'], formations: boolean, scenario: string | undefined) {
  if (view.rules >= 83 && scenario === 'deep_gauntlet' && view.relicRequired) {
    if (view.currentFloor === 1) return tr('중앙 궁수 돌파 또는 양옆 석주로 우회');
    return view.relicCollected ? tr('인장을 들고 북쪽 계단으로 탈출') : tr('도랑을 돌아 북쪽 인장 회수 · 중앙 점프 가능');
  }
  if (view.rules >= 82 && scenario === 'crypt_relic' && view.relicRequired) {
    if (view.currentFloor === 1) return tr('석관으로 화살을 피하고 북쪽 계단 찾기');
    if (view.currentFloor === 2) return tr('양옆 돌계단 또는 중앙 턱 점프 · 북쪽으로 이동');
    return view.relicCollected ? tr('성배를 들고 남쪽 입구 옆 계단으로 탈출') : tr('북쪽 단상에서 심연의 성배 회수');
  }
  if (view.hall === 'heart') return view.gateSealed ? tr('심연의 수호자 처치')
    : view.relicCollected ? tr('마력원을 들고 남쪽 입구로 탈출') : tr('북쪽 마력원 회수');
  if (view.hall === 'fort') {
    if (!view.relicCollected) return tr('양쪽 장치 켜기 ·') + ' ' + view.switches + '/2';
    return formations ? tr('양쪽 길 확장 · 중앙 계단으로 남문 통과') : tr('중앙 계단으로 올라 남쪽 문 통과');
  }
  if (formations && !view.gateSealed) {
    if (view.hall === 'shrine') return tr('북문 열림 · 서쪽 무기 또는 동쪽 회복약');
    if (view.hall === 'gallery') return tr('북문 열림 · 동쪽 방어구 또는 서쪽 회복약');
  }
  if (view.hall === 'shrine' || view.hall === 'gallery') return view.gateSealed
    ? view.hall === 'shrine' ? tr('성소 수호자 처치') : tr('급강하를 피하고 망령 처치') : tr('열린 북쪽 길로 이동');
  if (view.hall === 'doors' && view.relicCollected && expanded(view.hall, view.rules)) return tr('북문 개방 · 남쪽 입구 양옆의 지름길도 열림');
  if (view.hall && view.relicCollected) return tr('중앙문 열림 · 북쪽으로 이동');
  if (view.hall === 'prison') return tr('세 감방 중 두 곳의 빗장 풀기 ·') + ' ' + view.switches + '/2';
  if (view.hall === 'mine') return tr('서쪽 손잡이 또는 중앙 결정으로 운반로 열기');
  if (view.hall === 'doors') return tr('중앙 봉인 해제 · 서쪽 곁방에 보급');
  if (view.street === 'bridge') return view.relicCollected ? tr('도개교를 건너 북쪽으로 탈출') : tr('북쪽 도개교 손잡이 찾기 · 서쪽 우회 가능');
  if (view.street === 'market' && formations) {
    return view.relicCollected ? tr('경사로나 양옆 골목으로 남쪽 문 복귀') : tr('중앙 경사로나 양옆 골목을 지나 북쪽 인장 찾기');
  }
  if (view.street === 'market') return view.relicCollected ? tr('남쪽 상단 문으로 복귀') : tr('지붕 또는 양옆 골목을 지나 북쪽 인장 찾기');
  if (view.court && view.relicCollected) return tr('북문 개방 · 중앙 계단과 측면 통로 열림 · 북문에서 탈출');
  if (view.court && view.relicHere) return tr('종을 울려 북문 열기');
  if (view.court) return tr('동쪽 계단 또는 서쪽 회랑으로 종탑 찾기 · 북문 잠김');
  if (view.gateSealed) return tr('구역 보스를 쓰러뜨려 관문 열기');
  if (view.journal && view.visitedNodeIds.length === 1) return tr('북쪽 가도 · 왼쪽 숲 · 오른쪽 구릉');
  if (view.journal && view.sealPending) return tr('수호자를 처치해 봉인 풀기 · 남쪽으로 퇴각 가능');
  if (view.journal && !view.isExitNode) return view.collectedSeals.length
    ? tr('북부 산맥 → 요새 또는 산길 돌파 → 영주 처치 후 탈출') : tr('은광 · 왕실 납골당 · 폐성채 중 한 곳의 봉인 풀기');
  if (view.sealPending) return tr('군주를 쓰러뜨리고 인장 획득 · 관문으로 퇴각 가능');
  if (view.isExitNode) return tr('탈출 계단 찾기');
  if (view.isHub) return tr('가방에서 성채 관문 선택');
  if (view.currentNodeId) return tr('관문 찾기 · 가방에서 발견한 경로 확인');
  if (view.currentFloor < view.totalFloors) return tr('아래층 계단 찾기');
  if (view.relicRequired && !view.relicCollected) return tr('{0} 찾기', view.relicName);
  return tr('탈출 계단 찾기');
}

/** 알려진 적의 반응을 집계하고 우선 위협의 상대 방향을 표시한다. */
function Awareness({ view, facing, fieldSigns, sightings }: Pick<Hud, 'view' | 'facing' | 'fieldSigns' | 'sightings'>) {
  /** 적 중심까지의 직선거리를 현재 플레이어 위치에서 잰다. */
  const distance = (pos: { x: number; y: number }) => Math.hypot(pos.x - view.position.x, pos.y - view.position.y);
  // 가까운 경계 표식이 이미 시작된 추격을 가리지 않게 한다.
  const alerts = markedEnemies(view, fieldSigns ? sightings : undefined).filter(
    /** 발도·납도 등 현재 자세가 별도 표시될 때는 추격 문구와 함께 보여 주지 않는다. */
    enemy => enemy.reaction && !enemy.cut && !enemy.barrier && !(enemy.form === 'longbow' && view.bow) && enemy.openingUntil === undefined).sort(
    /** 추격 상태를 다른 반응보다 우선하며 같은 조건에서는 가까운 적을 앞에 둔다. */
    (a, b) =>
      Number(b.reaction === '추격') - Number(a.reaction === '추격') || distance(a.pos) - distance(b.pos));
  const alert = alerts[0];
  if (!alert) return null;
  const counts = new Map<string, number>();
  for (const { reaction } of alerts) {
    if (reaction) counts.set(reaction, (counts.get(reaction) ?? 0) + 1);
  }
  const summary = alerts.length === 1 ? alert.reaction : Array.from(counts,
    /** 여럿이 보일 때 같은 반응의 인원수를 묶어 표시한다. */
    ([label, n]) => tr('{0} {1}명', label, n)).join(' · ');
  return <small className="awareness">
    {relativeArrow(view.position, alert.pos, facing)} {localText(alert.name)} · {localText(summary)}
  </small>;
}

/** 현재 층의 발자취와 공개된 목표·위협을 중심으로 작은 지도를 그린다. */
function MapPanel({ sightings, view, facing, trail, guide, aiming, settings, fixture, fieldSigns, destination }: Hud) {
  const { x, y } = view.player.pos;
  const visited = new Set(trail?.filter(
    /** 층이 바뀌면 이전 층의 같은 좌표를 방문한 것으로 세지 않는다. */
    p => p.depth === view.currentFloor).map(
    /** 흔적을 격자 좌표 키로 변환해 중복을 합친다. */
    p => p.x + ',' + p.y));
  visited.add(x + ',' + y);
  /** 연속 좌표를 반올림한 칸이 현재 위치 또는 이동 흔적에 포함되는지 본다. */
  const known = (p: { x: number; y: number }) => visited.has(Math.round(p.x) + ',' + Math.round(p.y));
  const hint = aiming ? undefined : guide;
  const entry = entryBearing({ view, trail, fieldSigns });
  const label = tr('지도 {0}, {1} · {2}쪽', x, y, compass[facing]) + (entry ? ' · ' + entry.label : '') +
    (destination ? ' ' + tr('· 목적지') + ' ' + destination.x + ', ' + destination.y : '');
  const rare = view.loot.find(/** 보이는 희귀 장비 중 첫 물품을 안내 대상으로 삼는다. */ item => item.rarity === 'rare');
  const angle = hint?.step ? Math.atan2(hint.step.x - x, y - hint.step.y) * 180 / Math.PI : 0;
  return <div className="mini">
    <svg viewBox={`${x - 6} ${y - 6} 13 13`} role="img" aria-label={localText(label)}>
      {view.tiles.slice(Math.max(0, y - 6), y + 7).map(/** 플레이어 주변 최대 열세 줄의 지도만 그린다. */ (row, dy) =>
        row.slice(Math.max(0, x - 6), x + 7).map(
          /** 잘라낸 행의 상대 좌표를 복원하고 미확인·미방문 칸을 생략한다. */
          (tile, dx) => {
            const i = Math.max(0, x - 6) + dx, j = Math.max(0, y - 6) + dy;
            if (tile === 'unknown' || !known({ x: i, y: j })) return null;
            const fill = tile === 'wall' ? '#46404b' : tile.startsWith('stairs') ? '#62e6df' : tile === 'floor' ? '#ab9779' : '#e87c35';
            return <rect key={i} x={i} y={j} width=".96" height=".96" fill={fill} opacity={view.visible[j]?.[i] ? 1 : 0.48}/>;
          }))}
      {view.visiblePortals.filter(
        /** 영지 지도는 직접 지나온 관문만 표시한다. */
        p => !view.campaign || known(p.pos)).map(
        /** 문지기와 봉인 조건·공략 여부에 따라 관문 표시색을 정한다. */
        ({id, pos, conquered, bossLocked, requiredSealCount}) => <path key={id} transform={`translate(${pos.x} ${pos.y})`}
        d="M.5 0L1 .5 .5 1 0 .5Z" fill={view.gateSealed || bossLocked || (requiredSealCount ?? 0) > view.collectedSeals.length ? '#ff7354' : conquered ? '#ffd36c' : '#66ffdf'} stroke="#134043" strokeWidth=".1"/>)}
      {view.forge && <text x={view.forge.x} y={view.forge.y + .9} fontSize="1" fill="#ff9056">⚒</text>}
      {view.encounters.filter(known).map(
        /** 발견하고 지나온 조우 칸에 사각형을 놓는다. */
        ({x, y}) => <rect key={x + ':' + y} x={x + .2} y={y + .2} width=".6" height=".6" fill="#cf8fff"/>)}
      {view.visibleRelicPos && known(view.visibleRelicPos) && <text x={view.visibleRelicPos.x} y={view.visibleRelicPos.y + .9} fontSize="1" fill="#fff493">★</text>}
      {view.shop && known(view.shop) && <rect x={view.shop.x + .15} y={view.shop.y + .15} width=".7" height=".7" fill="#ffd36c"/>}
      {view.loot.filter(
        /** 지나온 칸의 보이는 물품만 작은 지도에 올린다. */
        item => known(item.pos)).map(
        /** 물품 위치를 칸 중심의 점으로 표시한다. */
        ({pos}, index) => <circle key={index} cx={pos.x + .5} cy={pos.y + .5} r=".21" fill="white"/>)}
      {entry && <EntryMark {...entry}/>}
      {destination && <Destination point={destination} origin={{ x, y }}/> }
      {dangerTiles(view).filter(known).map(
        /** 알려진 위험 칸에 교차 표시를 그린다. */
        ({x, y}) => <path key={x + ',' + y} d={`M${x} ${y}l1 1m-1 0l1 -1`} stroke="#ff5b45" strokeWidth=".21"/>)}
      {fieldSigns ? <EnemyMarks sightings={sightings}/> : view.visibleEnemies.filter(
        /** 목격 기록을 쓰지 않는 전장에서는 방문한 칸의 적만 남긴다. */
        e => known(e.pos)).map(
        /** 가시 적의 현재 중심에 붉은 원을 그린다. */
        e => <circle key={e.id} cx={e.pos.x + 0.5} cy={e.pos.y + 0.5} r=".38" fill="#ff4331"/>)}
      {hint?.step && <path transform={`translate(${x + .5} ${y + .5}) rotate(${angle})`}
        d="M-.85 -1.95L0 -2.7 .85 -1.95 .85 -1.45 0 -2.05 -.85 -1.45Z" fill="#7ffff4" stroke="#10282f" strokeWidth=".13"/>}
      <path transform={`translate(${view.position.x + 0.5} ${view.position.y + 0.5}) rotate(${45 * facing})`} d="M0 -.83 L.58 .6 L0 .3 L-.58 .6Z" fill="#ffed92" stroke="#211524" strokeWidth=".12"/>
    </svg>
    {view.sneakHeld && <small className="sneaking">{view.sneaking ? tr('잠행 중') : tr('잠행 중단')}</small>}
    <Awareness view={view} facing={facing} fieldSigns={fieldSigns} sightings={sightings}/>
    {!aiming && rare && <small className="prize" data-kind={rare.kind}>
      {relativeArrow(view.position, rare.pos, facing)} {tr('희귀')} {rare.kind === 'weapon' ? tr('무기') : tr('방어구')} {tr('· 선택')}
      {rare.prize && <b>{localText(rare.prize.name)}</b>}
    </small>}
    {fixture && <small className="fixture">{tr('시각 실험 · 저장 제외')}</small>}
    {hint && <small>{hint.step ? compass[(Math.round(angle / 45) + 8) % 8] : keyName(settings, 'KeyI')} · {localText(hint.label)}</small>}
  </div>;
}

const moveButtons = new Set<string>(['KeyA', 'KeyW', 'KeyS', 'KeyD']);
const controls = ['ArrowLeft', 'KeyA', 'KeyW', 'KeyS', 'KeyD', 'ArrowRight', 'KeyO', 'KeyR', 'KeyI', 'KeyK', 'KeyE', 'KeyF', 'KeyP'] as const;

/** 시작 설정이나 검증된 저장으로 모험 화면을 연다. WebGL 2와 복원 실패는 해당 화면에서 알린다. */
export default function Adventure({ launch }: { launch: Launch }) {
  const reading = useReading('adventure');
  const lang = inEnglish ? 'en' : 'ko';
  const query = new URLSearchParams(location.search);
  const training = query.get('resume') === 'practice';
  const resume = training || query.get('resume') === '1';
  const lab = !resume && query.get('lab') === '1';
  const [original] = useState(/** 복원 이후 다른 탭에서 바뀐 저장을 구분한다. */ () => resume ? adventureSlot(training) : null);
  const [saved] = useState(
    /** 첫 렌더링에서 이어하기 슬롯의 저장 원문을 검증하고 연습 여부가 실제 시나리오와 맞을 때만 채택한다. */
    () => {
      if (!resume) return;
      const slot = decodeAdventure(original ?? '', getBrowserContentPack());
      return Boolean(practiceStage(slot?.state.game.scenarioId)) === training ? slot : undefined;
    });
  const game = saved?.state.game;
  const scenario = game?.scenarioId ?? launch.scenarioId;
  const practice = practiceStage(scenario);
  const chapter = episode(scenario);
  const retry = game ? '?' + new URLSearchParams({ mode: 'adventure', hero: game.classId, scenario: game.scenarioId, seed: game.seed, lang: inEnglish ? 'en' : 'ko' }) : location.search;
  const canvas = useRef<HTMLCanvasElement>(null);
  const driver = useRef<ReturnType<typeof connect> | null>(null);
  const [hud, setHud] = useState<Hud>();
  const [popups, setPopups] = useState<readonly ProjectedPopup[]>([]);
  const [error, setError] = useState(false);
  useEffect(/** WebGL 2를 확인한 캔버스에만 모험 세션을 연결한다. */ () => {
    if (!canvas.current) return;
    if (!canvas.current.getContext('webgl2')) { setError(true); return; }
    const session = connect(canvas.current, setHud, launch, saved, original, setPopups);
    driver.current = session;
    return /** 화면을 떠나거나 세션이 바뀌면 이전 입력과 렌더링을 해제한다. */ () => { session.dispose(); driver.current = null; };
  }, [launch, saved, original]);
  if (resume && !saved) return <main className="crypt"><section role="alert">
    {tr('저장된 모험이 없거나 현재 규칙으로 읽을 수 없습니다.')} <a href={inEnglish ? '?lang=en' : '?lang=ko'}>{tr('시작 화면')}</a>
  </section></main>;
  /** HUD가 준비되면 사용자 설정에 따른 단축키를 표시한다. */
  const key = (action: Action) => hud ? keyName(hud.settings, action) : '';
  const view = hud?.view;
  const player = view?.player;
  const primary = combatKeys[view?.bindings.indexOf('primary') ?? -1];
  const intro = scenario === 'deep_campaign' && view?.currentFloor === 1 && !lab && !hud?.fixture;
  const goal = view && objective(view, view.rules >= 26 && (Boolean(practice) || scenario === 'hell_stroll'), scenario);
  const tip = view?.loot.some(
    /** 감정할 수 있는 장비가 보여야 지도 비교 힌트를 띄운다. */
    item => item.prize) ? key('KeyP') + ' ' + tr('→ 전장 지도에서 장비 비교') : hud && returnLane(hud);
  const prompt = view && interaction(view).label;
  const encounter = view?.encounterHere;
  const portal = view?.portalHere;
  const biome = view?.court ? tr('종탑의 중정') : view && {crypt: tr('납골당'), fungal_cavern: tr('포자 동굴'), obsidian_sanctum: tr('흑요석 성소')}[view.biome];
  const shortcuts = view && hud?.paused && <dl className="shortcuts">
    {[
      [key('KeyW') + key('KeyA') + key('KeyS') + key('KeyD'), tr('이동')], [tr('방향키'), tr('시점 조절')],
      [key('KeyF'), tr('근접 공격')], [key('KeyT'), tr('활 사격')],
      ['1~4', tr('물약 사용')], [key('KeyQ') + ' / ' + key('KeyG'), tr('좌 / 우클릭 기술')],
      [key('KeyZ') + key('KeyX') + key('KeyC') + key('KeyV'), tr('단축 기술')], ['Tab', tr('조준 중 지도')],
      [key('KeyE'), view.reforgeShards === null ? tr('장치 / 줍기 / 계단') : tr('장치 / 줍기 / 이동 / 대장간')], [key('KeyO'), tr('자동 탐색·줍기')],
      [key('KeyR'), tr('휴식')], [key('KeyP') + (view.jumpEnabled ? '' : ' / Space'), tr('정지')],
      ...(view.rules >= 29 ? [[hud.settings.sneak.replace(/^Key/, ''), tr('잠행')]] : []),
      ...(view.jumpEnabled ? [[hud.settings.jump.replace(/^Key/, ''), tr('점프')]] : []),
    ].map(
      /** 현재 키 설정과 언어에 맞춰 단축키 표의 항목을 만든다. */
      ([code, action]) => <div key={action}><dt>{code}</dt><dd>{localText(action)}</dd></div>)}
  </dl>;
  // 정규 화는 이야기와 목표 곁에 시작 버튼을 둔다. 단기·연습의 가방부터 시작하는 탭 순서는 유지한다.
  const withStory = chapter && !hud?.fixture;
  // 달리다 바로 큰 지도를 열면 그 아래의 버튼이 대화상자 복귀 초점을 가로채지 않는다.
  const resumeButton = hud && <button autoFocus={!hud.atlasOpen} onClick={
    /** 시계를 재개하는 명령을 컨트롤러에 전달한다. */
    () => driver.current?.command('KeyP')}>{hud.timeMs ? tr('탐험 계속') : tr('탐험 시작')}</button>;
  return <main className="crypt">
    <canvas ref={canvas} tabIndex={hud?.paused ? -1 : 0} aria-label={tr('납골당 시점')}/>
    {error && <section>{tr('WebGL 2를 사용할 수 없습니다.')} <a href={inEnglish ? '?lang=en' : '?lang=ko'}>{tr('시작 화면')}</a></section>}
    {hud && view && player && <>
      {!lab && !hud.fixture && <VisitLog mode="adventure" scenario={scenario} view={view}/>}
      {hud.hurt > 0 && <div aria-hidden="true" className="wound" style={{ opacity: hud.hurt }}/>}
      <div className="vitals">
        <aside>
          <b>{localText(view.className)} Lv.{view.level}</b>　<span className="health">HP {player.hp} / {player.maxHp}</span>
          <div><div style={{ width: `${100 * player.hp / player.maxHp}%` }}/></div>
          <span>MP {player.mana}</span>　<em>ST {player.stamina}</em>
          <label className="experience">
            XP {player.experience.earned}/{player.experience.required} · {player.experience.remaining} {tr('XP 남음')}
            <progress aria-label={tr('현재 레벨 경험치')} value={player.experience.earned} max={player.experience.required}/>
          </label>
          <dl className="loadout">
            <dt>{tr('무기')}</dt><dd>{localText(view.weapon?.name) ?? tr('맨손')}</dd>
            <dt>{{ melee: tr('근접'), ranged: tr('원거리'), spell: tr('마법') }[view.combat.attackKind]} {tr('공격')}</dt><dd>{view.combat.power}</dd>
            <dt>{tr('방어구')}</dt><dd>{localText(view.armor?.name) ?? tr('없음')}</dd>
            <dt>{tr('방어')}</dt><dd>{view.combat.defense}</dd>
          </dl>
          {player.statuses.length > 0 && <ul className="conditions" aria-label={tr('상태 효과')}>
            {player.statuses.map(/** 상태 정의의 이름과 남은 효과 틱을 함께 안내한다. */ ({ statusId, remainingTurns }) => {
              const status = getBrowserContentPack().statuses.get(statusId);
              const buff = status && status.defenseBonus > 0;
              return <li key={statusId} data-buff={buff}>
                {buff ? tr('↑ 강화') : tr('↓ 약화')} {localText(status?.name ?? statusId)} · {tr('{0}틱', remainingTurns)}
              </li>;
            })}
          </ul>}
        </aside>
        {hud.damage && <div className="incoming">{localText(hud.damage)}</div>}
        <ThreatHud {...hud}/>
      </div>
      <div className="location">
        <header className={view.visibleBoss ? "compact" : ""}>{view.currentNodeId || (view.street || view.court || view.hall) && view.zoneName ? localText(view.zoneName) : localText(view.zoneName ?? biome) + '　' + view.currentFloor + tr('층')}
          {sealProgress(view.collectedSeals.length, view.requiredSeals)} · {localText(compass[hud.facing])}<br/>
          <small>{localText(view.campaign?.weather && view.campaign.weather + ' · ')}{(hud.timeMs / 1000).toFixed(1)} s
            {view.pulse && <><br/>{view.pulse.kind === 'wave' ? tr('지면 충격파 · 점프') : view.pulse.kind === 'flame' ? tr('높은 불기둥 · 옆으로') : tr('마력구 · 옆으로')}
              {view.pulse.arrives > hud.timeMs ? tr(' · 현재 줄까지 {0} s', ((view.pulse.arrives - hud.timeMs) / 1000).toFixed(1)) : ' ' + tr('· 통과 중')}</>}
            {view.grip === 'hanging' ? ' ' + tr('· 턱 잡음') : view.grip === 'pulling' ? ' ' + tr('· 올라가는 중')
              : view.verticalSpeed !== undefined && (view.verticalSpeed > 0 ? ' ' + tr('· 상승') : ' ' + tr('· 낙하'))}</small>
        </header>
        <Boss {...hud}/>
      </div>
      <MapPanel {...hud}/>
      {!hud.paused && (hud.focus || hud.phase) && <div className={view.visibleBoss && !hud.focus ? "reticle-info under" : "reticle-info"}>
        {hud.phase && hud.focus && <div className="combat-target">{localText(hud.focus)}</div>}
        <div className="aim">{localText(hud.phase || hud.focus)}</div>
        {hud.progress !== undefined && <progress aria-label={tr('공격 진행')} value={hud.progress} max={1}/>}
      </div>}
      <strong aria-hidden="true" className={hud.flash ? "hit" : ""}>＋</strong>
      {popups.length > 0 && !hud.paused && <div aria-hidden="true" className="damage-popups">
        {popups.map(/** 확정 피격 위치에 투영된 피해 수치를 표시한다. */ pop =>
          <span key={pop.id} data-killed={pop.killed} style={{ left: `${pop.x}%`, top: `${pop.y}%`, opacity: pop.opacity }}>
            −{pop.damage}{pop.count > 1 ? ` ×${pop.count}` : ''}{pop.killed ? ' !' : ''}
          </span>)}
      </div>}
      {lab && driver.current ? <Lab hud={hud} driver={driver.current}/> : (view.lootChoice || view.pendingBossReward || hud.packOpen) && driver.current
        ? <Pack key={view.lootChoice?.id ?? String(hud.packOpen)} hud={hud} driver={driver.current}/> : view.status !== 'playing' ? <section><h2>{practice && tr('연습 ·') + ' '}{view.status === 'victory' ? tr('탈출 성공') : tr('탐험 종료')}</h2><p>{localText(hud.note)}</p><JourneyLinks reading={reading} mode="adventure" scenario={scenario} view={view}/><a href={retry}>{practice ? tr('다시 연습') : tr('다시 탐험')}</a>　<a href={inEnglish ? '?lang=en' : '?lang=ko'}>{tr('시작 화면')}</a></section>
      : hud.aiming && driver.current ? <Casting hud={hud} driver={driver.current}/>
      : hud.paused ? <section className="pause" role="dialog" aria-modal="true" aria-label={tr('탐험 정지')}>
        <b>{tr('G U L M A S I L · 3D 모험')}</b>
        <h1>{localText(view.zoneName ?? biome)}</h1>
        {!hud.fixture && <StoryPanel scenario={scenario} view={view} reading={reading}>
          {view.jumpEnabled && <small>
            {message(lang, '{0} 점프 · 높은 턱은 {1}로 전진하며 점프 키를 길게 누르세요.',
              hud.settings.jump.replace(/^Key/, ''), key('KeyW'))}
            {hud.fieldSigns && <><br/>{message(lang, '{0} 큰 지도 · {1} 장치와 출구 · {2} 정지',
              key('KeyM'), key('KeyE'), key('KeyP'))}</>}
          </small>}
          {intro && <small>
            {message(lang, '{0} 이동 · {1} 공격 · {2} 줍기와 계단',
              key('KeyW') + key('KeyA') + key('KeyS') + key('KeyD'), key(primary ?? 'KeyF'), key('KeyE'))}<br/>
            {message(lang, '모퉁이 뒤로 물러나 시야를 끊고 1~4로 물약을 쓰세요.')}
          </small>}
        </StoryPanel>}
        <Warning {...hud}/>
        {view.keep && view.portalHere && view.player.pos.y > view.keep.y &&
          <div>{tr('성소로 · 북쪽 능선은 노출, 서쪽 골짜기는 엄폐')}</div>}
        <p>{localText(hud.note)}</p>
        {prompt && (encounter || view.portalHere) && <p>{key('KeyE')} {localText(prompt)}</p>}
        <p>{chapter ? episodeTitle(chapter, lang) : localText(view.scenarioName)} · {view.currentNodeId ? tr('방문') + ' ' + tr('{0}곳', view.visitedNodeIds.length) : view.currentFloor + '/' + view.totalFloors + tr('층')} {tr('· 시드')} {view.seed}<br/>{localText(goal)}</p>
        {withStory && resumeButton}
        {view.grip && <p>{tr('재개 직후 점프 키를 누르면 올라갑니다. 놓으면 떨어집니다.')}</p>}
        {hud.atlasOpen && <Atlas {...hud} close={
          /** 큰 지도의 닫기 요청을 기존 지도 전환 경로에 보낸다. */
          () => driver.current?.command('KeyM')}
          mark={/** 선택한 알려진 위치를 목적지로 표시하거나 해제한다. */ point => driver.current?.markDestination(point)}/>}
        {expanded(view.court ? 'court' : view.street ?? view.hall, view.rules) && <FieldMap {...hud}/>}
        {withStory ? <details className="key-guide">
          <summary>{message(lang, '단축키 보기')}</summary>
          {shortcuts}
        </details> : shortcuts}
        <p>{tr('화면 클릭으로 마우스 잠금 · Esc로 해제')}</p>
        {hud.timeMs > 0 && <div>{view.skills.map(
          /** 범위 기술에만 정지 중 조준을 시작할 버튼을 제공한다. */
          (skill, index) => skill.aoe &&
            <button key={skill.id} onClick={
              /** 화면 기술 칸을 1부터 시작하는 명령 번호로 바꾼다. */
              () => driver.current?.command('Skill' + (index + 1))}>{tr('{0} 예약', skill.name)}</button>)}</div>}
        <div className="pause-actions">
          <button onClick={
            /** 가방 버튼에서 키보드와 동일한 전환을 요청한다. */
            () => driver.current?.command('KeyI')}>{key('KeyI')} {tr('가방')}{view.currentNodeId && tr('·관문')}</button>
          <button onClick={
            /** 기술 관리 패널 전환을 요청한다. */
            () => driver.current?.command('KeyK')}>{key('KeyK')} {tr('기술')}</button>
          {hud.fieldSigns && <button onClick={
            /** 정지 화면에서도 같은 지도 명령으로 큰 지도를 연다. */
            () => driver.current?.command('KeyM')}>{key('KeyM')} {tr('큰 지도')}</button>}
          {view.rules >= 10 && <label>
            <input type="checkbox" checked={!view.unlimitedInventory} disabled={view.inventory.length > MAX_INVENTORY_SIZE}
              onChange={
                /** 체크 상태를 가방 용량 제한 설정으로 전달한다. */
                event => driver.current?.limitBag(event.target.checked)}/>
            {tr('가방 {0}칸 제한', MAX_INVENTORY_SIZE)}{view.inventory.length > MAX_INVENTORY_SIZE && ' ' + tr('· 물건을 먼저 줄이세요')}
          </label>}
          <Settings fieldSigns={hud.fieldSigns} directional={view.campaignCombat || view.rules >= 37 && (Boolean(practice) || scenario === 'hell_stroll')} jump={Boolean(view.jumpEnabled)} sneak={view.rules >= 29} initial={hud.settings} apply={
            /** 검증된 조작과 효과 설정을 현재 세션에 적용한다. */
            value => driver.current?.configure(value)}/>
          {!hud.fixture && <button onClick={
            /** 정지 화면에서 현재 모험의 저장을 요청한다. */
            () => driver.current?.save()}>{practice ? tr('연습 저장') : tr('모험 저장')}</button>}
          {!withStory && resumeButton}
          {(hud.timeMs === 0 || hud.saved) && <a href={inEnglish ? '?lang=en' : '?lang=ko'}>{tr('시작 화면')}</a>}
        </div>
      </section> : <footer>
        {!hud.fixture && <SceneCue key={[view.currentFloor, view.currentNodeId, view.gateSealed, view.relicCollected].join('/')}
          scenario={scenario} view={view} reading={reading} timeMs={hud.timeMs}
          quiet={!hud.choosing && !hud.tactical && !hud.phase && !hud.focus && !engagedByBow(view) && !view.visibleEnemies.length && !view.visibleTelegraphs.length && !view.pulse}/>}
        <Warning {...hud}/>
        {view.keep && view.portalHere && view.player.pos.y > view.keep.y &&
          <div>{tr('성소로 · 북쪽 능선은 노출, 서쪽 골짜기는 엄폐')}</div>}
        {view.isHub && view.ground && <div>{tr('서쪽 상점 · 동쪽 대장간')}{view.forgeSpent && ' ' + tr('(제작 완료)')} {tr('· 정복')} {view.collectedSeals.length}{tr('/7 · 마왕의 성')} {view.collectedSeals.length >= (view.requiredSeals ?? 4) ? tr('개방') : tr('잠김')} · {key('KeyE')} {localText(prompt)} {tr('· Esc 닫기')}</div>}
        <p>{view.pendingSkillChoices.length > 0 && key('KeyK') + ' ' + tr('기술 학습 가능 ·') + ' '}{localText(hud.note || (!prompt && (ledgeHint(view, hud.facing, hud.settings.jump) ?? tip ?? goal)))}
          {!hud.choosing && prompt && !(view.isHub && view.ground) && <>
            {localText(hud.note && ' · ')}{key('KeyE')} {localText(prompt)}
            {encounter && <small> · {localText(encounter.description)}</small>}
          </>}
        </p>
        {hud.choosing && encounter && <div className="field-choices">
          <Encounter view={view} reserve={false} onChoice={
            /** 현재 조우 ID와 선택 ID를 함께 넘겨 오래된 선택을 구분한다. */
            id => driver.current?.choose(encounter.id, id)}/>
        </div>}
        {hud.choosing && !encounter && portal && <div className="field-choices">
          <p role="alert">{localText(portal.label)} · {localText(portal.oneWayWarning) ?? tr('이 관문은 일방통행입니다.')}</p>
          <button autoFocus onClick={
            /** 표시된 일방통행 관문 ID로 확인을 요청한다. */
            () => driver.current?.confirmTravel(portal.id)}>{tr('편도 이동 확정')}</button>
          <button onClick={
            /** 일방통행 확인을 취소하고 이동을 보류한다. */
            () => driver.current?.command('Escape')}>{tr('취소 Esc')}</button>
        </div>}
        {driver.current && <QuickBar hud={hud} driver={driver.current}/>}
        <div className="field-controls">
          {view.shootRange > 0 && <button onClick={
            /** 활 사격 버튼을 키보드와 같은 명령에 연결한다. */
            () => driver.current?.command('KeyT')}>{key('KeyT')} {tr('사격')}</button>}
          {controls.map(
            /** 회전과 현장 조작에 사용할 화면 버튼을 순서대로 만든다. */
            code => <button key={code} title={code === 'ArrowLeft' || code === 'ArrowRight' ? undefined : labels[code]} onClick={
              /** 키 입력이 이어지도록 캔버스로 포커스를 옮긴 뒤 조작을 전달한다. */
              () => { canvas.current?.focus(); driver.current?.command(code); }}>
            {code === 'ArrowLeft' ? '↶' : code === 'ArrowRight' ? '↷' : <>
              {key(code)}{moveButtons.has(code) ? <span className="move-label">{' ' + labels[code]}</span> : ' ' + labels[code]}
            </>}</button>)}
        </div>
      </footer>}
    </>}
  </main>;
}
