import { initialLanguage } from './language.ts';
import { english } from './english.ts';
import { contentCopy } from './content.ts';
import { fields, heroes, scenarios } from './launch.ts';
import type { ContentPack } from '../content/schema.ts';

/** A game runs in one document language. The start form changes it before navigation. */
export const inEnglish = typeof window !== 'undefined' && initialLanguage(new URLSearchParams(window.location.search)) === 'en';

/** Resolve old rendered names from the same definitions as the start screen. No mutation of the pack. */
export function launchNames(content: ContentPack) {
  const names = new Map<string, string>();
  for (const source of [...content.classes.values(), ...content.courtHeroes?.values() ?? []]) {
    names.set(source.name, heroes.get(source.id)?.name ?? source.name);
  }
  for (const source of content.scenarios.values()) {
    names.set(source.name, scenarios.get(source.id)?.name ?? source.name);
    const stage = fields.get(source.id);
    if (stage) names.set(source.description, stage[1] + ' · Practice with starting equipment.');
  }
  return names;
}

/** Technical terms are kept separate from player-supplied strings and stable IDs. */
const terms = new Map<string, string>([
  ...Object.entries(english),
  ...contentCopy.map(/** 콘텐츠 경로를 제외하고 한국어 표시명과 영문 대응을 사전에 넣는다. */ ([, ko, en]) => [ko, en] as const),
  ['방패 전사', 'Shield Warrior'], ['사냥꾼', 'Ranger'], ['화염 술사', 'Pyromancer'],
  ['독살자', 'Poisoner'], ['성기사', 'Paladin'], ['검사', 'Swordsman'],
  ['심연의 납골당: 고대 유물 회수', 'Abyssal Crypt · The Ancient Relic'],
  ['심연의 시련: 속공 돌파', 'Abyssal Gauntlet'], ['심층 캠페인: 삼구역 심연 돌파', 'Deep Campaign'],
  ['황금의 심연: 전설의 보고', 'Golden Abyss · Legendary Treasury'],
  ['잊힌 왕국: 갈림길의 성채', 'Forgotten Kingdom · Forked Paths'],
  ['마왕의 일곱 성채', 'Seven Citadels of the Demon King'], ['안개 너머의 영지', 'March Beyond the Mist'],
]);

/** Exact English order for source messages. Replace only grammatical counts, never arbitrary player text. */
function interpolate(pattern: string, args: readonly unknown[]) {
  return pattern.replace(/\{(\d+)\}( (?:actions|turns|ticks|places|cells|shards|targets|enemies|regions|crafts|hazards|floors|seals|slots)\b)?/g,
    /** 값이 정확히 1인 경우에만 알려진 영문 단위를 단수형으로 바꾼다. */
    (_, index: string, noun: string | undefined) => {
      const value = String(args[Number(index)]);
      if (value !== '1' || !noun) return value + (noun ?? '');
      return value + (noun === ' enemies' ? ' enemy' : noun.slice(0, -1));
    });
}

/** Escape game text before inserting it as a literal part of a message pattern. */
function escape(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Prefer specific forms such as recoil damage over the general terrain damage report.
const patterns = Object.entries(english).sort(
  /** 일반 사건보다 더 구체적인 긴 문장을 먼저 대조한다. */
  ([a], [b]) => b.length - a.length).flatMap(
  /** 변수 경계를 구분할 수 있는 문장만 길이가 제한된 전체 일치 패턴으로 만든다. */
  ([key, translation]) => {
  if (!key.includes('{0}') || /\}\{/.test(key)) return [];
  const parts = key.split(/\{\d+\}/);
  const pattern = new RegExp('^' + parts.map(escape).join('(.{1,256}?)') + '$');
  return [{ pattern, translation }];
});

const compounds = new RegExp([...terms.keys()].filter(
  /** 빈 문자열과 치환 구문을 복합 용어 검색에서 제외한다. */
  key => !key.includes('{') && key.trim())
  .sort(/** 부분 이름보다 긴 용어 전체를 우선 치환한다. */ (a, b) => b.length - a.length).map(escape).join('|'), 'gu');

/** Affixed gear, historic death reports and event summaries arrive as already composed display text. */
export function englishLabel(value: string): string {
  return translateStored(value, 0);
}

/** Bound recursion on malformed browser records. Only parse known game-owned text. */
function translateStored(value: string, depth: number): string {
  if (!/[가-힣]/.test(value)) return value;
  const exact = terms.get(value);
  if (exact !== undefined) return exact;
  if (depth >= 6 || value.length > 2048) return value;
  /** 저장 문구의 하위 항목을 번역할 때 재귀 깊이를 하나 늘린다. */
  const nested = (part: string) => translateStored(part, depth + 1);
  if (value.includes(' · ')) return value.split(' · ').map(nested).join(' · ');
  const damage = /^(.+?) 지속 피해로 사망 \(피해 (\d+)\)$/.exec(value);
  if (damage?.[1]) return 'Killed by ' + damage[1].split('의 ').map(nested).join('’s ') + ' over time (' + damage[2] + ' damage)';
  // Generated equipment descriptions list independent bonuses separated by commas.
  if (/^[^,]+[+-]\d+, /.test(value)) return value.split(', ').map(nested).join(', ');
  for (const { pattern, translation } of patterns) {
    const match = pattern.exec(value);
    if (match) return interpolate(translation, match.slice(1).map(nested));
  }
  for (const separator of [' → ', ', ']) {
    if (value.includes(separator)) return value.split(separator).map(nested).join(separator);
  }
  return value.replace(compounds, /** 알려진 게임 용어만 바꾸고 인식하지 못한 원문은 유지한다. */ word => terms.get(word) ?? word);
}

/** Only pass game-owned display values here. Callers keep seeds, key bindings and identifiers raw. */
export function label<T>(value: T): T | string {
  return inEnglish && typeof value === 'string' ? englishLabel(value) : value;
}

/** Translate static UI copy and arguments. A seed is opaque, even if it matches a game term. */
export function tr(key: keyof typeof english, ...args: readonly unknown[]): string {
  if (!inEnglish) return key.replace(/\{(\d+)\}/g,
    /** 한국어는 인수 순서대로 원문 자리표시자만 바꾼다. */
    (_, index: string) => String(args[Number(index)]));
  return interpolate(english[key], args.map(/** 시드 인수는 내부 용어와 같아도 번역 없이 전달한다. */ (value, index) =>
    key === '던전 탐색을 시작했습니다 (시드: {0}).' || key === '[{0}] 시드 "{1}"로 [{2}]을(를) 시작했습니다.' && index === 1
      ? value : label(value)));
}

/** 관문을 여는 최소 인장을 넘기면 선택 정복을 포함한 실제 개수를 표시한다. */
export function sealProgress(count: number, required: number | undefined) {
  if (!required) return '';
  return count > required ? tr(' · 인장 {0}개', count) : tr(' · 인장 {0}/{1}', count, required);
}
