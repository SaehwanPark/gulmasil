import { assignments } from './loadout.ts';
import { jumpInput } from './jump.ts';
import { resolveLoot, setBagLimit } from './clockLoot.ts';
import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import {
  advanceExperimentalClock, cancelClockIntent, claimExperimentalReward, manageClock,
  holdPrimary, queueClockIntent, setExperimentalPaused, steer, turnView, submitClockIntent, type ExperimentalClockState,
} from './experimentalClock.ts';

const id = z.string().min(1).max(256);
export const field = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['use_item', 'equip_item', 'drop_item']), itemId: id }),
  z.strictObject({ type: z.literal('interact'), choiceId: id }),
  z.strictObject({ type: z.literal('rest_turn') }),
]);
const management = z.discriminatedUnion('type', [
  ...assignments.options,
  z.strictObject({ type: z.enum(['buy_item', 'sell_item', 'salvage_item']), itemId: id }),
  z.strictObject({ type: z.literal('claim_boss_reward_shards') }),
  z.strictObject({ type: z.literal('craft_forge_item'), forgeId: id, tier: z.enum(['magic', 'rare', 'unique']), itemId: id }),
  z.strictObject({ type: z.literal('learn_skill'), skillId: id }),
  z.strictObject({ type: z.literal('equip_skill'), skillId: id, slotIndex: z.number().int().min(0).max(3) }),
]);
export const direction = z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);
export const portal = z.strictObject({ type: z.literal('travel_portal'), portalId: id, confirmOneWay: z.boolean().optional() });
export const travel = z.enum(['ascend', 'descend', 'pickup', 'use_exit']);
const pitch = z.number().min(-1.25).max(1.25);
export const ranged = z.discriminatedUnion('kind', [
  z.discriminatedUnion('attack', [
    z.strictObject({ kind: z.literal('aim'), attack: z.enum(['melee', 'shoot']), yaw: z.number().finite(), pitch: pitch.optional() }),
    z.strictObject({ kind: z.literal('aim'), attack: z.literal('skill'), skillId: id, yaw: z.number().finite(), pitch: pitch.optional() }),
  ]),
  z.strictObject({ kind: z.literal('shoot'), targetId: id }),
  z.strictObject({ kind: z.literal('cast'), skillId: z.string().min(1).max(128),
    target: z.strictObject({ x: z.number().nonnegative(), y: z.number().nonnegative() }) }),
  z.strictObject({ kind: z.literal('self'), skillId: z.string().min(1).max(128) }),
  z.strictObject({ kind: z.literal('skill'), targetId: z.string().min(1).max(256), skillId: z.string().min(1).max(128) }),
]);
export const intent = z.discriminatedUnion('kind', [
  ...ranged.options,
  z.strictObject({ kind: z.literal('potion'), slot: z.int().min(0).max(3) }),
  z.strictObject({ kind: z.literal('field'), action: field }),
  z.strictObject({ kind: travel }),
  z.strictObject({ kind: z.literal('portal'), action: portal }),
  z.strictObject({ kind: z.literal('move'), dir: direction }),
  z.strictObject({ kind: z.literal('melee'), targetId: id }),
]);
const at = z.number().int().nonnegative();
export const clockInput = z.discriminatedUnion('command', [
  z.strictObject({ at, command: z.literal('loot'), dropId: id.optional() }),
  z.strictObject({ at, command: z.literal('bagLimit'), limited: z.boolean() }),
  z.strictObject({ at, command: z.literal('primary'), down: z.boolean() }),
  z.strictObject({ at, command: z.literal('jump'), down: z.boolean() }),
  z.strictObject({ at, command: z.literal('look'), yaw: z.number().finite(), pitch }),
  z.strictObject({ at, command: z.literal('steer'), yaw: z.number().finite().nullable(), sneak: z.boolean().optional() }),
  z.strictObject({ at, command: z.literal('submit'), intent }),
  z.strictObject({ at, command: z.literal('queue'), intent }),
  z.strictObject({ at, command: z.literal('manage'), action: management }),
  z.strictObject({ at, command: z.literal('claim'), index: z.number().int().nonnegative(), dropId: id.optional() }),
  z.strictObject({ at, command: z.enum(['pause', 'resume', 'cancel', 'advance']) }),
]);
// 장기 캠페인과 매 행동 직후의 MCP 관찰을 포함한다. 한 번의 시간 전진은 여전히 최대 60초다.
export const replayLimit = { entries: 65_536, timeMs: 7_200_000, saveChars: 8_000_000 } as const;
export const clockTrace = z.array(clockInput).max(replayLimit.entries);

/** 입력 순서가 동률을 결정한다. 정지된 시각을 건너뛴 명령은 앞당겨 실행하지 않는다. */
export function replayClock(initial: ExperimentalClockState, inputs: readonly z.infer<typeof clockInput>[], content: ContentPack) {
  let state = initial;
  for (const [index, input] of inputs.entries()) {
    const advanced = advanceExperimentalClock(state, input.at, content);
    if (!advanced.ok) return { ok: false, index, reason: advanced.reason } as const;
    state = advanced.state;
    if (state.timeMs !== input.at) return { ok: false, index, reason: 'clock_stopped' } as const;
    switch (input.command) {
      case 'loot':
      case 'bagLimit': {
        const next = input.command === 'loot' ? resolveLoot(state, content, input.dropId) : setBagLimit(state, input.limited);
        if (!next) return { ok: false, index, reason: 'unavailable' } as const;
        state = next;
        break;
      }
      case 'primary':
      case 'jump': {
        const next = input.command === 'primary' ? holdPrimary(state, input.down, content) : jumpInput(state, input.down, content);
        if (next === state) return { ok: false, index, reason: 'unavailable' } as const;
        state = next;
        break;
      }
      case 'look':
      case 'steer': {
        const next = input.command === 'look' ? turnView(state, input.yaw, input.pitch) : steer(state, input.yaw, input.sneak);
        if (next === state) return { ok: false, index, reason: 'unavailable' } as const;
        state = next;
        break;
      }
      case 'advance':
        break;
      case 'pause':
      case 'resume':
        if (input.command === 'resume' && state.lootIds) return { ok: false, index, reason: 'unavailable' } as const;
        state = setExperimentalPaused(state, input.command === 'pause');
        break;
      case 'cancel':
        state = cancelClockIntent(state);
        break;
      case 'manage':
      case 'claim':
      case 'queue':
      case 'submit': {
        const result = input.command === 'manage' ? manageClock(state, input.action, content)
          : input.command === 'claim' ? claimExperimentalReward(state, input.index, content, input.dropId)
          : input.command === 'queue' ? queueClockIntent(state, input.intent, content)
          : submitClockIntent(state, input.intent, content);
        if (!result.ok) return { ok: false, index, reason: result.reason } as const;
        state = result.state;
        break;
      }
    }
  }
  return { ok: true, state } as const;
}
