import { equal } from 'node:assert/strict';
import { currentClockRules } from '../src/application/clockRules.ts';
import { practices } from '../src/content/stroll.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { travel } from './stroll/travel.ts';
import { run } from './stroll/run.ts';
import { heroes, hunt } from './stroll/wyvern.ts';
import { verifyAdventure } from './verifyAdventure.ts';
import { checkClockTransport, openAuditClient } from './verifyTransport.ts';

const pack = getNodeContentPack();
const client = await openAuditClient();

/** 정식 규칙으로 새로 출발한 경우만 양쪽 저장과 실제 표준 입출력 전송을 함께 검사한다. */
async function verify(spec: Parameters<typeof verifyAdventure>[1], trial: Parameters<typeof verifyAdventure>[2]) {
  const result = verifyAdventure(pack, spec, trial);
  await checkClockTransport(client, pack, spec, trial, result);
  return result;
}

try {
  // 연대기에서 보상 생략 시 패배한 전사의 같은 시드다. 돌진 예고에 반응하는 정책만 바꾼다.
  const gate = { scenarioId: 'forgotten_kingdom', seed: 'storm-1', classId: 'warrior' } as const;
  const policy = 'exploration_focused';
  const route = simulateAdventure({ scenario: gate.scenarioId, seed: gate.seed, hero: gate.classId,
    policy, rules: currentClockRules, delay: 0, skipSideRewards: true }, pack, 6000);
  const { eventLog, visitedNodeIds } = route.state.game;
  const encounters = eventLog.filter(e => e.type === 'encounter_resolved');
  equal(encounters.every(e => e.choiceId === 'ignore'), true);
  equal(visitedNodeIds?.some(id => id === 'fk_sunken_temple' || id === 'fk_secret_vault'), false);
  const escape = await verify(gate, route);
  equal(escape.status, 'victory');
  console.log(JSON.stringify({ ...escape, policy, ignored: encounters.length }));

  for (const classId of heroes) {
    // 전장 지식을 가진 경로는 제약 정책이 멈춘 곳에도 실제 탈출 입력이 존재하는지 별도로 검사한다.
    for (const { id } of practices) {
      const spec = { scenarioId: id, seed: 'court-1', classId };
      const trial = travel({ classId, route: id, aim: 'body', seed: spec.seed }, pack, 'clear');
      const result = await verify(spec, trial);
      equal(result.status, 'victory', id + '/' + classId);
      console.log(JSON.stringify({ ...result, policy: 'body/clear' }));
    }
    // 같은 중정이라도 기본 공격과 기술 정책은 서로 다른 경로다. 정체·제한 시간도 그대로 재생한다.
    for (const policy of ['basic', 'tactical'] as const) {
      const spec = { scenarioId: 'practice_02', seed: 'court-1', classId } as const;
      const trial = run({ ...spec, policy }, pack);
      const result = await verify(spec, trial);
      console.log(JSON.stringify({ ...result, policy, stop: trial.summary.stop }));
    }
    const spec = { scenarioId: 'seven_citadels', seed: 'storm-1', classId };
    const trial = hunt(classId, pack);
    const result = await verify(spec, trial);
    const floor = getCurrentFloorState(trial.state.game);
    equal(floor.nodeId, 'sc_storm_1');
    equal(floor.enemies.some(e => e.form === 'wyvern'), false);
    console.log(JSON.stringify({ ...result, policy: 'hunt', hits: trial.hits.length }));
  }
} finally {
  await client.close();
}
