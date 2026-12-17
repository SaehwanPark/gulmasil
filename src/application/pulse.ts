import type { ContentPack } from '../content/schema.ts';
import { groundHeight, surfaceHit } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { attenuation, effectiveDefense, effectiveFireResist, rangedDamage } from '../engine/tactics.ts';
import type { Coord, GameEvent, GameState } from '../engine/types.ts';
import { bodyRadius, cell, motionMs } from './motion.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

/** 북쪽 발사대에서 남쪽으로 초당 4칸 전진한다. 반지름보다 작은 0.04칸 단위로 접촉을 검사한다. */
export type Pulse = { kind: 'wave' | 'orb' | 'flame'; at: number };
export const launch = { wave: 500, orb: 3500, flame: 6500 };
const speed = .004;
const radius = .15;

/** 마지막 이동 틱의 위치와 높이, 플레이어의 현재 행에 닿을 예상 시각을 밀리초 단위로 구한다. */
export function pulseView(pulse: Pulse, player: Coord) {
  const { kind, at } = pulse;
  const start = launch[kind];
  const y = 2 + Math.max(0, at - motionMs - start) * speed;
  const height = kind === 'wave' ? .1 : kind === 'flame' ? 1.5 : .98;
  const arrives = start + Math.ceil((player.y - 2 - bodyRadius - radius) / speed / motionMs) * motionMs;
  return { kind, x: 5, y, height, start, arrives };
}

/** 방어 후 최소 1의 피해를 주고 체력이 0이면 패배·사인을 반영한 상태와 신규 사건을 반환한다. */
export function rangedImpact(game: GameState, attackerId: string, attackerName: string, power: number, content: ContentPack, isRanged = true, distance?: number, element?: 'fire') {
  const actor = game.player;
  const defense = element === 'fire' ? effectiveFireResist(actor) : effectiveDefense(actor, content);
  const damage = distance === undefined ? Math.max(1, power - defense) : rangedDamage(power, defense, distance);
  const hp = Math.max(0, actor.hp - damage);
  const events: GameEvent[] = [{ type: 'attacked', attackerId, attackerName,
    targetId: actor.id, targetName: actor.name, damage, targetHpAfter: hp, isRanged, ...attenuation(distance) }];
  if (!hp) events.push({ type: 'actor_died', actorId: actor.id, actorName: actor.name, byActorId: attackerId },
    { type: 'defeat_slain', turn: game.turn });
  const next: GameState = { ...game, player: { ...actor, hp }, eventLog: [...game.eventLog, ...events],
    ...(!hp && { status: 'defeat', deathCause: { kind: 'direct_attack', attackerId, attackerName, damage, isRanged } }) };
  return { game: next, events };
}

/** 한 발은 최초 차폐·접촉에서 소멸한다. 매 틱 현재 지형을 읽고 착지와 같은 시각이면 착지 뒤에 판정한다. */
export function tickPulse(state: ExperimentalClockState, player: Coord, pack: ContentPack): ExperimentalClockState {
  const pulse = state.pulse;
  if (!pulse) return state;
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  const next: Pulse = { ...pulse, at: state.timeMs + motionMs };
  const from = pulseView(pulse, player), to = pulseView(next, player);
  const point = cell({ x: to.x, y: to.y + radius });
  const blocked = tiles[point.y]?.[point.x] === 'wall' || !tiles[point.y]?.[point.x] ||
    ground && surfaceHit(ground, from, to, from.height, to.height);
  const foot = state.air?.foot ?? groundHeight(ground, player);
  const overlaps = pulse.kind === 'wave'
    ? Math.abs(to.x - player.x) <= 1.5 + bodyRadius && Math.abs(to.y - player.y) <= radius + bodyRadius + 1e-9
    : Math.hypot(to.x - player.x, to.y - player.y) <= radius + bodyRadius + 1e-9;
  const halfHeight = pulse.kind === 'flame' ? 1.5 : radius;
  const hit = !blocked && overlaps && foot <= to.height + halfHeight && foot + 1.3 >= to.height - halfHeight;
  if (!blocked && !hit && to.y < 10) return { ...state, pulse: next };
  const following: Pulse | undefined = pulse.kind === 'wave' ? { kind: 'orb', at: launch.orb }
    : pulse.kind === 'orb' && state.rules >= 21 ? { kind: 'flame', at: launch.flame } : undefined;
  if (!hit) return { ...state, pulse: following };
  const name = pulse.kind === 'wave' ? '지면 충격파' : pulse.kind === 'flame' ? '높은 불기둥' : '마력구';
  const { game, events } = rangedImpact(state.game, pulse.kind, name, 9, pack);
  return { ...state, game, pulse: following, publicEvents: [...state.publicEvents, ...events] };
}
