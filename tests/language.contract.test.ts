import { englishLabel } from '../src/i18n/presentation.ts';
import { english } from '../src/i18n/english.ts';
import { contentCopy } from '../src/i18n/content.ts';
import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { fields, heroes, scenarios } from '../src/i18n/launch.ts';
import { count, message, messages } from '../src/i18n/messages.ts';

it('정식 팩과 시작 화면의 직업·종족·전장 ID와 치환 자리가 서로 일치한다',
  /** 번역된 첫 화면의 선택지 누락과 인수 자리, 영어 단복수 오류를 검출한다. */
  () => {
    const content = getNodeContentPack();
    expect(new Set(heroes.keys())).toEqual(new Set([...content.classes.keys(), ...content.courtHeroes?.keys() ?? []]));
    expect(new Set(scenarios.keys())).toEqual(new Set(content.scenarios.keys()));
    expect(new Set(fields.keys())).toEqual(new Set(practices.map(
      /** 연습 전장의 번역 키를 실제 정의 순서와 대조한다. */
      stage => stage.id)));
    for (const { name, id } of [...content.classes.values(), ...content.courtHeroes?.values() ?? []]) {
      expect(englishLabel(name), id).toBe(heroes.get(id)?.name);
    }
    for (const { name, id } of content.scenarios.values()) {
      expect(englishLabel(name), id).toBe(scenarios.get(id)?.name);
    }
    for (const [ko, en] of [...Object.entries(english), ...Object.entries(messages)]) {
      expect(en, ko).not.toMatch(/[가-힣]|^$/);
      expect(en.match(/\{\d+\}/g)?.sort(), ko).toEqual(ko.match(/\{\d+\}/g)?.sort());
    }
    expect(message('en', '모험 규칙 {0}', 37)).toBe('Adventure ruleset 37');
    expect([0, 1, 2].map(
      /** 0층·1층·여러 층에서 영어 단위를 각각 조합한다. */
      n => count('en', n, '층'))).toEqual(['0 floors', '1 floor', '2 floors']);
  });

it('정의 ID별 이름·설명·경로·선택지와 원문의 변경을 검사한다',
  /** 콘텐츠 문구를 경로별로 소거해 번역 누락과 원문 불일치를 모두 찾는다. */
  () => {
    const pack = getNodeContentPack();
    const source = new Map<string, string>();
    /** 중첩 정의의 한글 문자열을 모으고 개체에 ID가 있으면 배열 위치보다 ID를 우선한다. */
    function collect(path: string, value: unknown) {
      if (typeof value === 'string' && /[가-힣]/.test(value)) source.set(path, value);
      if (value && typeof value === 'object') {
        const entries: [string, unknown][] = Object.entries(value);
        for (const [key, child] of entries) {
          const id = child && typeof child === 'object' && 'id' in child && typeof child.id === 'string' ? child.id : key;
          collect(path + '.' + id, child);
        }
      }
    }
    const definitionsByType: [string, unknown][] = Object.entries(pack);
    for (const [type, definitions] of definitionsByType) {
      if (!(definitions instanceof Map) || type === 'classes' || type === 'courtHeroes') continue;
      const byId: ReadonlyMap<string, unknown> = definitions;
      for (const [id, definition] of byId) {
        const path = type + '.' + id;
        collect(path, definition);
        if (type === 'scenarios') {
          source.delete(path + '.name');
          source.delete(path + '.description');
        }
      }
    }
    for (const [id, ko, en] of contentCopy) {
      expect(source.get(id), id).toBe(ko);
      expect(englishLabel(ko), id).toBe(en);
      expect(en, id).not.toMatch(/[가-힣]|^$/);
      source.delete(id);
    }
    expect([...source.keys()]).toEqual([]);
  });

it.each([
  ['↗ [보스] 광산 수호자 · −5 HP', '↗ [Boss] Mine Guardian · −5 HP'],
  ['[정예:광폭] 오크 전사 #1', '[Elite · Berserk] Orc Warrior #1'],
  ['고블린 궁수의 중독 지속 피해로 사망 (피해 2)', 'Killed by Goblin Archer’s Poison over time (2 damage)'],
  ['정밀의 강철 검 (흡혈의)', 'Precise Steel Sword (Vampiric)'],
  ['원거리 위력 +6, 민첩 +2, 적중 시 20% 기절(1턴)', 'Ranged power +6, DEX +2, 20% chance of Stun for 1 turn on hit'],
  ['재련 조각이 부족합니다 (필요: 8, 보유: 3).', 'Not enough shards (need 8, have 3).'],
  ['호환되지 않는 저장 버전입니다 (저장: v3, 현재: v7).', 'Incompatible save version (saved v3, current v7).'],
  ['탈출 성공 · 인장 3개 · 첫 방문 순서 은광 → 광산촌', 'Escaped · Seals 3 · First visits · Silver Mine → Mining Village'],
])('기존 표시 문자열을 읽을 때 문장 순서와 수치를 보존한다 · %s',
  /** 저장된 한국어 표시 문장을 그대로 읽어 치환 순서까지 기대하는 영어와 대조한다. */
  (ko, en) => {
    expect(englishLabel(ko)).toBe(en);
  });
