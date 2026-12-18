import { label as localText, tr } from '../i18n/presentation.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import type { Hud } from './controller.ts';
import { markedEnemies } from './sightings.ts';
import { relativeArrow, traits, warning } from './threats.ts';

/** 논리 시각과 바라보는 방향에 맞는 임박한 위험을 상태 안내로 표시한다. */
export function Warning({ view, facing, timeMs }: Hud) {
  const alarm = warning(view, timeMs, facing);
  return alarm ? <div className="warning" role="status">{localText(alarm)}</div> : null;
}

/** 공개된 보스의 단계·체력과 재생·반격·약점 정보를 표시한다. */
export function Boss({ view }: Hud) {
  const boss = view.visibleBoss;
  const enemy = view.visibleEnemies.find(
    /** 동일 보스가 현재 적 목록에 있을 때만 상세 전투 상태를 읽는다. */
    e => e.id === boss?.id);
  return boss && <div className="boss">
    <b>♛ {localText(boss.name)} · {tr('{0}단계', boss.phase)}</b>　{boss.hp}/{boss.maxHp}
    {enemy?.regeneration === 'active' && ' ' + tr('· 재생')}
    {enemy?.regeneration === 'suppressed' && ' ' + tr('· 재생 억제')}
    {enemy?.stature === 'heart' && (boss.phase === 3 ? ' ' + tr('· 핵 노출 ×2') : boss.phase === 2 ? ' ' + tr('· 균열') : ' ' + tr('· 장갑'))}
    {enemy?.recovering && ' ' + tr('· 반격 기회')}
    {!enemy?.stature && enemy?.silhouette === 'guardian' && boss.phase >= 2 && ' ' + tr('· 갑옷 파괴')}
    {boss.statuses.map(
      /** 정의가 없으면 상태 ID를 유지하고 있으면 이름을 번역한다. */
      status => ' · ' + localText(getBrowserContentPack().statuses.get(status)?.name ?? status))}
    <div style={{ width: `${100 * boss.hp / boss.maxHp}%` }}/>
  </div>;
}

/** 목격한 적의 지휘 상태와 정예 특성, 가시 비행 적의 대응 정보를 구분해 보여 준다. */
export function ThreatHud({ view, facing, fieldSigns, sightings, phase, paused, timeMs }: Hud) {
  // 등 뒤의 대장 상태는 갱신하지 않는다. 급강하 방향과 임박한 공격 예고는 기존 감각 단서다.
  const marked = markedEnemies(view, fieldSigns ? sightings : undefined);
  return <div className="elites">
    {view.webbed && <div>{tr('거미줄 · 이동 감속')}</div>}
    {marked.map(e => e.retaliation &&
      <div key={'retaliation-' + e.id}>
        {relativeArrow(view.position, e.pos, facing)} {localText(e.name)} · {e.retaliation.committed ? tr('보복 대기') : tr('보복')}
        {' → '}{e.retaliation.target && marked.some(t => t.id === e.retaliation?.target?.id) ? localText(e.retaliation.target.name) : '?'}
        {' '}{((e.retaliation.until - timeMs) / 1000).toFixed(1)}s
      </div>)}
    {marked.filter(
      /** 대장 표시는 허용된 표식 중 대장 계급에 한정한다. */
      e => e.rank === 'captain' && !e.retaliation).map(
      /** 대장 방향과 명령·반응을 표시하고 없는 경우 순찰로 안내한다. */
      e =>
        <div key={e.id}>⚑ {relativeArrow(view.position, e.pos, facing)} {localText(e.name)} · {localText(e.order ?? (fieldSigns ? e.reaction : undefined)) ?? tr('순찰')} · {e.hp}/{e.maxHp}</div>)}
    {marked.some(
      /** 지휘가 끊긴 부대원이 보이면 포위 해제를 한 번 표시한다. */
      e => e.order === '지휘 상실') && <div>{tr('⚐ 지휘 상실 · 포위 해제')}</div>}
    {view.visibleEnemies.map(
      /** 비행 개체의 높이와 현재 근접 공격 가능 여부를 함께 안내한다. */
      e => e.flight && <div key={'flight-' + e.id}>
      {relativeArrow(view.position, e.pos, facing)} {localText(e.name)} · {e.recovering ? tr('반격 기회') :
        e.lift ? e.lift > 1.3 ? tr('공중 ↑ 위를 보세요') : tr('공중') : e.form ? tr('지상') : tr('착지 회복')}
      {view.meleeTargets.includes(e.id) ? ' · ' + tr('근접 가능') : !phase && !paused && ' · ' + tr('근접 불가')}
    </div>)}
    {view.visibleEnemies.map(e => e.wyvern &&
      <div key={'wyvern-' + e.id}>
        {relativeArrow(view.position, e.pos, facing)} {localText(e.name)} {e.hp}/{e.maxHp} · {
          e.recovering ? tr('반격 기회') : e.wyvern.phase === 'rise' ? tr('이륙') : e.wyvern.phase === 'glide' ? tr('활공') :
          e.wyvern.phase === 'land' ? tr('착지 중') : e.wyvern.phase === 'turn' ? tr('방향 전환') : tr('지상')}
      </div>)}
    {marked.map(e => e.barrier &&
      <div key={'barrier-' + e.id}>{relativeArrow(view.position, e.pos, facing)} {localText(e.name)} {e.hp}/{e.maxHp}
        {' · '}{tr('무적 장벽 · {0}발 남음', e.barrier.remaining)}</div>)}
    {view.bow?.stage === 'reload' && !view.visibleEnemies.some(e => e.form === 'longbow') &&
      <div>{tr('장궁 · 재장전 중')}</div>}
    {view.visibleEnemies.map(e => e.form && !e.flight && !e.wyvern && e.recovering &&
      <div key={'opening-' + e.id}>{relativeArrow(view.position, e.pos, facing)} {localText(e.name)} {e.openingUntil !== undefined &&
        <>{marked.includes(e) && <>{e.hp}/{e.maxHp} </>}· {e.form === 'mage' ? tr('탈진') : e.form === 'longbow' ? tr('재장전') : tr('납도')} {tr('{0}초', (Math.ceil((e.openingUntil - timeMs) / 100) / 10).toFixed(1))} </>}{tr('· 반격 기회')}</div>)}
    {marked.map(/** 표식이 있는 정예 적의 이름과 특성만 표시한다. */ e => e.eliteTrait &&
      <div key={e.id}>✦ {localText(e.name)} · {localText(traits[e.eliteTrait].label)}</div>)}
  </div>;
}
