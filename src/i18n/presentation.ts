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
  ...contentCopy.map(([, ko, en]) => [ko, en] as const),
  ['방패 전사', 'Shield Warrior'], ['사냥꾼', 'Ranger'], ['화염 술사', 'Pyromancer'],
  ['독살자', 'Poisoner'], ['성기사', 'Paladin'],
  ['심연의 납골당: 고대 유물 회수', 'Abyssal Crypt · The Ancient Relic'],
  ['심연의 시련: 속공 돌파', 'Abyssal Gauntlet'], ['심층 캠페인: 삼구역 심연 돌파', 'Deep Campaign'],
  ['황금의 심연: 전설의 보고', 'Golden Abyss · Legendary Treasury'],
  ['잊힌 왕국: 갈림길의 성채', 'Forgotten Kingdom · Forked Paths'],
  ['마왕의 일곱 성채', 'Seven Citadels of the Demon King'], ['안개 너머의 영지', 'March Beyond the Mist'],
]);

/** Exact English order for source messages. Replace only grammatical counts, never arbitrary player text. */
function interpolate(pattern: string, args: readonly unknown[]) {
  return pattern.replace(/\{(\d+)\}( (?:actions|turns|ticks|places|cells|shards|targets|enemies|regions|crafts|hazards|floors|seals|slots)\b)?/g,
    (_, index: string, noun: string | undefined) => {
      const value = String(args[Number(index)]);
      if (value !== '1' || !noun) return value + (noun ?? '');
      return value + (noun === ' enemies' ? ' enemy' : noun.slice(0, -1));
    });
}

/** Match only messages serialized by the engine. Each capture is formatted once, after matching. */
function escape(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Prefer specific forms such as recoil damage over the general terrain damage report.
const patterns = Object.entries(english).sort(([a], [b]) => b.length - a.length).flatMap(([key, translation]) => {
  if (!key.includes('{0}') || /\}\{/.test(key)) return [];
  const parts = key.split(/\{\d+\}/);
  const pattern = new RegExp('^' + parts.map(escape).join('(.{1,256}?)') + '$');
  return [{ pattern, translation }];
});

const compounds = new RegExp([...terms.keys()].filter(key => !key.includes('{') && key.trim())
  .sort((a, b) => b.length - a.length).map(escape).join('|'), 'gu');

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
  return value.replace(compounds, word => terms.get(word) ?? word);
}

/** Only pass game-owned display values here. Callers keep seeds, key bindings and identifiers raw. */
export function label<T>(value: T): T | string {
  return inEnglish && typeof value === 'string' ? englishLabel(value) : value;
}

/** Translate static UI copy and arguments. A seed is opaque, even if it matches a game term. */
export function tr(key: keyof typeof english, ...args: readonly unknown[]): string {
  if (!inEnglish) return key.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)]));
  return interpolate(english[key], args.map((value, index) =>
    key === '던전 탐색을 시작했습니다 (시드: {0}).' || key === '[{0}] 시드 "{1}"로 [{2}]을(를) 시작했습니다.' && index === 1
      ? value : label(value)));
}
