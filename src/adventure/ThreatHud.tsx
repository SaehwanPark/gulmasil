import { label as localText, tr } from '../i18n/presentation.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import type { Hud } from './controller.ts';
import { markedEnemies } from './sightings.ts';
import { relativeArrow, traits, warning } from './threats.ts';

export function Warning({ view, facing, timeMs }: Hud) {
  const alarm = warning(view, timeMs, facing);
  return alarm ? <div className="warning" role="status">{localText(alarm)}</div> : null;
}

export function Boss({ view }: Hud) {
  const boss = view.visibleBoss;
  const enemy = view.visibleEnemies.find(e => e.id === boss?.id);
  return boss && <div className="boss">
    <b>♛ {localText(boss.name)} · {tr('{0}단계', boss.phase)}</b>　{boss.hp}/{boss.maxHp}
    {enemy?.regeneration === 'active' && ' ' + tr('· 재생')}
    {enemy?.regeneration === 'suppressed' && ' ' + tr('· 재생 억제')}
    {enemy?.stature === 'heart' && (boss.phase === 3 ? ' ' + tr('· 핵 노출 ×2') : boss.phase === 2 ? ' ' + tr('· 균열') : ' ' + tr('· 장갑'))}
    {enemy?.recovering && ' ' + tr('· 반격 기회')}
    {!enemy?.stature && enemy?.silhouette === 'guardian' && boss.phase >= 2 && ' ' + tr('· 갑옷 파괴')}
    {boss.statuses.map(status => ' · ' + localText(getBrowserContentPack().statuses.get(status)?.name ?? status))}
    <div style={{ width: `${100 * boss.hp / boss.maxHp}%` }}/>
  </div>;
}

export function ThreatHud({ view, facing, fieldSigns, sightings }: Hud) {
  // 등 뒤의 대장 상태는 갱신하지 않는다. 급강하 방향과 임박한 공격 예고는 기존 감각 단서다.
  const marked = markedEnemies(view, fieldSigns ? sightings : undefined);
  return <div className="elites">
    {marked.filter(e => e.rank === 'captain').map(e =>
      <div key={e.id}>⚑ {relativeArrow(view.position, e.pos, facing)} {localText(e.name)} · {localText(e.order ?? (fieldSigns ? e.reaction : undefined)) ?? tr('순찰')} · {e.hp}/{e.maxHp}</div>)}
    {marked.some(e => e.order === '지휘 상실') && <div>{tr('⚐ 지휘 상실 · 포위 해제')}</div>}
    {view.visibleEnemies.map(e => e.flight && <div key={'flight-' + e.id}>
      {localText(e.stature && relativeArrow(view.position, e.pos, facing))} {localText(e.name)} · {e.lift ? e.stature ? tr('공중 ↑ 위를 보세요') : tr('공중') : tr('착지 회복')} · {view.meleeTargets.includes(e.id) ? tr('근접 가능') : tr('근접 불가')}
    </div>)}
    {marked.map(e => e.eliteTrait &&
      <div key={e.id}>✦ {localText(e.name)} · {localText(traits[e.eliteTrait].label)}</div>)}
  </div>;
}
