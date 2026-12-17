export type Language = 'ko' | 'en';

export const selectionEnabled = import.meta.env.VITE_GULMASIL_LANGUAGE === '1';
const key = 'gulmasil:language';

/** Only accept known values, including when storage is blocked or contains an obsolete setting. */
export function initialLanguage(query: URLSearchParams): Language {
  if (!selectionEnabled) return 'ko';
  const requested = query.get('lang');
  if (requested === 'ko' || requested === 'en') return requested;
  try { return localStorage.getItem(key) === 'en' ? 'en' : 'ko'; }
  catch { return 'ko'; }
}

/** On a read-only origin the form and resume links still carry the user's choice. */
export function selectLanguage(language: Language) {
  try { localStorage.setItem(key, language); } catch { /* The URL remains usable. */ }
  const url = new URL(location.href);
  url.searchParams.set('lang', language);
  history.replaceState(history.state, '', url);
  labelDocument(language);
}

/** Keep screen readers and the browser tab in step with the visible language. */
export function labelDocument(language: Language) {
  document.documentElement.lang = language;
  document.title = language === 'en' ? 'Gulmasil' : '굴마실 · Gulmasil';
}
