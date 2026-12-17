import { saveInfo } from '../platform/saveInfo.ts';
import { isTestScenario, testScenarios } from '../application/episodes.ts';
import { adventureHistory, adventureSlot, type AdventureRecord } from '../platform/adventureStorage.ts';
import { englishLabel, launchNames } from '../i18n/presentation.ts';
import { type Language } from '../i18n/language.ts';
import { count, message } from '../i18n/messages.ts';
import type { ContentPack } from '../content/schema.ts';

/** Older records store rendered names. Resolve known names without ever rewriting a record or seed. */
export function AdventureHistory({ tests, language, content }: { tests: boolean; language: Language; content: ContentPack }) {
  const all = adventureHistory();
  const shortNames = new Set(testScenarios.map(
    /** 이전 기록은 원본 시나리오명을 저장한다. */
    id => content.scenarios.get(id)?.name));
  const records = all?.filter(/** 테스트 플레이를 정규 결과에서 제외한다. */ record => !shortNames.has(record.scenario));
  const short = all?.filter(/** 테스트 목록에는 단기 결과만 표시한다. */ record => shortNames.has(record.scenario));
  const slot = adventureSlot();
  const hidden = !tests && isTestScenario(saveInfo(slot, 'adventure')?.scenarioId);
  const training = adventureHistory(true);
  const practice = adventureSlot(true);
  const t = message.bind(null, language);
  const suffix = '&lang=' + language;
  const names = language === 'en' ? launchNames(content) : new Map<string, string>();

  /** 기록의 방문 지역 수 또는 층수와 0.1초 단위 경과 시간을 현재 언어로 표시한다. */
  function row(record: AdventureRecord) {
    const hero = names.get(record.hero) ?? record.hero;
    const scenario = names.get(record.scenario) ?? record.scenario;
    const elapsed = (record.timeMs / 1000).toFixed(1) + (language === 'en' ? 's' : '초');
    const distance = record.regions ? (language === 'en' ? 'Visited ' : '방문 ') + count(language, record.regions, '곳')
      : language === 'en' ? 'Floor ' + record.floor : record.floor + '층';
    const result = language === 'en' ? englishLabel(record.result) : record.result;
    return <li key={record.runId}>{hero} · {scenario} · {distance}<br/>
      {result} · {elapsed} · {count(language, record.actions, '회')} · {t('시드')} {record.seed}</li>;
  }

  return <div className="adventure-history">
    {slot === undefined ? <p>{t('브라우저 저장소에 접근할 수 없습니다.')}</p> :
      hidden ? <p>{t('단기 모험과 이전 저장은 설정에서 테스트 모드를 켜면 열 수 있습니다.')}</p> :
      slot !== null && <a href={'?mode=adventure&resume=1' + suffix}>{t('모험 이어하기')}</a>}
    {practice && <a href={'?mode=adventure&resume=practice' + suffix}>{t('전장 연습 이어하기')}</a>}
    {tests && short && short.length > 0 && <details>
      <summary>{t('테스트 기록')}</summary>
      <ol>{short.map(row)}</ol>
    </details>}
    {training && training.length > 0 && <details>
      <summary>{t('전장 연습 기록')}</summary>
      <ol>{training.map(row)}</ol>
    </details>}
    <details>
      <summary>{t('모험 기록 · 클래식 기록은 게임 안에서 Shift+H')}</summary>
      {!records ? <p>{t('모험 기록을 읽을 수 없습니다.')}</p> : records.length === 0 ? <p>{t('완료한 모험이 없습니다.')}</p> :
        [...new Set(records.map(
          /** 기록 순서대로 모험 규칙 번호를 추출한다. */
          record => record.rules))].map(
          /** 규칙이 다른 완주 기록을 별도 목록으로 나눈다. */
          rules =>
            <div key={rules}><h3>{t('모험 규칙 {0}', rules)}</h3>
            <ol>{records.filter(/** 해당 규칙으로 진행한 기록만 남긴다. */ record => record.rules === rules).map(row)}</ol>
          </div>)}
    </details>
  </div>;
}
