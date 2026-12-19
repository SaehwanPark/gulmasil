import { z } from 'zod';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { measurePortals } from './portalAudit.ts';

const pack = getNodeContentPack();
const scenario = 'forgotten_kingdom';
const hero = z.enum(['warrior', 'ranger', 'pyromancer', 'paladin', 'rogue']).parse(process.argv[2] ?? 'warrior');
const seed = z.string().min(1).max(256).parse(process.argv[3] ?? 'audit-0');
const rules = z.literal([66, 67, 68]).parse(Number(process.argv[4] ?? 68));
const start = startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, rules);

for (const [fork, middle, last, side] of [
  ['mine', 'lake', 'crimson_cathedral'], ['crypt', 'barracks', 'royal_gardens'],
  ['mine', 'city', 'crimson_cathedral'], ['crypt', 'city', 'royal_gardens'],
  ['mine', 'lake', 'royal_gardens', 'sunken_temple'],
  ['mine', 'city', 'royal_gardens', 'secret_vault'], ['crypt', 'city', 'crimson_cathedral', 'secret_vault'],
] as const) {
  const kingdomRoute = [fork + '_1', fork + '_2', middle, ...(side ? [side] : []),
    'royal_gate', last, 'kings_citadel'].map(id => 'fk_' + id);
  const { inputs, state, metrics } = simulateAdventure({ scenario, hero, seed, rules, kingdomRoute,
    policy: 'defensive', delay: 0 }, pack, 5500);
  const journey = measurePortals(start, state, inputs, pack);
  console.log(JSON.stringify({ version: ENGINE_VERSION, ...metrics, kingdomRoute, ...journey }));
}
