import { practices, practiceStage } from '../content/stroll.ts';
import { hasStrollHeroes, onlyStrollHeroes } from '../content/heroes.ts';
import { supportsMode } from '../application/scenarioAccess.ts';
import { AdventureHistory } from './AdventureHistory.tsx';
import { useState } from 'react';
import type { ContentPack } from '../content/schema.ts';
import type { Launch } from '../application/launch.ts';
import './start.css';

export function Start({ content, invalid }: { content: ContentPack; invalid: boolean }) {
  const [mode, setMode] = useState<Launch['mode']>('adventure');
  const [hero, setHero] = useState('warrior');
  const [scenario, setScenario] = useState('deep_campaign');
  const [seed, setSeed] = useState('abyss-0');
  const adventure = mode === 'adventure';
  const selected = content.scenarios.get(scenario);
  const practice = practiceStage(scenario);
  const stroll = practice || scenario === 'hell_stroll';
  const exclusive = onlyStrollHeroes(content, scenario);
  const heroes = exclusive ? [...content.courtHeroes?.values() ?? []] : [...content.classes.values(), ...(hasStrollHeroes(scenario) ? content.courtHeroes?.values() ?? [] : [])];
  const chosen = heroes.find(cls => cls.id === hero) ?? heroes[0];
  return <main className="start">
    <form method="get">
      <header><span>G U L M A S I L</span><h1>굴마실</h1><p>한 번의 탐험, 하나의 목숨</p></header>
      {invalid && <p role="alert">지원하지 않는 시작 설정입니다. 모드와 시나리오를 다시 선택하세요.</p>}
      <fieldset>
        <legend>플레이 방식</legend>
        <div className="modes">
          {(['adventure', 'classic'] as const).map(key => <label key={key}>
            <input type="radio" name="mode" value={key} checked={key === mode} onChange={() => {
              setMode(key);
              if (!supportsMode(selected, key)) setScenario('');
            }}/>
            <b>{key === 'classic' ? '클래식' : '모험'}</b>
            <small>{key === 'classic' ? '턴제 · 위에서 보는 던전' : '실시간 · 3D 1인칭 던전'}</small>
          </label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>{practice ? '연습 종족' : exclusive ? '종족' : hasStrollHeroes(scenario) ? '직업 또는 지옥 마실 종족' : '직업'}</legend>
        <div className="heroes">
          {heroes.map(cls => <label key={cls.id}>
            <input type="radio" name="hero" value={cls.id} checked={chosen?.id === cls.id} onChange={() => setHero(cls.id)}/>
            <img src={`./assets/dcss/actor/${cls.id}.png`} alt=""/>{cls.name}
          </label>)}
        </div>
        <p>{chosen?.description}</p>
      </fieldset>
      <label htmlFor="journey">시나리오</label>
      <select name={stroll ? undefined : 'scenario'} id="journey" value={practice ? 'hell_stroll' : scenario} onChange={e => setScenario(e.target.value)}>
        {!selected && <option disabled value="">이 모드에서 사용할 시나리오를 선택하세요</option>}
        {[...content.scenarios.values()].filter(sc => supportsMode(sc, mode) && !practiceStage(sc.id)).map(sc => <option key={sc.id} value={sc.id}>
          {sc.name} · {sc.totalFloors}{sc.graph ? '개 지역' : sc.id === 'hell_stroll' ? '개 전장' : '층'}{!sc.adventure && ' (클래식 전용)'}{sc.classic === false && ' (모험 전용)'}
        </option>)}
      </select>
      {stroll && <>
        <label htmlFor="stage">전편 또는 전장 연습</label>
        <select name="scenario" id="stage" value={scenario} onChange={e => setScenario(e.target.value)}>
          <option value="hell_stroll">전편 · 열 전장</option>
          {practices.map(stage => <option key={stage.id} value={stage.id}>연습 {stage.id.slice(-2)} · {stage.name}</option>)}
        </select>
      </>}
      <p>{selected?.description}</p>
      <label htmlFor="seed">시드</label>
      <div className="seed-row">
        <input id="seed" name="seed" required maxLength={256} value={seed} onChange={e => setSeed(e.target.value)}/>
        <button type="button" onClick={() => setSeed(crypto.getRandomValues(new Uint32Array(1)).join(''))}>무작위</button>
      </div>
      <p>{adventure ? 'WASD 이동 · 방향키 시점 · P 정지 · WebGL 2 필요' : '방향키 이동 · M 메뉴 및 저장 불러오기 · ? 도움말'}</p>
      <button className="begin" disabled={!selected || !seed.trim()}>{practice ? '연습' : adventure ? '모험' : '클래식'} 시작</button>
      <small>런 도중에는 플레이 방식을 바꿀 수 없습니다.</small>
      <AdventureHistory/>
    </form>
  </main>;
}
