import { ChronicleTable } from './Chronicle.tsx';
import { readBook } from '../platform/chronicle.ts';
import { episode, episodes, isTestScenario, testScenarios } from '../application/episodes.ts';
import { storeTestMode, testMode } from '../platform/testMode.ts';
import { selectLanguage, type Language } from '../i18n/language.ts';
import { heroes as heroCopy, fieldCopy, scenarios, fields, localized } from '../i18n/launch.ts';
import { count, message } from '../i18n/messages.ts';
import { practices, practiceStage } from '../content/stroll.ts';
import { hasStrollHeroes, usesFieldKit } from '../content/heroes.ts';
import { supportsMode } from '../application/scenarioAccess.ts';
import { AdventureHistory } from './AdventureHistory.tsx';
import { useState } from 'react';
import type { ContentPack } from '../content/schema.ts';
import type { Launch } from '../application/launch.ts';
import './start.css';

/** 지원 모드에 맞는 시나리오와 직업을 고르고 언어와 시드를 포함한 GET 요청으로 탐험을 시작한다. */
export function Start({ initial, content, invalid }: { initial: Language; content: ContentPack; invalid: boolean }) {
  const [language, setLanguage] = useState(initial);
  const t = message.bind(null, language);
  const query = new URLSearchParams(location.search);
  const [mode, setMode] = useState<Launch['mode']>(query.get('play') === 'classic' ? 'classic' : 'adventure');
  const [books] = useState(/** 첫 화면에 돌아올 때 최신 모드별 기록을 읽는다. */ () => ({
    adventure: readBook(content, 'adventure'), classic: readBook(content, 'classic'),
  }));
  const requested = episode(query.get('choose'));
  const suggested = query.get('hero');
  const [tests, setTests] = useState(testMode);
  const [storageError, setStorageError] = useState(false);
  const [choice, setHero] = useState(suggested && content.classes.has(suggested) ? suggested : null);
  const hero = choice ?? books[mode]?.lastClass ?? 'warrior';
  const [scenario, setScenario] = useState<string>(requested && supportsMode(content.scenarios.get(requested), mode) ? requested : episodes[0]);
  const [seed, setSeed] = useState('abyss-0');
  const adventure = mode === 'adventure';
  const selected = content.scenarios.get(scenario);
  const practice = practiceStage(scenario);
  const stroll = practice || scenario === 'hell_stroll';
  const field = usesFieldKit(content, scenario);
  const variants = [...content.courtHeroes?.values() ?? []].filter(
    /** 새 원정은 공통 직업만, 검증 장면은 이전 종족만 추가한다. */
    cls => content.classes.has(cls.id) === field);
  const heroes = field ? variants : [...content.classes.values(), ...(hasStrollHeroes(scenario) ? variants : [])];
  const chosen = heroes.find(
    /** 시나리오 변경 후에도 허용되는 직업이면 이전 선택을 유지한다. */
    cls => cls.id === hero) ?? heroes[0];
  const main = [...content.scenarios.values()].filter(
    /** 연습과 단기는 전용 목록으로 보낸다. 검증 팩의 추가 장면은 끝에 남긴다. */
    sc => supportsMode(sc, mode) && !practiceStage(sc.id) && !isTestScenario(sc.id));
  const order: readonly string[] = episodes;
  /** 화 번호가 없는 검증 장면은 원래 정의 순서를 유지한다. */
  const rank = (id: string) => order.includes(id) ? order.indexOf(id) : order.length;
  main.sort(/** 정규 에피소드의 화 순서로 표시한다. */ (a, b) => rank(a.id) - rank(b.id));
  return <main className="start">
    <form method="get">
      <label className="language">
        {language === 'ko' ? '언어' : 'Language'}
        <select name="lang" value={language} onChange={
          /** 언어 선택을 보존하고 입력 중인 설정을 유지한 채 현재 화면을 다시 번역한다. */
          event => {
            const next = event.target.value === 'en' ? 'en' : 'ko';
            selectLanguage(next);
            setLanguage(next);
          }}>
          <option lang="ko" value="ko">한국어</option>
          <option lang="en" value="en">English</option>
        </select>
      </label>
      <header><span>G U L M A S I L</span><h1>{t('굴마실')}</h1><p>{t('한 번의 탐험, 하나의 목숨')}</p></header>
      {invalid && <p role="alert">{t('지원하지 않는 시작 설정입니다. 모드와 시나리오를 다시 선택하세요.')}</p>}
      <details className="launch-settings">
        <summary>{t('설정')}</summary>
        <label><input type="checkbox" checked={tests} onChange={
          /** 검증용 선택 해제 시 직업과 시드는 유지하고 첫 화로 돌아간다. */
          event => {
            const next = event.target.checked;
            const ok = storeTestMode(next);
            setStorageError(!ok);
            if (!ok) return;
            setTests(next);
            if (!next && isTestScenario(scenario)) setScenario(episodes[0]);
          }}/>{t('테스트 모드')}</label>
        {storageError && <p role="alert">{t('브라우저 저장소에 접근할 수 없습니다.')}</p>}
      </details>
      {invalid && !tests && isTestScenario(new URLSearchParams(location.search).get('scenario')) &&
        <p>{t('단기 모험과 이전 저장은 설정에서 테스트 모드를 켜면 열 수 있습니다.')}</p>}
      <fieldset>
        <legend>{t('플레이 방식')}</legend>
        <div className="modes">
          {(['adventure', 'classic'] as const).map(
            /** 두 플레이 방식에 같은 이름의 라디오 버튼을 제공한다. */
            key => <label key={key}>
            <input type="radio" name="mode" value={key} checked={key === mode} onChange={
                /** 모드를 바꾸며 호환되지 않는 시나리오 선택을 비운다. */
                () => {
                  setMode(key);
                  if (!supportsMode(selected, key)) setScenario('');
                }}/>
            <b>{key === 'classic' ? t('클래식') : t('모험')}</b>
            <small>{key === 'classic' ? t('턴제 · 위에서 보는 던전') : t('실시간 · 3D 1인칭 던전')}</small>
          </label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>{!field && hasStrollHeroes(scenario) ? t('직업 또는 지옥 마실 종족') : t('직업')}</legend>
        <div className="heroes">
          {heroes.map(/** 현재 시나리오에서 고를 수 있는 직업의 이름과 설명을 표시한다. */ cls => <label key={cls.id}>
            <input type="radio" name="hero" value={cls.id} checked={chosen?.id === cls.id} onChange={
              /** 번역된 이름과 별개로 직업 ID를 기억한다. */
              () => setHero(cls.id)}/>
            <img src={`./assets/dcss/actor/${cls.id}.png`} alt=""/>{localized(language, heroCopy, cls).name}
          </label>)}
        </div>
        <p>{chosen && localized(language, field ? fieldCopy : heroCopy, chosen).description}</p>
      </fieldset>
      <label htmlFor="journey">{t('시나리오')}</label>
      <select name={stroll ? undefined : 'scenario'} id="journey" value={practice ? 'hell_stroll' : scenario} onChange={
        /** 기본 시나리오 선택을 바꾸고 해당 직업 목록을 다시 계산하게 한다. */
        e => setScenario(e.target.value)}>
        {!selected && <option disabled value="">{t('이 모드에서 사용할 시나리오를 선택하세요')}</option>}
        {main.map(
          /** 지역·전장·층을 구별해 규모와 전용 모드 제한을 알린다. */
          sc => <option key={sc.id} value={sc.id}>
          {localized(language, scenarios, sc).name} · {count(language, sc.totalFloors, sc.graph ? '개 지역' : sc.id === 'hell_stroll' ? '개 전장' : '층')}{!sc.adventure && t(' (클래식 전용)')}{sc.classic === false && t(' (모험 전용)')}
        </option>)}
        {tests && <optgroup label={t('테스트 모드')}>{testScenarios.map(
          /** 설정을 켠 경우에만 지원하는 단기 시나리오를 표시한다. */
          id => {
            const sc = content.scenarios.get(id);
            return sc && supportsMode(sc, mode) && <option key={id} value={id}>{localized(language, scenarios, sc).name}</option>;
          })}</optgroup>}
      </select>
      {stroll && <>
        <label htmlFor="stage">{t('전편 또는 전장 연습')}</label>
        <select name="scenario" id="stage" value={scenario} onChange={
          /** 지옥 마실 전편 또는 개별 연습 ID를 제출값으로 정한다. */
          e => setScenario(e.target.value)}>
          <option value="hell_stroll">{t('전편 · 열 전장')}</option>
          {practices.map(
            /** 연습 번호와 전장 이름을 언어에 맞춰 표시한다. */
            stage => <option key={stage.id} value={stage.id}>{t('연습')} {stage.id.slice(-2)} · {language === 'en' ? fields.get(stage.id)?.[0] : stage.name}</option>)}
        </select>
      </>}
      <p>{selected && localized(language, scenarios, selected).description}</p>
      <label htmlFor="seed">{t('시드')}</label>
      <div className="seed-row">
        <input id="seed" name="seed" required maxLength={256} value={seed} onChange={
          /** 입력한 시드를 공백까지 그대로 유지한다. */
          e => setSeed(e.target.value)}/>
        <button type="button" onClick={
          /** 브라우저 난수로 32비트 정수 시드를 새로 제안한다. */
          () => setSeed(crypto.getRandomValues(new Uint32Array(1)).join(''))}>{t('무작위')}</button>
      </div>
      <p>{adventure ? t('WASD 이동 · 방향키 시점 · P 정지 · WebGL 2 필요') : t('방향키 이동 · M 메뉴 및 저장 불러오기 · ? 도움말')}</p>
      <button className="begin" disabled={!selected || !seed.trim()}>{t(practice ? '연습 시작' : adventure ? '모험 시작' : '클래식 시작')}</button>
      <small>{t('런 도중에는 플레이 방식을 바꿀 수 없습니다.')}</small>
      <ChronicleTable mode={mode} language={language} book={books[mode]}/>
      <AdventureHistory tests={tests} language={language} content={content}/>
    </form>
  </main>;
}
