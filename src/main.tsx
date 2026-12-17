import { isTestScenario } from './application/episodes.ts';
import { loadRunFromBrowser } from './platform/storage.ts';
import { adventureSlot } from './platform/adventureStorage.ts';
import { saveInfo } from './platform/saveInfo.ts';
import { testMode } from './platform/testMode.ts';
import { initialLanguage, labelDocument } from './i18n/language.ts';
import { message } from './i18n/messages.ts';
import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { getBrowserContentPack } from './content/browserPack.ts';
import { parseLaunch } from './application/launch.ts';
import { Start } from './ui/Start.tsx';
import './ui/styles.css';

const Adventure = lazy(/** 모험을 선택한 때만 실시간 화면과 관련 모듈을 불러온다. */ () => import('./adventure/Adventure.tsx'));
const Classic = lazy(
  /** 클래식 진입 시 턴제 UI를 비동기로 불러온다. */
  () => import('./ui/App.tsx').then(
    /** 이름을 붙여 내보낸 App을 React 지연 로딩의 기본 컴포넌트로 연결한다. */
    ({ App }) => ({ default: App })));
const query = new URLSearchParams(location.search);
const language = initialLanguage(query);
labelDocument(language);
const content = getBrowserContentPack();
const tests = testMode();
const resumeMode = query.get('mode');
const hiddenSave = !tests && query.get('resume') === '1' && (resumeMode === 'classic' || resumeMode === 'adventure') &&
  isTestScenario(saveInfo(resumeMode === 'classic' ? loadRunFromBrowser() : adventureSlot(), resumeMode)?.scenarioId);
const launch = hiddenSave ? undefined : parseLaunch(query, content, tests);
const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    {launch ? <Suspense fallback={message(language, '던전을 여는 중…')}>
      {launch.mode === 'adventure' ? <Adventure launch={launch}/> : <Classic launch={launch}/>}
    </Suspense> : <Start initial={language} content={content} invalid={query.has('mode')}/>}
  </StrictMode>,
);
