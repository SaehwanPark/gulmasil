import { getNodeContentPack } from '../src/content/nodePack.ts';
import { trial } from './stroll/policy.ts';
import { run } from './stroll/run.ts';

const [scenarioId, classId, policy, seed, ...extra] = process.argv.slice(2);
if (extra.length) throw new Error('전장 종족 정책 시드 순서로 지정하세요.');
const spec = trial.parse({ scenarioId, classId, policy, seed });
const { summary, config, inputs, samples } = run(spec, getNodeContentPack());
console.log(JSON.stringify({ summary, config, inputs, samples }));
