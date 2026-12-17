import { equal } from 'node:assert/strict';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { run } from './stroll/run.ts';
import { heroes, hunt } from './stroll/wyvern.ts';
import { verifyAdventure } from './verifyAdventure.ts';
import { checkClockTransport, openAuditClient } from './verifyTransport.ts';

const pack = getNodeContentPack();
const client = await openAuditClient();
try {
  for (const classId of heroes) {
    // 같은 중정이라도 기본 공격과 기술 정책은 서로 다른 경로다. 정체·제한 시간도 그대로 재생한다.
    for (const policy of ['basic', 'tactical'] as const) {
      const spec = { scenarioId: 'practice_02', seed: 'court-1', classId } as const;
      const trial = run({ ...spec, policy }, pack);
      const result = verifyAdventure(pack, spec, trial);
      await checkClockTransport(client, pack, spec, trial, result);
      console.log(JSON.stringify({ ...result, policy, stop: trial.summary.stop }));
    }
    const spec = { scenarioId: 'seven_citadels', seed: 'storm-1', classId };
    const trial = hunt(classId, pack);
    const result = verifyAdventure(pack, spec, trial);
    await checkClockTransport(client, pack, spec, trial, result);
    const floor = getCurrentFloorState(trial.state.game);
    equal(floor.nodeId, 'sc_storm_1');
    equal(floor.enemies.some(e => e.form === 'wyvern'), false);
    console.log(JSON.stringify({ ...result, policy: 'hunt', hits: trial.hits.length }));
  }
} finally {
  await client.close();
}
