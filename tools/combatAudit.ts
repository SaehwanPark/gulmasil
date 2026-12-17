import { heroes, hunt, approach } from './stroll/wyvern.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { deepStrictEqual } from 'node:assert';
import { replayClock } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { digest, measure } from './stroll/metrics.ts';
import { opening } from './stroll/opening.ts';
import { run } from './stroll/run.ts';

const pack = getNodeContentPack();
const variant = process.argv[2] ?? 'base';
if (variant !== 'base' && variant !== 'falloff' && variant !== 'melee' && variant !== 'both') {
  throw new Error('base | falloff | melee | both');
}
const field = process.argv[3] ?? 'fixed';
if (process.argv.length > 4 || field !== 'fixed' && field !== 'mixed' && field !== 'roost') {
  throw new Error('fixed | mixed | roost');
}
const rules = field !== 'fixed' ? currentClockRules : variant === 'base' ? 38 : variant === 'falloff' ? 42 : 43;
const scenarios = field === 'fixed' ? ['practice_02', 'practice_03', 'practice_01', 'practice_08'] as const :
  field === 'mixed' ? ['practice_02', 'practice_08'] as const : [];
for (const scenarioId of scenarios) {
  let arena: string | undefined;
  for (const policy of ['basic', 'tactical', 'cover'] as const) {
    for (const classId of ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'] as const) {
      const result = run({ scenarioId, classId, policy, seed: 'court-1' }, pack, 30000,
        rules, field === 'fixed' ? 38 : rules, field === 'mixed' || variant === 'melee' ? variant : undefined);
      const { initial, inputs, state, summary } = result;
      const replay = replayClock(initial, [...inputs, { command: 'advance', at: state.timeMs }], pack);
      if (!replay.ok) throw new Error(replay.reason);
      deepStrictEqual(replay.state.publicEvents, state.publicEvents);
      deepStrictEqual(replay.state.combat, state.combat);
      // 직업별 보관소 장비와 분리해 지형·적·물품 위치가 같은지 검사한다.
      const { map, enemies, groundItems } = getCurrentFloorState(initial.game);
      const layout = digest([map, enemies, groundItems.map(item => item.pos)]);
      arena ??= layout;
      deepStrictEqual(layout, arena);
      const report = measure(result);
      const distances = result.samples.flatMap(s => s.bodies.map(b => Math.hypot(s.pos.x - b.pos.x, s.pos.y - b.pos.y)));
      const reduced = state.publicEvents.filter(e => e.type === 'attacked' && e.attenuated);
      const bins = [0, 0, 0, 0];
      for (const d of distances) {
        const index = d <= 4 ? 0 : d < 9 ? 1 : d < 14 ? 2 : 3;
        bins[index] = (bins[index] ?? 0) + 1;
      }
      const arrows = reduced.filter(e => e.type === 'attacked' && e.attackerId === initial.game.player.id).length;
      const interrupts = state.publicEvents.filter(e => e.type === 'melee_response' && e.interrupted).length;
      const pushes = state.publicEvents.filter(e => e.type === 'melee_response' && e.pushed).length;
      console.log(JSON.stringify({ ...summary, field, variant, interrupts, pushes, arena, bins, attenuatedHits: arrows, attenuatedIncoming: reduced.length - arrows, peakWarnings: report.exposure.peakWarnings, ...opening(result, report, pack), start: report.start,
        inputs: digest(inputs), outcomes: digest(report.outcomes) }));
    }
  }
}

if (field === 'roost') {
  let arena: string | undefined;
  for (const classId of heroes) {
    const { initial, inputs, state, hits } = hunt(classId, pack, variant);
    const entry = replayClock(initial, approach, pack);
    const replay = replayClock(initial, inputs, pack);
    if (!entry.ok || !replay.ok) throw new Error('광장 진입 또는 재생 실패');
    deepStrictEqual(replay.state.publicEvents, state.publicEvents);
    deepStrictEqual(replay.state.combat, state.combat);
    const { map, enemies } = getCurrentFloorState(entry.state.game);
    const layout = digest([map, enemies]);
    arena ??= layout;
    deepStrictEqual(arena, layout);
    const player = initial.game.player.id;
    const costs = state.publicEvents.flatMap(e => e.type === 'skill_used' && e.actorId === player
      ? [pack.skills.get(e.skillId)?.cost] : []);
    const taken = state.publicEvents.reduce((n, e) => n + (e.type === 'attacked' && e.targetId === player ? e.damage : 0), 0);
    const killed = !getCurrentFloorState(state.game).enemies.some(e => e.form === 'wyvern');
    console.log(JSON.stringify({ classId, field, variant, rules, arena, seed: initial.game.seed, taken,
      first: hits[0], timeMs: state.timeMs, hits: hits.length, killed, aerial: hits.filter(h => h.phase === 'glide').length,
      mana: costs.reduce((n, c) => n + (c?.mana ?? 0), 0), stamina: costs.reduce((n, c) => n + (c?.stamina ?? 0), 0),
      inputs: digest(inputs), outcomes: digest(state.publicEvents) }));
  }
}
