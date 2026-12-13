import type { z } from 'zod';
import { replayClock, type clockInput } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, type ClockIntent } from '../src/application/experimentalClock.ts';
import { loadNodePack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

const pack = loadNodePack(true);
type Input = z.infer<typeof clockInput>;

/** 양옆 계단 위치를 익힌 플레이어. 공개 관찰로만 적과 관문을 고르고 입력을 보존한다. */
export function marchRoute(seed: string, classId: string, first: 'silver' | 'crypt' | 'ruins', north: 'pass' | 'fort') {
  let state = startAdventure(createNewRun(seed, pack, undefined, 'mist_march', classId), pack);
  const inputs: Input[] = [];
  const checkpoints: (typeof state)[] = [];
  const observe = () => observeExperimentalClock(state, pack);
  const view = () => observe().observation;
  function fail(reason: string): never {
    const v = view();
    throw new Error(JSON.stringify([reason, v.status, v.currentNodeId, v.player.pos, v.player.hp,
      v.visibleEnemies.map(e => [e.name, e.hp, e.pos]), inputs.at(-2)]));
  }
  function run(input: Input) {
    if (inputs.length > 1200) fail('budget');
    const result = input.command === 'advance' ? advanceExperimentalClock(state, input.at, pack)
      : replayClock(state, [input], pack);
    if (!result.ok) fail(result.reason + JSON.stringify(input));
    inputs.push({ ...input, at: result.state.timeMs });
    state = result.state;
  }
  function submit(intent: ClockIntent) {
    run({ command: 'submit', intent, at: state.timeMs });
    while (view().status === 'playing') {
      const obs = observe();
      if (obs.observation.pendingBossReward) run({ command: 'claim', at: obs.timeMs, index: 0 });
      else if (obs.observation.lootChoice) run({ command: 'loot', at: obs.timeMs });
      else if (obs.playerReadyAt > obs.timeMs) run({ command: 'advance', at: obs.playerReadyAt });
      else if (obs.observation.player.statuses.some(s => s.statusId === 'stunned')) {
        run({ command: 'advance', at: obs.timeMs + 100 });
      } else break;
    }
    if (view().status === 'defeat') fail('defeat');
  }
  function go(x: number, y: number) {
    for (;;) {
      const v = view();
      const p = v.player.pos;
      const target = v.visibleEnemies.find(e => v.meleeTargets.includes(e.id));
      const foe = target ?? v.visibleEnemies[0];
      const potion = v.inventory.find(item => item.defId === 'healing_potion');
      if (v.player.hp <= 12 && potion) {
        submit({ kind: 'field', action: { type: 'use_item', itemId: potion.id } });
      } else if (foe && p.x === 10 && v.wielded === 'bow') {
        submit({ kind: 'aim', attack: 'shoot', yaw: Math.atan2(foe.pos.x - v.position.x, v.position.y - foe.pos.y) });
      } else if (foe && p.x === 10 && v.wielded === 'spell' && v.player.mana >= 4 && !v.player.cooldowns.firebolt &&
        Math.hypot(foe.pos.x - p.x, foe.pos.y - p.y) <= 5) {
        submit({ kind: 'aim', attack: 'skill', skillId: 'firebolt', yaw: Math.atan2(foe.pos.x - v.position.x, v.position.y - foe.pos.y) });
      } else if (target) {
        submit({ kind: 'aim', attack: 'melee', yaw: Math.atan2(target.pos.x - v.position.x, v.position.y - target.pos.y) });
      } else if (p.x !== x) submit({ kind: 'move', dir: p.x < x ? 'e' : 'w' });
      else if (p.y !== y) submit({ kind: 'move', dir: p.y < y ? 's' : 'n' });
      else break;
    }
  }
  function cross(lower = false, upper = false) {
    if (lower) go(view().player.pos.x > 10 ? 16 : 4, 12);
    go(10, 9);
    if (upper) go(4, 2);
    go(10, 2);
  }
  function enter(id: string) {
    const portal = view().portalHere;
    if (!portal || portal.targetNodeId !== id) return fail('누락 ' + id);
    checkpoints.push(state);
    submit({ kind: 'portal', action: { type: 'travel_portal', portalId: portal.id, confirmOneWay: !portal.bidirectional } });
    if (view().currentNodeId !== id) fail(id);
  }
  cross();
  if (first === 'silver') {
    enter('road');
    cross();
    enter('village');
    cross(false, true);
  } else if (first === 'crypt') {
    go(3, 2);
    enter('forest');
    cross();
    go(3, 2);
    enter('abbey');
    cross(false, true);
  } else {
    go(17, 2);
    enter('hills');
    cross(false, true);
    go(3, 2);
  }
  enter(first);
  cross(true, first !== 'ruins');
  enter('peaks');
  cross(true);
  if (north === 'pass') go(3, 2);
  enter(north);
  cross(north === 'fort', true);
  enter('castle');
  cross(true, true);
  go(10, 1);
  checkpoints.push(state);
  submit({ kind: 'use_exit' });
  return { state, inputs, checkpoints };
}
