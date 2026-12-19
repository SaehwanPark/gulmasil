import { z } from 'zod';
import { replayClock } from '../src/application/clockReplay.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';

const pack = getNodeContentPack();
const scenario = 'golden_abyss';
type Inputs = Parameters<typeof replayClock>[1];

/** 기록을 얻은 뒤에만 사건을 읽는다. 같은 입력을 그대로 적용할 수 없으면 첫 거절 사유를 남긴다. */
function firstFight(start: ExperimentalClockState, inputs: Inputs) {
  let state = start;
  let target: string | undefined, first = 0, hits = 0, damage = 0, taken = 0;
  for (const input of inputs) {
    if (input.at > start.timeMs + 60_000) break;
    // 명령 사이의 첫 유효타와 처치 시각을 50ms 이내로 좁힌다.
    while (state.timeMs <= input.at) {
      const partial = state.timeMs + 50 < input.at;
      const next = replayClock(state, [partial ? { command: 'advance', at: state.timeMs + 50 } : input], pack);
      if (!next.ok) return { target, hits, damage, taken, stop: next.reason };
      const before = state.game.eventLog.length;
      state = next.state;
      const player = state.game.player.id;
      for (const event of state.game.eventLog.slice(before)) {
        if (event.type === 'attacked' && event.targetId === player) taken += event.damage;
        if (event.type === 'attacked' && event.attackerId === player && event.damage > 0) {
          if (!target) {
            target = event.targetId;
            first = state.timeMs;
          }
          if (target === event.targetId) {
            hits++;
            damage += event.damage;
          }
        }
        if (event.type === 'actor_died' && target === event.actorId) {
          return { target, hits, damage, taken, first, killMs: state.timeMs - first, stop: 'kill' };
        }
      }
      if (!partial) break;
    }
  }
  return { target, hits, damage, taken, stop: 'no_kill' };
}

/** 제작 직후의 실제 착용 한 건만 생략한 대조군이다. 이후 정책을 다시 계산하지 않는다. */
function contrast(initial: ExperimentalClockState, inputs: Inputs) {
  const forged = new Set<string>();
  return inputs.flatMap((input, i) => {
    if (input.command === 'manage' && input.action.type === 'craft_forge_item') forged.add(input.action.itemId);
    if (input.command !== 'submit' || input.intent.kind !== 'field' || input.intent.action.type !== 'equip_item' ||
      !forged.delete(input.intent.action.itemId)) return [];
    const prefix = replayClock(initial, [...inputs.slice(0, i), { command: 'advance', at: input.at }], pack);
    if (!prefix.ok) throw new Error(prefix.reason);
    const { state } = prefix;
    return [{ floor: state.game.currentFloor, item: input.intent.action.itemId, at: input.at,
      before: firstFight(state, inputs.slice(i + 1)), after: firstFight(state, inputs.slice(i)) }];
  });
}

const rosters = z.enum(['warrior', 'ranger', 'paladin']);
const heroes = process.argv[2] ? [rosters.parse(process.argv[2])] : rosters.options;
for (const hero of heroes) {
  for (const seed of ['audit-0', 'audit-1', 'audit-22']) {
    const start = startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack);
    for (const route of ['direct', 'loot', 'forge'] as const) {
      const { inputs, metrics, state } = simulateAdventure({ scenario, hero, seed, policy: 'defensive', delay: 0,
        rules: currentClockRules, ...(route === 'direct' && { gearPolicy: 'incidental', skipSideRewards: true }),
        ...(route === 'forge' && { forgePolicy: 'opportunistic' }) }, pack, 7000);
      const { player, eventLog, reforgeShards } = state.game;
      const crafted = eventLog.filter(e => e.type === 'forge_item_crafted');
      console.log(JSON.stringify({ version: ENGINE_VERSION, route, ...metrics, gold: player.gold, shards: reforgeShards,
        weapon: player.equippedWeapon?.name, armor: player.equippedArmor?.name,
        found: eventLog.filter(e => e.type === 'item_picked_up').length, crafted,
        comparison: crafted.length ? contrast(start, inputs) : [] }));
    }
  }
}
