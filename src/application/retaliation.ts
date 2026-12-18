import { z } from 'zod';
import { groundHeight } from '../engine/elevation.ts';
import { forms } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord } from '../engine/types.ts';
import { arcs, contacts } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { giant, sweep } from './guardian.ts';
import { bearing } from './sentry.ts';
import { liftOf } from './soar.ts';

type State = ExperimentalClockState;
type Schedule = State['enemies'][number];
type Center = (state: State, actor: Actor) => Coord;

export const retaliationMs = 3800;
export const feudSchema = z.strictObject({ target: z.string().min(1), until: z.int().positive() });

export type Feud = z.infer<typeof feudSchema>;

/** 보복 전용 공격은 대상을 잃어도 플레이어 공격으로 바꾸지 않는다. 원래 준비하던 공격은 그대로 둔다. */
export function releaseFeud(entry: Schedule): Schedule {
  if (!entry.feud) return entry;
  return { ...entry, feud: undefined, ...(entry.windup?.reprisal && { phase: 'ready', windup: undefined }) };
}

/** 먼저 맞힌 생존자만 기억한다. 맞보복은 최초 기한을 물려받아 서로 때려도 연장되지 않는다. */
export function provoke(state: State, victim: string, source: string, center: Center): State {
  if (state.rules < 48 || victim === source) return state;
  const actors = getCurrentFloorState(state.game).enemies;
  const attacker = actors.find(e => e.id === source);
  const target = actors.find(e => e.id === victim);
  if (!attacker || !target) return state;
  const prior = state.enemies.find(e => e.id === source)?.feud;
  const until = prior?.target === victim ? prior.until : state.timeMs + retaliationMs;
  const enemies = state.enemies.map(entry => {
    if (entry.id !== victim || entry.feud) return entry;
    const facing = entry.windup?.yaw ?? bearing(center(state, target), center(state, attacker));
    return { ...entry, facing, support: undefined, feud: { target: source, until } };
  });
  return { ...state, enemies };
}

/** 원래 공격을 끝낸 뒤 한 상대에게만 휘두른다. 이동·고도·벽은 확정 때 다시 검사한다. */
export function revengeContact(state: State, actor: Actor, target: Actor, center: Center, yaw: number) {
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  const foot = groundHeight(ground, actor.pos) + liftOf(state, actor);
  const shape = giant(actor) ? sweep : arcs.sword;
  return contacts(tiles, actor.pos, yaw, shape,
    [{ ...target, pos: center(state, target), lift: liftOf(state, target) }], ground, foot).length > 0;
}

/** 같은 체형의 준비 시간을 복원 검사와 공유한다(ms). */
export function revengeDuration(actor: Actor) {
  return actor.form ? forms[actor.form].windup : giant(actor) ? 850 : 500;
}

/** 고정된 방향 외에 상대 ID를 예고에 복사하지 않는다. */
export function prepareRevenge(state: State, entry: Schedule, actor: Actor, center: Center) {
  if (!entry.feud) return;
  const target = getCurrentFloorState(state.game).enemies.find(e => e.id === entry.feud?.target);
  if (!target) return;
  const yaw = bearing(actor.pos, center(state, target));
  const duration = revengeDuration(actor);
  if (!revengeContact(state, actor, target, center, yaw)) return;
  return { yaw, duration, ranged: false, reprisal: true } as const;
}
