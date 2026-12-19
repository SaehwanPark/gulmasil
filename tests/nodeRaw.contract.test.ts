import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { loadBaseRaw } from '../src/content/nodeRaw.ts';
import { buildContentPack } from '../src/content/schema.ts';
import { FORGOTTEN_KINGDOM_A0_SCENARIO_ID, getForgottenKingdomA0ContentPack } from './fixtures/forgottenKingdomA0.ts';
import { GOLDEN_ABYSS_B0_SCENARIO_ID, getGoldenAbyssB0ContentPack } from './fixtures/goldenAbyssB0.ts';
import { SEVEN_CITADELS_D0_SCENARIO_ID, getSevenCitadelsD0ContentPack } from './fixtures/sevenCitadelsD0.ts';

it('시나리오별 변형은 기본 원문이나 다른 캐시의 시나리오 목록에 섞이지 않는다', () => {
  const raw = loadBaseRaw();
  const base = buildContentPack(raw);
  const ids = [...base.scenarios.keys()];
  expect(ids).toContain('crypt_relic');
  expect(ids).not.toContain('hell_stroll');
  expect(ids).not.toContain('adventure_probe');

  for (const [id, load] of [
    [FORGOTTEN_KINGDOM_A0_SCENARIO_ID, getForgottenKingdomA0ContentPack],
    [GOLDEN_ABYSS_B0_SCENARIO_ID, getGoldenAbyssB0ContentPack],
    [SEVEN_CITADELS_D0_SCENARIO_ID, getSevenCitadelsD0ContentPack],
  ] as const) {
    expect([...load().scenarios.keys()]).toEqual([...ids, id]);
    expect(getNodeContentPack().scenarios.has(id)).toBe(false);
  }
  const fresh = loadBaseRaw();
  expect(fresh).not.toBe(raw);
  expect(fresh).toStrictEqual(raw);
});
