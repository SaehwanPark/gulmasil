import { deepStrictEqual, ok } from 'node:assert/strict';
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
const rules = z.literal([66, 67, 68, 69]).parse(Number(process.argv[4] ?? 69));
const start = startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, rules);

for (const [fork, middle, last, side] of [
  ['mine', 'lake', 'crimson_cathedral'], ['crypt', 'barracks', 'royal_gardens'],
  ['mine', 'city', 'crimson_cathedral'], ['crypt', 'city', 'royal_gardens'],
  ['mine', 'lake', 'royal_gardens', 'sunken_temple'],
  ['mine', 'city', 'royal_gardens', 'secret_vault'], ['crypt', 'city', 'crimson_cathedral', 'secret_vault'],
  ['mine', 'lake', 'royal_gardens'], ['crypt', 'barracks', 'crimson_cathedral'],
  ['crypt', 'city', 'crimson_cathedral'], ['mine', 'city', 'royal_gardens'],
  ['mine', 'lake', 'crimson_cathedral', 'sunken_temple'],
  ['mine', 'city', 'crimson_cathedral', 'secret_vault'], ['crypt', 'city', 'royal_gardens', 'secret_vault'],
] as const) {
  const kingdomRoute = [fork + '_1', fork + '_2', middle, ...(side ? [side] : []),
    'royal_gate', last, 'kings_citadel'].map(id => 'fk_' + id);
  const { inputs, state, metrics } = simulateAdventure({ scenario, hero, seed, rules, kingdomRoute,
    policy: 'defensive', delay: 0 }, pack, 5500);
  const journey = measurePortals(start, state, inputs, pack);
  // 도중에 쓰러지면 방문한 부분만 검사한다. 관문을 살펴본 것만으로는 다른 분기를 생성하면 안 된다.
  const planned = ['fk_entrance', ...kingdomRoute];
  const visited = [...new Set(journey.regions.map(region => region.node))];
  deepStrictEqual(visited, metrics.status === 'victory' ? planned : planned.slice(0, visited.length));
  deepStrictEqual(state.game.floors.map(f => f.nodeId), visited);
  ok(inputs.every(input => input.command !== 'jump'), '지상 경로에서 도약 사용');
  console.log(JSON.stringify({ version: ENGINE_VERSION, ...metrics, kingdomRoute, ...journey }));
}
