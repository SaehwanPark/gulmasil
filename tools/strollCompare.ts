import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { pair, plan } from './stroll/compare.ts';
import { digest, measure } from './stroll/metrics.ts';
import { run } from './stroll/run.ts';

const [file, previous, ...extra] = process.argv.slice(2);
if (!file || extra.length) throw new Error('사용법: tools/strollCompare.ts PLAN.json [BASE.json]');
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const spec = plan.parse(read(file));
const pack = getNodeContentPack();
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const controller = digest(['policy', 'run', 'metrics', 'compare'].map(name => readFileSync('tools/stroll/' + name + '.ts', 'utf8')));
const revision = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain', '--', 'src', 'content', 'tools');
const results: ReturnType<typeof measure>[] = [];
for (const scenarioId of spec.scenes) for (const seed of spec.seeds) {
  for (const classId of spec.heroes) for (const policy of spec.policies) {
    results.push(measure(run({ scenarioId, seed, classId, policy }, pack)));
  }
}
const count = (status: string) => results.filter(r => r.summary.stop === status).length;
const totals = {
  planned: spec.scenes.length * spec.seeds.length * spec.heroes.length * spec.policies.length,
  executed: results.length, finished: count('victory') + count('defeat'),
  collected: results.filter(r => r.phases.collectedBy !== null).length,
  victory: count('victory'), defeat: count('defeat'), timeout: count('timeout'), rejected: count('rejected'),
  stalled: count('stalled'), unsupported: count('unsupported'), confirmedBlocks: null,
  layouts: new Set(results.map(r => r.start.layout)).size,
  conditions: new Set(results.map(r => r.start.condition)).size,
};
const report = { revision, dirty, controller, plan: spec, totals, results };
const comparison = previous ? pair(read(previous), report) : undefined;
console.log(JSON.stringify({ ...report, comparison }));
