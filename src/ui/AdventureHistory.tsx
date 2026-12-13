import { adventureHistory, adventureSlot } from '../platform/adventureStorage.ts';

export function AdventureHistory() {
  const records = adventureHistory();
  const slot = adventureSlot();
  return <div className="adventure-history">
    {slot === undefined ? <p>브라우저 저장소에 접근할 수 없습니다.</p> :
      slot !== null && <a href="?mode=adventure&resume=1">모험 이어하기</a>}
    <details>
      <summary>모험 기록 · 클래식 기록은 게임 안에서 Shift+H</summary>
      {!records ? <p>모험 기록을 읽을 수 없습니다.</p> : records.length === 0 ? <p>완료한 모험이 없습니다.</p> :
        [...new Set(records.map(record => record.rules))].map(rules =>
          <div key={rules}><h3>모험 규칙 {rules}</h3>
            <ol>{records.filter(record => record.rules === rules).map(record =>
              <li key={record.runId}>{record.hero} · {record.scenario} · {record.regions ? '방문 ' + record.regions + '곳' : record.floor + '층'}<br/>
                {record.result} · {(record.timeMs / 1000).toFixed(1)}초 · {record.actions}회 · 시드 {record.seed}</li>)}</ol>
          </div>)}
    </details>
  </div>;
}
