import type { Hud } from './controller.ts';
import { traits, warning } from './threats.ts';

export function Warning({ view, facing, timeMs }: Hud) {
  const alarm = warning(view, timeMs, facing);
  return alarm ? <div className="warning" role="status">{alarm}</div> : null;
}

export function ThreatHud({ view }: Hud) {
  const boss = view.visibleBoss;
  const enemy = view.visibleEnemies.find(e => e.id === boss?.id);
  return <>
    {boss && <div className="boss">
      <b>♛ {boss.name} · {boss.phase}단계</b>　{boss.hp}/{boss.maxHp}
      {enemy?.regeneration === 'active' && ' · 재생'}
      {enemy?.regeneration === 'suppressed' && ' · 재생 억제'}
      {enemy?.silhouette === 'guardian' && boss.phase >= 2 && ' · 갑옷 파괴'}
      {boss.statuses.map(status => ' · ' + status)}
      <div style={{ width: `${100 * boss.hp / boss.maxHp}%` }}/>
    </div>}
    <div className="elites">
      {view.visibleEnemies.map(e => e.flight && <div key={'flight-' + e.id}>
        {e.name} · {e.lift ? '공중' : '착지 회복'} · {view.meleeTargets.includes(e.id) ? '근접 가능' : '근접 불가'}
      </div>)}
      {view.visibleEnemies.map(e => e.eliteTrait &&
      <div key={e.id}>✦ {e.name} · {traits[e.eliteTrait].label}</div>)}</div>
  </>;
}
