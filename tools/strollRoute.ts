import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { pressure } from './stroll/pressure.ts';
import { hero } from './stroll/policy.ts';
import { aim, movement, route, travel } from './stroll/travel.ts';

const options = z.tuple([hero, route, z.enum(['summary', 'trace', 'pressure']), aim.optional(), movement.optional()]);
const [classId, path, format, target = 'body', mode] = options.parse(process.argv.slice(2));
const seed = path.startsWith('practice_') ? 'battle-1' : 'route-1';
const pack = getNodeContentPack();
const { initial, inputs, summary } = travel({ classId, route: path, aim: target, seed }, pack, mode);
const result = format === 'trace' ? inputs : format === 'pressure' ? pressure(initial, inputs, pack)
  : { ...summary, count: inputs.length };
console.log(JSON.stringify(result));
