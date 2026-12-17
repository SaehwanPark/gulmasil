import { english } from '../src/i18n/english.ts';
import { contentCopy } from '../src/i18n/content.ts';
import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { fields, heroes, scenarios } from '../src/i18n/launch.ts';
import { count, message, messages } from '../src/i18n/messages.ts';

it('정식 팩과 시작 화면의 직업·종족·전장 ID와 치환 자리가 서로 일치한다', () => {
  const content = getNodeContentPack();
  expect(new Set(heroes.keys())).toEqual(new Set([...content.classes.keys(), ...content.courtHeroes?.keys() ?? []]));
  expect(new Set(scenarios.keys())).toEqual(new Set(content.scenarios.keys()));
  expect(new Set(fields.keys())).toEqual(new Set(practices.map(stage => stage.id)));
  for (const [ko, en] of Object.entries({ ...english, ...messages })) {
    expect(en, ko).not.toMatch(/[가-힣]/);
    expect(en.match(/\{\d+\}/g)?.sort(), ko).toEqual(ko.match(/\{\d+\}/g)?.sort());
  }
  expect(message('en', '모험 규칙 {0}', 37)).toBe('Adventure ruleset 37');
  expect([0, 1, 2].map(n => count('en', n, '층'))).toEqual(['0 floors', '1 floor', '2 floors']);
});

it('정의 ID별 이름·설명·경로·선택지와 원문의 변경을 검사한다', () => {
  const pack = getNodeContentPack();
  const source = new Map<string, string>();
  function collect(path: string, value: unknown) {
    if (typeof value === 'string' && /[가-힣]/.test(value)) source.set(path, value);
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries<unknown>(value)) {
        const id = child && typeof child === 'object' && 'id' in child && typeof child.id === 'string' ? child.id : key;
        collect(path + '.' + id, child);
      }
    }
  }
  for (const [type, definitions] of Object.entries<unknown>(pack)) {
    if (!(definitions instanceof Map) || type === 'classes' || type === 'courtHeroes') continue;
    for (const [id, definition] of definitions) {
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
    expect(en, id).not.toMatch(/[가-힣]|^$/);
    source.delete(id);
  }
  expect([...source.keys()]).toEqual([]);
});
