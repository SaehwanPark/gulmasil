import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import type { Mode } from '../src/application/chronicle.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure, type Trial } from './clockPolicy.ts';
import { measurePortals } from './portalAudit.ts';
import { simulateRun, type PolicyName } from './playtest.ts';

const pack = getNodeContentPack();
const scenario = 'seven_citadels';
const limit = 6000;
type Timing = 'react' | 'run';
type Route = [mode: Mode, hero: string, seed: string, order: [string, string, string, string],
  policy?: PolicyName, timing?: Timing | undefined, revised?: Timing];

// 탈출 사례를 선별한 재현 목록이다. 생존율이나 직업 간 강약을 추정하는 표본으로 쓰지 않는다.
const routes: Route[] = [
  ['adventure', 'warrior', 'storm-1', ['bone', 'steel', 'storm', 'viper']],
  ['classic', 'warrior', 'audit-1', ['bone', 'steel', 'storm', 'viper']],
  ['adventure', 'ranger', 'journey-2', ['steel', 'storm', 'flame', 'bone']],
  ['classic', 'ranger', 'audit-0', ['steel', 'storm', 'flame', 'bone']],
  ['adventure', 'warrior', 'siege-0', ['viper', 'flame', 'bone', 'steel']],
  ['classic', 'warrior', 'audit-1', ['steel', 'bone', 'viper', 'flame']],
  ['adventure', 'warrior', 'storm-1', ['flame', 'bone', 'storm', 'viper'], 'defensive', 'react', 'run'],
  ['classic', 'ranger', 'journey-2', ['bone', 'viper', 'flame', 'storm']],
  ['adventure', 'ranger', 'journey-2', ['steel', 'storm', 'viper', 'flame']],
  ['classic', 'warrior', 'audit-1', ['steel', 'storm', 'viper', 'flame']],
  ['adventure', 'warrior', 'siege-0', ['steel', 'storm', 'wraith', 'bone']],
  ['classic', 'ranger', 'audit-0', ['steel', 'storm', 'wraith', 'bone']],
  ['adventure', 'warrior', 'storm-1', ['viper', 'wraith', 'bone', 'steel']],
  ['classic', 'ranger', 'audit-0', ['viper', 'wraith', 'bone', 'steel']],
  ['adventure', 'ranger', 'journey-2', ['wraith', 'bone', 'storm', 'viper']],
  ['classic', 'pyromancer', 'journey-2', ['wraith', 'bone', 'storm', 'viper']],
  ['adventure', 'ranger', 'journey-2', ['steel', 'storm', 'viper', 'wraith']],
  ['classic', 'ranger', 'audit-0', ['steel', 'storm', 'viper', 'wraith']],
  ['adventure', 'warrior', 'siege-0', ['steel', 'flame', 'wraith', 'bone']],
  ['classic', 'pyromancer', 'audit-0', ['steel', 'bone', 'flame', 'wraith']],
  ['adventure', 'warrior', 'siege-3', ['flame', 'wraith', 'bone', 'storm']],
  ['classic', 'ranger', 'audit-0', ['bone', 'wraith', 'flame', 'storm']],
  ['adventure', 'paladin', 'audit-0', ['wraith', 'steel', 'storm', 'flame']],
  ['classic', 'pyromancer', 'journey-2', ['wraith', 'steel', 'storm', 'flame']],
  ['adventure', 'warrior', 'siege-2', ['bone', 'viper', 'flame', 'wraith']],
  ['classic', 'pyromancer', 'journey-2', ['bone', 'viper', 'flame', 'wraith']],
  ['adventure', 'ranger', 'journey-2', ['viper', 'flame', 'wraith', 'steel']],
  ['classic', 'ranger', 'siege-3', ['viper', 'flame', 'wraith', 'steel']],
  ['adventure', 'warrior', 'storm-1', ['flame', 'wraith', 'storm', 'viper'], 'defensive', 'react', 'run'],
  ['classic', 'ranger', 'storm-1', ['viper', 'wraith', 'storm', 'flame'], 'aggressive'],
  ['adventure', 'warrior', 'siege-2', ['gold', 'bone', 'steel', 'storm']],
  ['classic', 'pyromancer', 'audit-6', ['gold', 'steel', 'bone', 'storm']],
  ['adventure', 'warrior', 'storm-1', ['bone', 'steel', 'viper', 'gold']],
  ['classic', 'rogue', 'siege-4', ['bone', 'steel', 'viper', 'gold']],
  ['adventure', 'warrior', 'siege-7', ['storm', 'viper', 'gold', 'bone'], 'defensive', 'run'],
  ['classic', 'pyromancer', 'journey-2', ['storm', 'viper', 'gold', 'bone']],
  ['adventure', 'ranger', 'journey-2', ['viper', 'gold', 'steel', 'storm']],
  ['classic', 'ranger', 'audit-0', ['viper', 'gold', 'steel', 'storm']],
  ['adventure', 'warrior', 'siege-2', ['gold', 'bone', 'steel', 'flame']],
  ['classic', 'warrior', 'storm-1', ['steel', 'bone', 'flame', 'gold']],
  ['adventure', 'warrior', 'siege-3', ['bone', 'storm', 'flame', 'gold']],
  ['classic', 'ranger', 'audit-0', ['bone', 'storm', 'gold', 'flame']],
  ['adventure', 'warrior', 'siege-7', ['storm', 'flame', 'gold', 'steel'], 'defensive', 'run'],
  ['classic', 'ranger', 'journey-2', ['steel', 'storm', 'gold', 'flame']],
  ['adventure', 'warrior', 'storm-1', ['flame', 'gold', 'bone', 'viper'], 'defensive', 'react', 'run'],
  ['classic', 'ranger', 'journey-10', ['bone', 'viper', 'flame', 'gold']],
  ['adventure', 'warrior', 'siege-2', ['gold', 'steel', 'viper', 'flame']],
  ['classic', 'ranger', 'audit-0', ['steel', 'viper', 'gold', 'flame']],
  ['adventure', 'warrior', 'siege-4', ['storm', 'viper', 'flame', 'gold'], 'defensive', 'run'],
  ['classic', 'pyromancer', 'audit-1', ['viper', 'storm', 'flame', 'gold']],
  ['adventure', 'warrior', 'storm-1', ['steel', 'wraith', 'gold', 'bone']],
  ['classic', 'ranger', 'journey-2', ['steel', 'wraith', 'gold', 'bone']],
  ['adventure', 'ranger', 'journey-2', ['wraith', 'gold', 'bone', 'storm']],
  ['classic', 'pyromancer', 'journey-2', ['wraith', 'gold', 'bone', 'storm']],
  ['adventure', 'ranger', 'siege-3', ['gold', 'steel', 'storm', 'wraith'], 'defensive', undefined, 'react'],
  ['classic', 'ranger', 'journey-2', ['steel', 'wraith', 'gold', 'storm']],
  ['adventure', 'rogue', 'journey-1', ['bone', 'viper', 'wraith', 'gold']],
  ['classic', 'pyromancer', 'siege-0', ['bone', 'viper', 'wraith', 'gold']],
  ['adventure', 'ranger', 'journey-2', ['viper', 'wraith', 'gold', 'steel']],
  ['classic', 'ranger', 'audit-0', ['viper', 'wraith', 'gold', 'steel']],
  ['adventure', 'warrior', 'storm-1', ['wraith', 'gold', 'storm', 'viper']],
  ['classic', 'pyromancer', 'journey-2', ['wraith', 'gold', 'storm', 'viper']],
  ['adventure', 'warrior', 'siege-2', ['gold', 'bone', 'flame', 'wraith']],
  ['classic', 'pyromancer', 'audit-1', ['bone', 'wraith', 'flame', 'gold']],
  ['adventure', 'warrior', 'siege-0', ['steel', 'flame', 'wraith', 'gold']],
  ['classic', 'ranger', 'journey-2', ['steel', 'wraith', 'gold', 'flame']],
  ['adventure', 'warrior', 'audit-1', ['flame', 'wraith', 'storm', 'gold']],
  ['classic', 'pyromancer', 'siege-0', ['wraith', 'storm', 'gold', 'flame']],
  ['adventure', 'ranger', 'journey-2', ['wraith', 'gold', 'viper', 'flame']],
  ['classic', 'pyromancer', 'journey-2', ['wraith', 'gold', 'viper', 'flame']],
  // 같은 시드에서 순서를 바꾸거나 화염부터 시작하는 별도 사례다.
  ['adventure', 'warrior', 'storm-1', ['steel', 'bone', 'storm', 'viper']],
  ['classic', 'ranger', 'torch-85', ['flame', 'steel', 'viper', 'wraith']],
  ['classic', 'pyromancer', 'torch-49', ['flame', 'steel', 'viper', 'wraith']],
];

/** 경로 순서는 지정한다. 전투와 보상은 공개 관찰로 고르고 반응 지연은 회복 시간과 겹쳐 센다. */
function run([mode, hero, seed, order, policy = 'defensive']: Route, rules: Trial['rules'], timing?: Timing, restore = false) {
  const citadelOrder = order.map(/** 거점에서 공개된 성채 외곽 ID를 만든다. */ name => 'sc_' + name + '_1');
  const base = { version: ENGINE_VERSION, scenario, mode, seed, hero, order, policy };
  if (mode === 'classic') {
    const result = simulateRun(seed, hero, policy, limit, scenario, pack, { citadelOrder });
    return { ...base, status: result.status, turns: result.turns, nodes: result.visitedNodeIds,
      seals: result.collectedSealCount };
  }
  const controls = timing === 'react' ? { delay: 100, overlap: true } :
    timing === 'run' ? { delay: 0, pace: 'run' as const } : { delay: 0 };
  const { state, metrics, inputs } = simulateAdventure({ seed, hero, scenario, policy, rules, ...controls, citadelOrder }, pack, limit);
  const restored = restore ? measurePortals(
    startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, rules), state, inputs, pack,
  ).restored : undefined;
  return { ...base, rules, ...controls, restored, status: metrics.status, actions: metrics.actions, ms: metrics.ms,
    nodes: state.game.visitedNodeIds ?? [], seals: state.game.collectedSeals?.length, cause: metrics.cause };
}

/** 실제 진입 순서와 인장까지 구 규칙과 현재의 탈출 사례에 똑같이 요구한다. */
function verify(result: ReturnType<typeof run>) {
  equal(result.status, 'victory');
  equal(result.seals, 4);
  equal(new Set(result.order).size, 4);
  const visited = result.order.flatMap(name => ['sc_' + name + '_1', 'sc_' + name + '_2']);
  deepStrictEqual(result.nodes, ['sc_hub', ...visited, 'sc_demon_gate', 'sc_demon_throne']);
}

for (const mode of ['adventure', 'classic'] as const) {
  const combinations = new Set<string>();
  const first = new Set<string>();
  for (const route of routes) {
    if (route[0] !== mode) continue;
    const prior = mode === 'adventure' ? run(route, 38) : undefined;
    if (prior) verify(prior);
    // 규칙 55에서 이긴 시드·직업·순서를 그대로 둔다. 새 보행이나 지연이 필요한 경우 원래 조건의 실패도 보존한다.
    const [, , , , , timing, revised] = route;
    const baseline = mode === 'adventure' ? run(route, 55, timing) : undefined;
    if (baseline) verify(baseline);
    const immediate = timing ? run(route, currentClockRules) : undefined;
    const original = revised ? run(route, currentClockRules, timing) : undefined;
    for (const attempt of [immediate, original]) {
      if (attempt) ok(attempt.status === 'victory' || attempt.status === 'defeat');
    }
    const result = run(route, currentClockRules, revised ?? timing, mode === 'adventure');
    console.log(JSON.stringify({ ...result, prior, baseline, immediate, original }));
    verify(result);
    const { order } = result;
    first.add(order[0]);
    combinations.add([...order].sort().join(','));
  }
  equal(combinations.size, 35);
  equal(first.size, 7);
}
