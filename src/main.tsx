import { initialLanguage, labelDocument } from './i18n/language.ts';
import { message } from './i18n/messages.ts';
import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { getBrowserContentPack } from './content/browserPack.ts';
import { parseLaunch } from './application/launch.ts';
import { Start } from './ui/Start.tsx';
import './ui/styles.css';

const Adventure = lazy(() => import('./adventure/Adventure.tsx'));
const Classic = lazy(() => import('./ui/App.tsx').then(({ App }) => ({ default: App })));
const query = new URLSearchParams(location.search);
const language = initialLanguage(query);
labelDocument(language);
const content = getBrowserContentPack();
const launch = parseLaunch(query, content);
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
