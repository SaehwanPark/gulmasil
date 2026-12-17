import { deepStrictEqual, equal } from 'node:assert/strict';
import type { Mode } from '../src/application/chronicle.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { simulateRun, type PolicyName } from './playtest.ts';

const pack = getNodeContentPack();
const scenario = 'seven_citadels';
const limit = 6000;
type Route = [mode: Mode, hero: string, seed: string, order: [string, string, string, string], policy?: PolicyName];

// 탈출 사례를 선별한 재현 목록이다. 생존율이나 직업 간 강약을 추정하는 표본으로 쓰지 않는다.
const routes: Route[] = [
  ['adventure', 'warrior', 'storm-1', ['bone', 'steel', 'storm', 'viper']],
  ['classic', 'warrior', 'audit-1', ['bone', 'steel', 'storm', 'viper']],
  ['adventure', 'ranger', 'journey-2', ['steel', 'storm', 'flame', 'bone']],
  ['classic', 'ranger', 'audit-0', ['steel', 'storm', 'flame', 'bone']],
  ['adventure', 'warrior', 'siege-0', ['viper', 'flame', 'bone', 'steel']],
  ['classic', 'warrior', 'audit-1', ['steel', 'bone', 'viper', 'flame']],
  ['adventure', 'warrior', 'storm-1', ['flame', 'bone', 'storm', 'viper']],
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
  ['adventure', 'warrior', 'storm-1', ['flame', 'wraith', 'storm', 'viper']],
  ['classic', 'ranger', 'storm-1', ['viper', 'wraith', 'storm', 'flame'], 'aggressive'],
  ['adventure', 'warrior', 'siege-2', ['gold', 'bone', 'steel', 'storm']],
  ['classic', 'pyromancer', 'audit-6', ['gold', 'steel', 'bone', 'storm']],
  ['adventure', 'warrior', 'storm-1', ['bone', 'steel', 'viper', 'gold']],
  ['classic', 'rogue', 'siege-4', ['bone', 'steel', 'viper', 'gold']],
  ['adventure', 'warrior', 'siege-7', ['storm', 'viper', 'gold', 'bone']],
  ['classic', 'pyromancer', 'journey-2', ['storm', 'viper', 'gold', 'bone']],
  ['adventure', 'ranger', 'journey-2', ['viper', 'gold', 'steel', 'storm']],
  ['classic', 'ranger', 'audit-0', ['viper', 'gold', 'steel', 'storm']],
  ['adventure', 'warrior', 'siege-2', ['gold', 'bone', 'steel', 'flame']],
  ['classic', 'warrior', 'storm-1', ['steel', 'bone', 'flame', 'gold']],
  ['adventure', 'warrior', 'siege-3', ['bone', 'storm', 'flame', 'gold']],
  ['classic', 'ranger', 'audit-0', ['bone', 'storm', 'gold', 'flame']],
  ['adventure', 'warrior', 'siege-7', ['storm', 'flame', 'gold', 'steel']],
  ['classic', 'ranger', 'journey-2', ['steel', 'storm', 'gold', 'flame']],
  ['adventure', 'warrior', 'storm-1', ['flame', 'gold', 'bone', 'viper']],
  ['classic', 'ranger', 'journey-10', ['bone', 'viper', 'flame', 'gold']],
  ['adventure', 'warrior', 'siege-2', ['gold', 'steel', 'viper', 'flame']],
  ['classic', 'ranger', 'audit-0', ['steel', 'viper', 'gold', 'flame']],
  ['adventure', 'warrior', 'siege-4', ['storm', 'viper', 'flame', 'gold']],
  ['classic', 'pyromancer', 'audit-1', ['viper', 'storm', 'flame', 'gold']],
  ['adventure', 'warrior', 'storm-1', ['steel', 'wraith', 'gold', 'bone']],
  ['classic', 'ranger', 'journey-2', ['steel', 'wraith', 'gold', 'bone']],
  ['adventure', 'ranger', 'journey-2', ['wraith', 'gold', 'bone', 'storm']],
  ['classic', 'pyromancer', 'journey-2', ['wraith', 'gold', 'bone', 'storm']],
  ['adventure', 'ranger', 'siege-3', ['gold', 'steel', 'storm', 'wraith']],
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

/** 경로 순서만 지정하고 전투와 보상은 같은 공개 정책으로 결정한다. 종료 뒤에 실제 방문과 인장을 대조한다. */
function run([mode, hero, seed, order, policy = 'defensive']: Route) {
  const citadelOrder = order.map(/** 거점에서 공개된 성채 외곽 ID를 만든다. */ name => 'sc_' + name + '_1');
  const base = { version: ENGINE_VERSION, scenario, mode, seed, hero, order, policy };
  if (mode === 'classic') {
    const result = simulateRun(seed, hero, policy, limit, scenario, pack, { citadelOrder });
    return { ...base, status: result.status, turns: result.turns, nodes: result.visitedNodeIds,
      seals: result.collectedSealCount };
  }
  const { state, metrics } = simulateAdventure({ seed, hero, scenario, policy, rules: currentClockRules, delay: 0, citadelOrder }, pack, limit);
  return { ...base, status: metrics.status, actions: metrics.actions, ms: metrics.ms, nodes: state.game.visitedNodeIds ?? [],
    seals: state.game.collectedSeals?.length };
}

for (const mode of ['adventure', 'classic'] as const) {
  const combinations = new Set<string>();
  const first = new Set<string>();
  for (const route of routes) {
    if (route[0] !== mode) continue;
    const result = run(route);
    console.log(JSON.stringify(result));
    equal(result.status, 'victory');
    equal(result.seals, 4);
    const { order } = result;
    equal(new Set(order).size, 4);
    const visited = order.flatMap(/** 성채마다 외곽과 군주의 방에 실제로 들어갔는지 검사한다. */
      name => ['sc_' + name + '_1', 'sc_' + name + '_2']);
    deepStrictEqual(result.nodes, ['sc_hub', ...visited, 'sc_demon_gate', 'sc_demon_throne']);
    first.add(order[0]);
    combinations.add([...order].sort().join(','));
  }
  equal(combinations.size, 35);
  equal(first.size, 7);
}
