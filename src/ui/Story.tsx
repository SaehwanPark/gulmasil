import { useState, type ReactNode } from 'react';
import { sceneAt, type Discovery, type JourneyView, type Mode } from '../application/chronicle.ts';
import { episode, type Episode } from '../application/episodes.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import type { Language } from '../i18n/language.ts';
import { message } from '../i18n/messages.ts';
import { inEnglish } from '../i18n/presentation.ts';
import { sceneLine } from '../i18n/scenes.ts';
import { readBook } from '../platform/chronicle.ts';

const lang = inEnglish ? 'en' : 'ko';
const headings = { opening: '의뢰', area: '여정', bell: '진격의 종', finding: '발견', return: '귀환', ending: '결말' } as const;

/** 새로 발견한 장면만 자동으로 펼친다. 직접 정한 펼침·생략은 이번 원정에만 적용한다. */
export function useReading(mode: Mode) {
  /** 이번 원정에서 기록이 추가되더라도 읽던 문구가 갑자기 접히지 않게 한다. */
  function earlier() {
    return readBook(getBrowserContentPack(), mode)?.discoveries ?? [];
  }
  const [seen, setSeen] = useState(earlier);
  const [override, setOverride] = useState<boolean>();
  return {
    /** 같은 장소도 관문 개방·회수·탈출은 서로 다른 발견이다. */
    show([id, kind, place]: Discovery) {
      return override ?? !seen.some(/** 원정 시작 전에 얻었던 단서인지 확인한다. */
        ([other, type, key]) => id === other && kind === type && place === key);
    },
    setOverride,
    /** 클래식에서 페이지를 바꾸지 않고 새 원정 또는 이전 저장을 열 때 호출한다. */
    restart() {
      setSeen(earlier());
      setOverride(undefined);
    },
  };
}

export type Reading = ReturnType<typeof useReading>;

interface Passage {
  scenario: string;
  view: JourneyView;
  reading: Reading;
}

/** 원정 도중에는 현재 장소의 단서만, 탈출 뒤에는 실제 결말만 보여 준다. */
export function StoryPanel({ scenario, view, reading, children }: Passage & { children?: ReactNode }) {
  const id = episode(scenario);
  if (!id || view.status !== 'playing' && view.status !== 'victory') return null;
  const pack = getBrowserContentPack();
  const scene = sceneAt(pack, id, view);
  const start = pack.scenarios.get(id)?.graph?.startNodeId ?? '1';
  const intro = scene[1] === 'area' && scene[2] === start;
  const opening = intro && sceneLine([id, 'opening', ''], lang);
  const text = sceneLine(scene, lang);
  if (!opening && !text) return null;
  const open = reading.show(scene);
  const t = message.bind(null, lang);
  return <div className="story">
    <button type="button" aria-expanded={open} onClick={
      /** 연출만 바꾸고 시계와 턴에는 명령을 보내지 않는다. */ () => reading.setOverride(!open)}>
      {t(intro ? '의뢰' : headings[scene[1]])} · {t(open ? '이야기 생략' : '이야기 펼치기')}
    </button>
    {open && <div aria-live="polite">
      {opening && <p>{opening}</p>}
      {text && <p>{text}</p>}
    </div>}
    {intro && children}
  </div>;
}

/** 전투 안내가 비어 있을 때만 짧은 단서를 표시한다. 정지 화면과 연대기에서는 시간 제한 없이 읽는다. */
export function SceneCue({ scenario, view, reading, timeMs, quiet }: Passage & { timeMs: number; quiet: boolean }) {
  const [entered] = useState(timeMs);
  const id = episode(scenario);
  if (!id || !quiet || timeMs - entered >= 9000) return null;
  const scene = sceneAt(getBrowserContentPack(), id, view);
  const text = reading.show(scene) && sceneLine(scene, lang);
  return text ? <p className="scene-cue">{text}</p> : null;
}

/** 실제로 본 문구만 모아 보여 준다. 앞 이야기를 읽거나 지난 순위에 이름이 있어도 새 단서를 만들지 않는다. */
export function StoryArchive({ id, discoveries, language }: { id: Episode; discoveries: Discovery[]; language: Language }) {
  const lines = discoveries.flatMap(/** 다른 화와 문구 없는 장소는 제외한다. */ entry => {
    const text = entry[0] === id && sceneLine(entry, language);
    return text ? [{ entry, text }] : [];
  });
  if (!lines.length) return null;
  return <details className="story-archive">
    <summary>{message(language, '발견한 이야기')} · {lines.length}</summary>
    <dl>{lines.map(/** 실제 발견한 순서를 유지하며 화 안에서 장면과 장소로 구분한다. */
      ({ entry, text }) => <div key={entry.join('/')}>
        <dt>{message(language, headings[entry[1]])}</dt><dd>{text}</dd>
      </div>)}</dl>
  </details>;
}
