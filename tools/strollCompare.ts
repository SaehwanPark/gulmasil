import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { pair, plan } from './stroll/compare.ts';
import { digest, measure } from './stroll/metrics.ts';
import { run } from './stroll/run.ts';

const [file, previous, ...extra] = process.argv.slice(2);
if (!file || extra.length) throw new Error('사용법: tools/strollCompare.ts PLAN.json [BASE.json]');
/**
 * 계획이나 기준 JSON을 검증 전 값으로 읽는다.
 * @throws Error - 파일을 읽지 못하거나 JSON 구문이 잘못된 경우.
 */
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const spec = plan.parse(read(file));
const pack = getNodeContentPack();
/** 비교 보고서에 기록할 리비전과 작업 트리 변경을 Git에서 읽는다. */
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const controller = digest(['policy', 'run', 'metrics', 'compare'].map(
  /** 정책·실행·집계·비교의 소스 원문을 해시에 넣어 주석까지 같은 제어기끼리만 대조한다. */
  name => readFileSync('tools/stroll/' + name + '.ts', 'utf8')));
const revision = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain', '--', 'src', 'content', 'tools');
const results: ReturnType<typeof measure>[] = [];
for (const scenarioId of spec.scenes) for (const seed of spec.seeds) {
  for (const classId of spec.heroes) for (const policy of spec.policies) {
    results.push(measure(run({ scenarioId, seed, classId, policy }, pack)));
  }
}
/** 요청한 중단 사유로 끝난 전체 실행 수를 구한다. */
const count = (status: string) => results.filter(
  /** 요약의 종료 원인이 집계 대상과 일치하는 실행만 고른다. */
  r => r.summary.stop === status).length;
const totals = {
  planned: spec.scenes.length * spec.seeds.length * spec.heroes.length * spec.policies.length,
  executed: results.length, finished: count('victory') + count('defeat'),
  collected: results.filter(
    /** 탈출하지 못한 경우에도 유물을 얻은 실행은 별도 집계한다. */
    r => r.phases.collectedBy !== null).length,
  victory: count('victory'), defeat: count('defeat'), timeout: count('timeout'), rejected: count('rejected'),
  stalled: count('stalled'), unsupported: count('unsupported'), confirmedBlocks: null,
  layouts: new Set(results.map(/** 시드명과 별개로 실제 시작 배치 해시를 추린다. */ r => r.start.layout)).size,
  conditions: new Set(results.map(/** 배치에 플레이어와 초기 시선을 포함한 시작 조건을 비교한다. */ r => r.start.condition)).size,
};
const report = { revision, dirty, controller, plan: spec, totals, results };
const comparison = previous ? pair(read(previous), report) : undefined;
console.log(JSON.stringify({ ...report, comparison }));
