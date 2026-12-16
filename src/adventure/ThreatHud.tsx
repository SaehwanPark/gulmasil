import type { Hud } from './controller.ts';
import { relativeArrow, traits, warning } from './threats.ts';

export function Warning({ view, facing, timeMs }: Hud) {
  const alarm = warning(view, timeMs, facing);
  return alarm ? <div className="warning" role="status">{alarm}</div> : null;
}

export function Boss({ view }: Hud) {
  const boss = view.visibleBoss;
  const enemy = view.visibleEnemies.find(e => e.id === boss?.id);
  return boss && <div className="boss">
    <b>♛ {boss.name} · {boss.phase}단계</b>　{boss.hp}/{boss.maxHp}
    {enemy?.regeneration === 'active' && ' · 재생'}
    {enemy?.regeneration === 'suppressed' && ' · 재생 억제'}
    {enemy?.stature === 'heart' && (boss.phase === 3 ? ' · 핵 노출 ×2' : boss.phase === 2 ? ' · 균열' : ' · 장갑')}
    {enemy?.recovering && ' · 반격 기회'}
    {!enemy?.stature && enemy?.silhouette === 'guardian' && boss.phase >= 2 && ' · 갑옷 파괴'}
    {boss.statuses.map(status => ' · ' + status)}
    <div style={{ width: `${100 * boss.hp / boss.maxHp}%` }}/>
  </div>;
}

export function ThreatHud({ view, facing }: Hud) {
  return <div className="elites">
    {view.visibleEnemies.filter(e => e.rank === 'captain').map(e =>
      <div key={e.id}>⚑ {relativeArrow(view.position, e.pos, facing)} {e.name} · {e.order ?? '순찰'} · {e.hp}/{e.maxHp}</div>)}
    {view.visibleEnemies.some(e => e.order === '지휘 상실') && <div>⚐ 지휘 상실 · 포위 해제</div>}
    {view.visibleEnemies.map(e => e.flight && <div key={'flight-' + e.id}>
      {e.stature && relativeArrow(view.position, e.pos, facing)} {e.name} · {e.lift ? e.stature ? '공중 ↑ 위를 보세요' : '공중' : '착지 회복'} · {view.meleeTargets.includes(e.id) ? '근접 가능' : '근접 불가'}
    </div>)}
    {view.visibleEnemies.map(e => e.eliteTrait &&
      <div key={e.id}>✦ {e.name} · {traits[e.eliteTrait].label}</div>)}
  </div>;
}
