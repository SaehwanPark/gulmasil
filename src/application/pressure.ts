import { wingOf } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { resolveKnockback } from '../engine/tactics.ts';
import type { Actor, Coord, GameEvent } from '../engine/types.ts';
import { clearPath, type arcs } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { groundWaypoint } from './ground.ts';
import { reachRadius } from './motion.ts';

type State = ExperimentalClockState;
type Step = State['enemies'][number];
type Style = keyof typeof arcs;
type Center = (state: State, actor: Actor) => Coord;
const commitment = { dagger: 150, katana: 110, sword: 100, heavy: 60 };
export const staggerMs = 720;
export const poiseMs = 3200;

/** 표적의 발이 닿는 곳과 대각선 경로, 움직이는 이웃의 중심까지 검사한다. */
export function pushPath(state: State, center: Center) {
  const { map, enemies } = getCurrentFloorState(state.game);
  return (target: Actor, from: Coord, to: Coord) => {
    // 비행과 발도는 고정 경로를 유지하고, 마법사와 신궁은 시전·사격 위치를 지킨다.
    if (target.form === 'wyvern' || target.form === 'duelist' || target.form === 'mage' || target.form === 'longbow') return false;
    const middle = groundWaypoint(map.tiles, map.ground, from, to);
    if (!middle || !clearPath(map.tiles, from, to)) return false;
    return enemies.every(other => {
      if (other.id === target.id || other.hp <= 0) return true;
      const gap = reachRadius(target.stature, target.form) + reachRadius(other.stature, other.form);
      return [other.pos, center(state, other)].every(p =>
        Math.hypot(p.x - to.x, p.y - to.y) >= gap && Math.hypot(p.x - middle.x, p.y - middle.y) >= gap);
    });
  };
}

/** 강적과 특수 동작은 끊지 않는다. 돌진과 착지 후의 원래 회복 시간도 단축하지 않는다. */
function holds(target: Actor, entry: Step, style: Style, now: number) {
  if (target.isBoss || target.tier === 'boss' || target.tier === 'elite' || target.stature || target.eliteTrait) return true;
  if (target.flight || wingOf(target) || target.company?.rank === 'captain' || target.pendingTelegraph) return true;
  if (entry.shaken || entry.windup?.mark || entry.windup?.rush || entry.recoveryYaw !== undefined) return true;
  if (entry.staggerAt !== undefined && now - entry.staggerAt < poiseMs) return true;
  return entry.at - now <= commitment[style];
}

/** 한 번의 기본 근접 공격 중 첫 양수 적중만 처리한다. 처치와 밀침으로 두 번째 대상이 새로 선택되지 않는다. */
export function pressAttack(before: State, state: State, style: Style, center: Center): State {
  const events = state.publicEvents.slice(before.publicEvents.length);
  const hit = events.find(e => e.type === 'attacked' && e.attackerId === before.game.player.id && e.damage > 0);
  if (hit?.type !== 'attacked' || !hit.targetHpAfter) return state;
  const floor = getCurrentFloorState(state.game);
  const target = floor.enemies.find(e => e.id === hit.targetId);
  const entry = state.enemies.find(e => e.id === hit.targetId);
  if (!target || !entry?.windup) return state;
  const braced = holds(target, entry, style, state.timeMs);
  const extra: GameEvent[] = [];
  const origin = state.game.player.pos;
  const moved = !braced && style === 'heavy' ? resolveKnockback(origin, target, 1, floor, [], extra,
    (actor, from, to) => floor.map.tiles[to.y]?.[to.x] === 'floor' && pushPath(state, center)(actor, from, to)) : target;
  const pushed = moved !== target;
  const interrupted = !braced;
  extra.push({ type: 'melee_response', targetId: target.id, targetName: target.name, interrupted, pushed });
  const floors = !pushed ? state.game.floors : state.game.floors.map(f => f !== floor ? f : {
    ...floor, enemies: floor.enemies.map(e => e === target ? moved : e),
  });
  const game = { ...state.game, floors, eventLog: [...state.game.eventLog, ...extra] };
  const enemies = braced ? state.enemies : state.enemies.map((step): Step => step !== entry ? step : {
    ...step, phase: 'ready', at: state.timeMs + staggerMs, staggerAt: state.timeMs,
    windup: undefined, from: pushed ? target.pos : undefined,
  });
  return { ...state, game, enemies, publicEvents: [...state.publicEvents, ...extra] };
}
