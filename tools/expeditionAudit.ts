import { z } from 'zod';
import { clockInput, replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { offsetCoord, sameCoord } from '../src/engine/types.ts';
import { createNewRun } from '../src/engine/step.ts';
import { cell } from '../src/application/motion.ts';

const pack = getNodeContentPack();
const heroes = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'];
type View = ReturnType<typeof observeExperimentalClock>['observation'];

/** 미리 익힌 길을 따라 걷는다. 점유된 칸만 비우고 우회 전리품과 선택 조우는 건너뛴다. */
function action(view: View, valley: boolean): ClockIntent | undefined {
  const { x, y } = view.player.pos;
  const hub = view.isHub;
  const shrine = view.sealPending;
  const portal = hub ? view.visiblePortals.find(p => p.targetNodeId === 'sc_storm_1') : view.portalHere;
  if (portal && portal.targetNodeId === (hub ? 'sc_storm_1' : shrine ? 'sc_hub' : 'sc_storm_2')) {
    return { kind: 'portal', action: { type: 'travel_portal', portalId: portal.id, confirmOneWay: true } };
  }
  const dir = shrine ? 'nw' : valley && y > 20 && x > 6 ? 'w' : valley && y <= 6 && x < 14 ? 'e' : 'n';
  const next = offsetCoord(view.player.pos, dir);
  const enemy = view.visibleEnemies.find(e => sameCoord(cell(e.pos), next));
  if (enemy) {
    if (view.meleeTargets.includes(enemy.id)) return { kind: 'melee', targetId: enemy.id };
    if (view.shootRange) return { kind: 'shoot', targetId: enemy.id };
    return undefined;
  }
  return { kind: 'move', dir };
}

/** 50ms마다 공개 관찰을 읽는다. 노출은 적이 한 명 이상 보이는 표본 구간의 합이다. */
function trial(seed: string, hero: string, valley: boolean) {
  let state = startAdventure(createNewRun(seed, pack, undefined, 'seven_citadels', hero), pack);
  const inputs: z.infer<typeof clockInput>[] = [];
  const seen = new Map<string, string>();
  let exposure = 0, waiting = 0, damage = 0, steps = 0, cursor = 0, potions = 0, air = 0, counter = 0;
  let stop = 'time_limit';
  for (let at = 0; at <= 30000; at += 50) {
    const tick = replayClock(state, [{ command: 'advance', at }], pack);
    if (!tick.ok) { stop = tick.reason; break; }
    state = tick.state;
    const clock = observeExperimentalClock(state, pack);
    const view = clock.observation;
    for (const event of state.publicEvents.slice(cursor)) {
      if (event.type === 'attacked' && event.targetId === view.player.id) damage += event.damage;
      if (event.type === 'status_ticked' && event.targetId === view.player.id) damage += event.damage;
      if (event.type === 'item_used') potions++;
      if (event.type === 'moved' && event.actorId === view.player.id) steps++;
    }
    cursor = clock.eventCount;
    if (view.status !== 'playing') { stop = view.status; break; }
    if (at > 100 && view.isHub) { stop = 'returned'; break; }
    if (view.visibleEnemies.length) exposure += 50;
    if (view.visibleEnemies.some(e => e.flight === 'dive' && e.lift)) air += 50;
    if (view.visibleEnemies.some(e => e.flight === 'dive' && !e.lift && view.meleeTargets.includes(e.id))) counter += 50;
    for (const e of view.visibleEnemies) {
      if (!seen.has(e.id)) seen.set(e.id, e.name + '@' + view.player.pos.x + ',' + view.player.pos.y);
    }
    if (at < clock.playerReadyAt + 50) continue;
    const intent = action(view, valley);
    if (!intent) { waiting += 50; continue; }
    const input = { command: 'submit', at, intent } as const;
    inputs.push(input);
    const result = replayClock(state, [input], pack);
    if (!result.ok) { stop = result.reason; break; }
    state = result.state;
  }
  return { seed, hero, valley, stop, ms: state.timeMs, steps, damage, exposure, waiting, potions, air, counter,
    encounters: [...seen.values()], inputs };
}

const seed = process.argv[2] ?? 'storm-1';
for (const hero of heroes) {
  for (const valley of [false, true]) {
    const { inputs, ...metrics } = trial(seed, hero, valley);
    console.log(JSON.stringify(process.argv[3] === 'trace' ? { ...metrics, inputs } : metrics));
  }
}
