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
  for (const [ko, en] of Object.entries(messages)) {
    expect(en.trim(), ko).not.toBe('');
    expect(en.match(/\{\d+\}/g)?.sort(), ko).toEqual(ko.match(/\{\d+\}/g)?.sort());
  }
  expect(message('en', '모험 규칙 {0}', 37)).toBe('Adventure ruleset 37');
  expect([0, 1, 2].map(n => count('en', n, '층'))).toEqual(['0 floors', '1 floor', '2 floors']);
});
