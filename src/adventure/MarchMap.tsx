import type { View } from './crypt.ts';

/** 출정 요약과 현장 대화는 같은 공개 제보를 읽는다. 열람 상태는 런에 기록하지 않는다. */
export function MarchMap({ view }: { view: View }) {
  const map = view.campaign;
  if (!map) return null;
  return <div role="region" aria-label="캠페인 지도" className="march-map">
    <h2>영지 지도 · {view.zoneName}</h2>
    {map.guide && <p><strong>{map.guide.speaker}</strong> · {map.guide.message}</p>}
    <details open={!view.encounterHere && !view.portalHere}>
      <summary>출정 정보 · 방문 {map.regions.length}곳</summary>
      <p>가도 → 은광 · 숲 → 왕실 납골당 · 구릉 → 폐성채 중 한 곳의 봉인을 풀고 산맥으로 향하세요.
        수문 요새나 산길 관문을 지나면 영주의 성입니다. 영주를 처치하고 탈출하세요.</p>
      {map.briefing.map(b => <p key={b.speaker}><b>{b.speaker} · {b.kind}</b> {b.message}</p>)}
      {map.regions.map(r => <p key={r.name}><b>{r.current ? '▶ ' : ''}{r.name}</b> {r.cleared && '✓ 봉인 해제'}
        {' · '}{r.exits.join(' / ') || '확인한 출구 없음'}</p>)}
    </details>
    {view.journal?.map(fact => <article key={fact.destination}>
      <b>{fact.status === 'solved' ? '해결' : fact.status === 'found' ? '입구 확인' : fact.status === 'report' ? '기록' : '소문'}</b>
      {' · '}{fact.hint} {fact.sources.map(s => s.source).join(' · ')}
      {fact.entrance && <small> · 입구 {fact.entrance.x}, {fact.entrance.y}</small>}
    </article>)}
  </div>;
}
