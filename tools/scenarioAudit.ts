import { equal } from 'node:assert/strict';
import { currentClockRules } from '../src/application/clockRules.ts';
import { supportsMode } from '../src/application/scenarioAccess.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practiceStage } from '../src/content/stroll.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { marchRoute } from './marchRoute.ts';
import { travel } from './stroll/travel.ts';
import { verifyAdventure } from './verifyAdventure.ts';

const pack = getNodeContentPack();

/** 기존 던전은 공개 탐색 정책을 쓴다. 영지와 전장은 경로를 아는 조건으로 분리한다. */
function journey(scenarioId: string) {
  if (scenarioId === 'mist_march') {
    const seed = 'survey-3', classId = 'warrior';
    return { seed, classId, policy: 'silver-fort', trial: marchRoute(seed, classId, 'silver', 'fort') };
  }
  const practice = practiceStage(scenarioId);
  if (practice || scenarioId === 'hell_stroll') {
    const seed = practice ? 'field-1' : 'route-1', classId = 'orc';
    const route = practice?.id ?? 'bonus';
    return { seed, classId, policy: route + '/clear', trial: travel({ seed, classId, route, aim: 'body' }, pack, 'clear') };
  }
  const seed = scenarioId === 'seven_citadels' ? 'storm-1' : 'audit-0', classId = 'warrior';
  return { seed, classId, policy: 'defensive', trial: simulateAdventure({
    scenario: scenarioId, hero: classId, seed, policy: 'defensive', delay: 0, rules: currentClockRules,
  }, pack, 6000) };
}

for (const scenario of pack.scenarios.values()) {
  if (!supportsMode(scenario, 'adventure')) continue;
  const { seed, classId, policy, trial } = journey(scenario.id);
  const result = verifyAdventure(pack, { scenarioId: scenario.id, classId, seed }, trial);
  console.log(JSON.stringify({ ...result, policy }));
  equal(result.status, 'victory', scenario.id);
}
