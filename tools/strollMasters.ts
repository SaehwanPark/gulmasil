import { z } from 'zod';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import { longbowTraces, mageTraces, swordTraces } from './stroll/masters.ts';
import { verifyAdventure } from './verifyAdventure.ts';
import { checkClockTransport, openAuditClient } from './verifyTransport.ts';

const [field, classId, transport] = z.tuple([
  z.enum(['prison', 'doors', 'fort']), z.enum(['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin']),
  z.literal('--stdio').optional(),
]).parse(process.argv.slice(2));
const { scenarioId, seed, traces } = {
  fort: { scenarioId: 'practice_09', seed: 'duel-1', traces: longbowTraces },
  doors: { scenarioId: 'practice_06', seed: 'duel-1', traces: mageTraces },
  prison: { scenarioId: 'practice_03', seed: 'duel-1', traces: swordTraces },
}[field];
const spec = { scenarioId, classId, seed };
const pack = getNodeContentPack();
const initial = startAdventure(createNewRun(seed, pack, undefined, scenarioId, classId), pack);
const client = transport && await openAuditClient();
try {
  for (const [trial, inputs] of Object.entries(traces(classId))) {
    const result = replayClock(initial, inputs, pack);
    if (!result.ok) throw new Error([trial, result.index, result.reason].join(' '));
    const { state } = result;
    const view = observeExperimentalClock(state, pack).observation;
    const checkpoint = verifyAdventure(pack, spec, { state, inputs });
    if (client) await checkClockTransport(client, pack, spec, { state, inputs }, checkpoint);
    const hits = state.publicEvents.filter(e => e.type === 'attacked' || e.type === 'barrier_blocked' ||
      e.type === 'actor_died' || e.type === 'item_picked_up');
    console.log(JSON.stringify({
      ...spec, version: ENGINE_VERSION, rules: state.rules, content: pack.version, trial, inputs, hits,
      at: state.timeMs, position: view.position, hp: view.player.hp, status: view.status, saveMs: checkpoint.saveMs,
    }));
  }
} finally {
  await client?.close();
}
