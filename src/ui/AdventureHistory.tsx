import { adventureHistory, adventureSlot, type AdventureRecord } from '../platform/adventureStorage.ts';
import { selectionEnabled, type Language } from '../i18n/language.ts';
import { heroes, scenarios } from '../i18n/launch.ts';
import { count, message } from '../i18n/messages.ts';
import type { ContentPack } from '../content/schema.ts';

/** Older records store rendered names. Resolve known names without ever rewriting a record or seed. */
export function AdventureHistory({ language, content }: { language: Language; content: ContentPack }) {
  const records = adventureHistory();
  const slot = adventureSlot();
  const training = adventureHistory(true);
  const practice = adventureSlot(true);
  const t = message.bind(null, language);
  const suffix = selectionEnabled ? '&lang=' + language : '';
  const names = new Map<string, string>();
  if (language === 'en') {
    for (const source of [...content.classes.values(), ...content.courtHeroes?.values() ?? []]) {
      names.set(source.name, heroes.get(source.id)?.name ?? source.name);
    }
    for (const source of content.scenarios.values()) names.set(source.name, scenarios.get(source.id)?.name ?? source.name);
  }

  function row(record: AdventureRecord) {
    const hero = names.get(record.hero) ?? record.hero;
    const scenario = names.get(record.scenario) ?? record.scenario;
    const elapsed = (record.timeMs / 1000).toFixed(1) + (language === 'en' ? 's' : '초');
    const distance = record.regions ? (language === 'en' ? 'Visited ' : '방문 ') + count(language, record.regions, '곳')
      : language === 'en' ? 'Floor ' + record.floor : record.floor + '층';
    const result = language === 'en' ? t(record.victory ? '탈출 성공' : '탐험 종료') : record.result;
    return <li key={record.runId}>{hero} · {scenario} · {distance}<br/>
      {result} · {elapsed} · {count(language, record.actions, '회')} · {t('시드')} {record.seed}</li>;
  }

  return <div className="adventure-history">
    {slot === undefined ? <p>{t('브라우저 저장소에 접근할 수 없습니다.')}</p> :
      slot !== null && <a href={'?mode=adventure&resume=1' + suffix}>{t('모험 이어하기')}</a>}
    {practice && <a href={'?mode=adventure&resume=practice' + suffix}>{t('전장 연습 이어하기')}</a>}
    {training && training.length > 0 && <details>
      <summary>{t('전장 연습 기록')}</summary>
      <ol>{training.map(row)}</ol>
    </details>}
    <details>
      <summary>{t('모험 기록 · 클래식 기록은 게임 안에서 Shift+H')}</summary>
      {!records ? <p>{t('모험 기록을 읽을 수 없습니다.')}</p> : records.length === 0 ? <p>{t('완료한 모험이 없습니다.')}</p> :
        [...new Set(records.map(record => record.rules))].map(rules =>
          <div key={rules}><h3>{t('모험 규칙 {0}', rules)}</h3>
            <ol>{records.filter(record => record.rules === rules).map(row)}</ol>
          </div>)}
    </details>
  </div>;
}
