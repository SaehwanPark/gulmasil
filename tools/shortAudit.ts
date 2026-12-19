import { deepStrictEqual, equal } from 'node:assert/strict';
import { z } from 'zod';
import { currentClockRules } from '../src/application/clockRules.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { testScenarios } from '../src/application/episodes.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { simulateAdventure, type Trial } from './clockPolicy.ts';

const pack = getNodeContentPack();
const scenario = z.enum(testScenarios).parse(process.argv[2]);
const count = z.coerce.number().int().min(1).max(1000).parse(process.argv[3] ?? 30);
const limit = scenario === 'crypt_relic' ? 650 : 450;

/** 정책이 끝난 뒤 같은 입력을 재생해 실제 첫 타격과 회수 효과 시각(ms)을 측정한다. */
function measure(trial: Trial) {
  const { inputs, state, metrics } = simulateAdventure(trial, pack, limit);
  const { seed, hero, rules } = trial;
  let replay = startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, rules);
  let hit: number | undefined, pickup: number | undefined, relic: number | undefined;
  for (const input of [...inputs, { command: 'advance' as const, at: state.timeMs }]) {
    const result = replayClock(replay, [input], pack);
    if (!result.ok) throw new Error([seed, hero, input.at, result.reason].join(' '));
    replay = result.state;
    hit ??= replay.combat?.find(row => replay.publicEvents.slice(row.from, row.to).some(
      event => event.type === 'attacked' && event.attackerId === 'player' && event.damage > 0))?.at;
    const action = replay.pendingAction;
    if (action?.kind === 'travel' && action.action === 'pickup') pickup = action.impactAt;
    if (replay.game.relicCollected) relic ??= pickup;
  }
  deepStrictEqual(replay.publicEvents, state.publicEvents);
  deepStrictEqual(replay.game.rng, state.game.rng);
  equal(replay.game.status, state.game.status);
  equal(relic !== undefined, state.game.relicCollected);
  const { status, idle, ms, cause, floor, hp } = metrics;
  const steps = state.publicEvents.filter(e => e.type === 'moved' && e.actorId === 'player').length;
  return { rules, seed, hero, status, floor, hit, relic, ms, steps, idle, hp, cause };
}

for (let i = 0; i < count; i++) {
  for (const hero of ['warrior', 'rogue', 'ranger', 'paladin', 'pyromancer']) {
    for (const rules of [55, currentClockRules] as const) {
      console.log(JSON.stringify(measure({ seed: 'travel-' + i, scenario, hero, rules, policy: 'defensive', delay: 0 })));
    }
  }
}
