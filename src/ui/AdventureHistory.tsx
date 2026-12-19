import { episodeTitle } from './Chronicle.tsx';
import { episode } from '../application/episodes.ts';
import { loadRunFromBrowser } from '../platform/storage.ts';
import { saveInfo } from '../platform/saveInfo.ts';
import { isTestScenario, testScenarios } from '../application/episodes.ts';
import { adventureHistory, adventureSlot, type AdventureRecord } from '../platform/adventureStorage.ts';
import { englishLabel, launchNames } from '../i18n/presentation.ts';
import { type Language } from '../i18n/language.ts';
import { count, message } from '../i18n/messages.ts';
import type { ContentPack } from '../content/schema.ts';

/** 각 슬롯에 이어하기를 제공한다. 단기 저장은 설정을 켤 때까지 그대로 둔다. */
export function ContinueLinks({ language, tests }: { language: Language; tests: boolean }) {
  const t = message.bind(null, language);
  const slots = [
    { mode: 'adventure', raw: adventureSlot(), name: t('모험 이어하기'), resume: '1' },
    { mode: 'classic', raw: loadRunFromBrowser(), name: t('클래식 이어하기'), resume: '1' },
    { mode: 'adventure', raw: adventureSlot(true), name: t('전장 연습 이어하기'), resume: 'practice' },
  ] as const;
  const blocked = slots.some(/** 저장소 오류는 한 번만 알린다. */ slot => slot.raw === undefined);
  const hidden = !tests && slots.some(
    /** 모드별 저장을 원문 변경 없이 분류한다. */ slot => isTestScenario(saveInfo(slot.raw, slot.mode)?.scenarioId));
  return <div className="resume-links">
    {blocked && <p>{t('브라우저 저장소에 접근할 수 없습니다.')}</p>}
    {hidden && <p>{t('단기 모험과 이전 저장은 설정에서 테스트 모드를 켜면 열 수 있습니다.')}</p>}
    {slots.map(/** 저장 정보의 화 번호와 시드를 실제 이어하기 링크에 붙인다. */ slot => {
      const info = saveInfo(slot.raw, slot.mode);
      if (!slot.raw || !tests && isTestScenario(info?.scenarioId)) return null;
      const id = episode(info?.scenarioId);
      return <a key={slot.name} href={'?' + new URLSearchParams({ mode: slot.mode, resume: slot.resume, lang: language })}>
        <b>{slot.name}</b>
        {info && <span>{id && episodeTitle(id, language) + ' · '}{t('시드')} {info.seed}</span>}
      </a>;
    })}
  </div>;
}

/** Older records store rendered names. Resolve known names without ever rewriting a record or seed. */
export function AdventureHistory({ tests, language, content }: { tests: boolean; language: Language; content: ContentPack }) {
  const all = adventureHistory();
  const shortNames = new Set(testScenarios.map(
    /** 이전 기록은 원본 시나리오명을 저장한다. */
    id => content.scenarios.get(id)?.name));
  const records = all?.filter(/** 테스트 플레이를 정규 결과에서 제외한다. */ record => !shortNames.has(record.scenario));
  const short = all?.filter(/** 테스트 목록에는 단기 결과만 표시한다. */ record => shortNames.has(record.scenario));
  const training = adventureHistory(true);
  const t = message.bind(null, language);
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

  /** 이미 정렬된 기록을 같은 규칙끼리 모아 목록 번호를 1부터 다시 시작한다. */
  function ranked(entries: readonly AdventureRecord[]) {
    const groups = new Map<number, AdventureRecord[]>();
    for (const record of entries) {
      const group = groups.get(record.rules);
      if (group) group.push(record);
      else groups.set(record.rules, [record]);
    }
    return [...groups].map(([rules, group]) =>
      <div key={rules}><h3>{t('모험 규칙 {0}', rules)}</h3><ol>{group.map(row)}</ol></div>);
  }

  return <div className="adventure-history">
    {tests && short && short.length > 0 && <details>
      <summary>{t('테스트 기록')}</summary>
      {ranked(short)}
    </details>}
    {training && training.length > 0 && <details>
      <summary>{t('전장 연습 기록')}</summary>
      {ranked(training)}
    </details>}
    <details>
      <summary>{t('모험 기록 · 클래식 기록은 게임 안에서 Shift+H')}</summary>
      {!records ? <p>{t('모험 기록을 읽을 수 없습니다.')}</p> : records.length === 0 ? <p>{t('완료한 모험이 없습니다.')}</p> : ranked(records)}
    </details>
  </div>;
}
