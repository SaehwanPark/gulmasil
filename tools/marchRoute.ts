import type { z } from 'zod';
import { replayClock, type clockInput } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, type ClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

const pack = getNodeContentPack();
type Input = z.infer<typeof clockInput>;

/** 양옆 계단 위치를 익힌 플레이어. 공개 관찰로만 적과 관문을 고르고 입력을 보존한다. */
export function marchRoute(seed: string, classId: string, first: 'silver' | 'crypt' | 'ruins', north: 'pass' | 'fort',
  policy: 'skip' | 'read' | 'all' = 'skip') {
  let state = startAdventure(createNewRun(seed, pack, undefined, 'mist_march', classId), pack);
  const inputs: Input[] = [];
  const steps = new Set<string>();
  let repeat = 0, empty = 0, longest = 0, report = '', decision = 0;
  const discoveries: number[] = [];
  const checkpoints: (typeof state)[] = [];
  const observe = () => observeExperimentalClock(state, pack);
  const view = () => observe().observation;
  function fail(reason: string): never {
    const v = view();
    throw new Error(JSON.stringify([reason, v.status, v.currentNodeId, v.player.pos, v.player.hp,
      v.visibleEnemies.map(e => [e.name, e.hp, e.pos]), inputs.at(-2)]));
  }
  function run(input: Input) {
    if (inputs.length > 3200) fail('budget');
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
      else if (obs.paused) run({ command: 'resume', at: obs.timeMs });
      else if (obs.playerReadyAt > obs.timeMs) run({ command: 'advance', at: obs.playerReadyAt });
      else if (obs.observation.player.statuses.some(s => s.statusId === 'stunned')) {
        run({ command: 'advance', at: obs.timeMs + 100 });
      } else break;
    }
    const current = view();
    if (intent.kind === 'move') {
      const key = JSON.stringify([current.currentNodeId, current.player.pos]);
      if (steps.has(key)) repeat++;
      steps.add(key);
      if (current.visibleEnemies.length || current.encounterHere || current.itemsHere.length || current.portalHere) empty = 0;
      else longest = Math.max(longest, ++empty);
    } else empty = 0;
    if (intent.kind === 'portal' || intent.kind === 'field' && intent.action.type === 'interact') discoveries.push(state.timeMs);
    if (current.status === 'defeat') fail('defeat');
  }
  function go(x: number, y: number) {
    for (;;) {
      const v = view();
      const p = v.player.pos;
      const target = v.visibleEnemies.find(e => v.meleeTargets.includes(e.id));
      const foe = target ?? v.visibleEnemies.find(e => e.isBoss);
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
  function investigate() {
    go(9, 19);
    const choice = view().encounterChoicesHere[0];
    if (!choice) return fail('조사 불가');
    submit({ kind: 'field', action: { type: 'interact', choiceId: choice.id } });
    go(10, 19);
  }
  function returnTo(id: string) {
    const route = view().campaign?.returns.find(r => r.destination === id);
    if (!route) return fail('안전 이동 불가');
    submit({ kind: 'portal', action: { type: 'travel_portal', portalId: route.id } });
  }
  function leave() {
    go(4, 2);
    go(4, 9);
    go(10, 12);
    go(16, 12);
    go(16, 19);
    go(17, 19);
  }
  function branch(id: 'forest' | 'hills', side: string) {
    go(id === 'forest' ? 3 : 17, 2);
    enter(id);
    cross(false, id === 'hills');
    enter(side);
    investigate();
    go(17, 19);
    enter(id);
    if (policy === 'all') {
      go(3, 2);
      if (id === 'forest') {
        enter('abbey');
        investigate();
        cross(false, true);
      }
      const dungeon = id === 'forest' ? 'crypt' : 'ruins';
      enter(dungeon);
      cross(true, dungeon === 'crypt');
      leave();
      if (id === 'forest') {
        enter('abbey');
        return returnTo('border');
      }
      enter(id);
    }
    if (id === 'hills') {
      go(4, 2);
      go(4, 9);
    }
    go(10, 19);
    go(17, 19);
    enter('border');
  }
  function detour() {
    go(17, 19);
    enter('village');
    if (policy === 'all') {
      go(3, 2);
      enter('assay');
      investigate();
      go(17, 19);
      enter('village');
    }
    returnTo('border');
    if (report === 'channel' || policy === 'all') {
      cross();
      branch('forest', 'channel');
    }
    if (policy === 'all') {
      cross();
      branch('hills', 'cache');
    }
    returnTo('village');
    cross(false, true);
    enter('silver');
  }
  function travel() {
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
    decision = state.timeMs;
    if (first === 'silver' && policy !== 'skip') {
      investigate();
      report = view().journal?.find(f => f.sources.some(s => s.source === '은광의 측량도'))?.destination ?? '';
      if (report === 'channel' || policy === 'all') detour();
    }
    cross(true, first !== 'ruins');
    enter('peaks');
    cross(true);
    if (policy === 'all') {
      go(17, 2);
      enter('beacon');
      investigate();
      go(17, 19);
      enter('peaks');
      go(3, 2);
      enter('pass');
      cross(false, true);
      go(4, 2);
      go(4, 9);
      go(10, 19);
      go(17, 19);
      enter('peaks');
      go(10, 2);
    }
    if (north === 'pass') go(3, 2);
    enter(north);
    cross(north === 'fort', true);
    enter('castle');
    cross(true, true);
    go(10, 1);
    checkpoints.push(state);
    submit({ kind: 'use_exit' });
  }
  try {
    travel();
  } catch (error) {
    // 사망 시 마지막 입력과 실제 정지 시각까지 보존한다. 정책·엔진 오류는 그대로 보고한다.
    if (state.game.status !== 'defeat') throw error;
  }
  return { state, inputs, checkpoints, repeat, longest, report, decision, discoveries };
}
