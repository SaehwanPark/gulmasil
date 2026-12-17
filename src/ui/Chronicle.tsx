import { useEffect, useState } from 'react';
import { itinerary, type Chronicle, type JourneyView, type Mode } from '../application/chronicle.ts';
import { episode, episodes, type Episode } from '../application/episodes.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import { chapters } from '../i18n/chapters.ts';
import { StoryArchive, StoryPanel, type Reading } from './Story.tsx';
import { EpisodeArt } from './EpisodeArt.tsx';
import { heroes, localized } from '../i18n/launch.ts';
import type { Language } from '../i18n/language.ts';
import { message } from '../i18n/messages.ts';
import { inEnglish } from '../i18n/presentation.ts';
import { logVisit } from '../platform/chronicle.ts';

type Visit = { mode: Mode; scenario: string; view: JourneyView };

/** 논리 위치·목표·결과가 변할 때만 브라우저 기록을 갱신한다. */
export function VisitLog({ mode, scenario, view }: Visit) {
  const [failed, setFailed] = useState(false);
  const { classId, currentFloor, currentNodeId, status, relicCollected, gateSealed } = view;
  useEffect(/** 정규 원정의 공개 진행만 기록하고 실패 시 원본을 유지한다. */ () => {
    if (!episode(scenario)) return;
    setFailed(!logVisit(getBrowserContentPack(), mode, scenario,
      { classId, currentFloor, currentNodeId, status, relicCollected, gateSealed }));
  }, [mode, scenario, classId, currentFloor, currentNodeId, status, relicCollected, gateSealed]);
  return failed ? <small className="book-warning" role="status">{message(inEnglish ? 'en' : 'ko', '연대기 저장 실패')}</small> : null;
}

/** 화 번호는 클래식에서도 바꾸지 않는다. */
export function episodeTitle(id: Episode, language: Language) {
  const number = episodes.indexOf(id) + 1;
  return message(language, '{0}화', number) + ' · ' + chapters[language][id].title;
}

/** 전투 상태는 보내지 않고 다음 새 원정의 설정 화면으로 안내한다. */
export function JourneyLinks({ mode, scenario, view, reading }: Visit & { reading: Reading }) {
  const id = episode(scenario);
  if (!id || view.status === 'playing') return null;
  const pack = getBrowserContentPack();
  const available = itinerary(pack, mode);
  const next = available[available.indexOf(id) + 1];
  const lang = inEnglish ? 'en' : 'ko';
  const t = message.bind(null, lang);
  /** 이전 종족은 공통 직업에 배정하지 않는다. */
  function choose(target: Episode) {
    const query = new URLSearchParams({ lang, play: mode, choose: target });
    if (pack.classes.has(view.classId)) query.set('hero', view.classId);
    return '?' + query;
  }
  return <>
    <StoryPanel scenario={scenario} view={view} reading={reading}/>
    <nav className="journey-links">
      {mode === 'classic' && id === 'forgotten_kingdom' && view.status === 'victory' &&
        <details><summary>{t('4화 줄거리')}</summary><p>{chapters[lang].seven_citadels.previously}</p></details>}
      {mode === 'classic' && id === 'seven_citadels' && view.status === 'victory' &&
        <details><summary>{t('5화 그 뒤')}</summary><p>{chapters[lang].hell_stroll.previously}</p></details>}
      {view.status === 'victory' && next && <a href={choose(next)}>{t('다음 화로')} · {episodeTitle(next, lang)}</a>}
      <a href={choose(id)}>{t('직업을 골라 재도전')}</a>
      <a href={'?lang=' + lang + '&play=' + mode + '#chronicle'}>{t('연대기')}</a>
    </nav>
  </>;
}

interface Directory {
  language: Language;
  mode: Mode;
  book: Chronicle | undefined;
  current: string;
  choose: (id: Episode) => void;
}

/** 화를 고르는 목록을 완주 기록과 공유한다. 읽기 오류가 있어도 모든 화를 선택할 수 있다. */
export function ChronicleTable({ language, mode, book, current, choose }: Directory) {
  const pack = getBrowserContentPack();
  const ids = itinerary(pack, mode);
  const t = message.bind(null, language);
  const cleared = new Set(book?.victories.map(/** 반복 승리는 같은 화로 센다. */ ([id]) => id));
  return <section id="chronicle" tabIndex={-1}>
    <h2>{t('에피소드 선택')} <span>{t('연대기')} · {t(mode === 'classic' ? '클래식' : '모험')} {book ? cleared.size : '–'}/{ids.length}</span></h2>
    {!book && <p role="alert">{t('연대기를 읽을 수 없습니다.')}</p>}
    {mode === 'classic' && <p>{t('4·6화는 모험 전용입니다. 클래식은 네 화로 완주합니다.')}</p>}
    <ol>{ids.map(/** 화별 승리 직업을 기존 종족까지 원래 이름으로 보여 준다. */ id => {
      const winners = book?.victories.flatMap(/** 다른 화의 직업 기록은 제외한다. */ ([other, who]) => {
        if (id !== other) return [];
        const hero = pack.classes.get(who) ?? pack.courtHeroes?.get(who);
        return hero ? [localized(language, heroes, hero).name] : [];
      }) ?? [];
      const visited = book?.discoveries.some(/** 실제로 이 화에 진입한 기록만 사용한다. */ ([other]) => id === other);
      return <li key={id}>
        <button type="button" aria-pressed={id === current} onClick={
          /** 모드·직업·시드는 그대로 두고 설정으로 돌아간다. */ () => choose(id)}>
          <EpisodeArt id={id}/>
          <span><b>{episodeTitle(id, language)}</b><small>{chapters[language][id].play}</small>
          {book && <strong>{winners.length ? t('완주') + ' · ' + winners.join(', ') : visited ? t('도전 중') : t('미방문')}</strong>}</span>
        </button>
        {book && <StoryArchive id={id} language={language} discoveries={book.discoveries}/>}
      </li>;
    })}</ol>
    {mode === 'classic' && cleared.has('seven_citadels') &&
      <details><summary>{t('5화 그 뒤')}</summary><p>{chapters[language].hell_stroll.previously}</p></details>}
  </section>;
}
