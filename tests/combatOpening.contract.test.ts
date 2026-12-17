import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { measure } from '../tools/stroll/metrics.ts';
import { opening } from '../tools/stroll/opening.ts';
import { run } from '../tools/stroll/run.ts';

const pack = getNodeContentPack();
it.each([
  ['practice_02', 'warrior', { firstHit: 3030, firstTaken: 4400, lead: 31, hits: 11, contacts: 10 }],
  ['practice_03', 'rogue', { firstHit: 2950, firstTaken: 2950, lead: 0, approach: 0 }],
  ['practice_08', 'warrior', { firstHit: null, kill: null, firstTaken: 8250, lossPercent: 6.25 }],
] as const)('%s %s의 선제 피해에서 동시 피격과 미처치를 구분한다', (scenarioId, classId, expected) => {
  const result = run({ scenarioId, classId, seed: 'court-1', policy: 'basic' }, pack, 30000, 38);
  expect(opening(result, measure(result), pack)).toMatchObject(expected);
});
