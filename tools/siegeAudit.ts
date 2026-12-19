import { z } from 'zod';
import { clockRules, currentClockRules } from '../src/application/clockRules.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildRunRecord } from '../src/engine/records.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { measurePortals } from './portalAudit.ts';

const castles = ['bone', 'steel', 'storm', 'viper', 'flame', 'wraith', 'gold'] as const;
const classes = ['warrior', 'rogue', 'ranger', 'paladin', 'pyromancer'] as const;
const target = z.enum([...castles, 'all']).parse(process.argv[2]);
const seed = z.string().min(1).max(80).parse(process.argv[3] ?? 'siege-0');
const rules = clockRules.parse(Number(process.argv[4] ?? currentClockRules));
if (rules < 60 || rules === 3 || rules === 4 || rules === 5) throw new Error('입체 묘지 도입 뒤의 규칙을 지정한다');
const selection = z.enum(classes).optional().parse(process.argv[5]);
const encounter = z.enum(['encounter', 'challenge']).optional().parse(process.argv[6]);
const awakenDemon = encounter === 'challenge';
if (awakenDemon && target !== 'all') throw new Error('강화 도전은 일곱 인장 원정에서 비교한다');
const encounterNode = encounter && (target === 'all' ? 'sc_demon_throne' : 'sc_' + target + '_1');
const pack = getNodeContentPack();
const scenario = 'seven_citadels';

/** 같은 세 성채를 먼저 돌거나 나중에 돌아 선택한 성채의 첫 출정과 네 번째 출정을 대조한다. 전 인장 원정은 뼈부터 순서대로 돈다. */
function orders() {
  if (target === 'all') return [castles];
  const others = ['steel', 'bone', 'viper', 'storm'].filter(name => name !== target).slice(0, 3);
  return [[target, ...others], [...others, target]];
}

for (const hero of selection ? [selection] : classes) {
  for (const order of orders()) {
    const citadelOrder = order.map(name => 'sc_' + name + '_1');
    const { inputs, state, metrics } = simulateAdventure({
      hero, seed, scenario, rules, citadelOrder, awakenDemon, ...(encounterNode && { encounterNode }), policy: 'defensive', delay: 0,
    }, pack, target === 'all' ? 7000 : 4500);
    // 경로만 미리 지정한다. 전투와 관문 선택이 끝난 뒤에 복원하고 내부 기록을 비교한다.
    const initial = startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, rules);
    const result = measurePortals(initial, state, inputs, pack);
    const { status, idle, ms, cause, hp } = metrics;
    const conquestTier = buildRunRecord(state.game, pack)?.conquestTier;
    console.log(JSON.stringify({ hero, seed, rules, order, encounterNode, conquestTier, status, idle, ms, cause, hp,
      last: getCurrentFloorState(state.game).nodeId, seals: state.game.collectedSeals, ...result }));
  }
}
