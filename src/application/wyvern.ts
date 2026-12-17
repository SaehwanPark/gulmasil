import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { forms } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord, DungeonMap } from '../engine/types.ts';
import { anchor, breathe, fireView, heading } from './breath.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { cell } from './motion.ts';
import { rangedImpact } from './pulse.ts';
import { along, bodyBlocks, insideSquare, peak, roomToFly } from './wyvernBody.ts';

type State = ExperimentalClockState;
type Step = State['enemies'][number];

export const wyvernSchema = z.discriminatedUnion('phase', [
  z.strictObject({ phase: z.literal('turn'), yaw: heading, start: heading, next: z.enum(['bite', 'rise']) }),
  z.strictObject({ phase: z.enum(['rise', 'glide']), yaw: heading, to: anchor, from: anchor }),
  z.strictObject({ phase: z.enum(['idle', 'land', 'rest', 'bite']), yaw: heading }),
]);
export type Wyvern = z.infer<typeof wyvernSchema>;
export const span = {
  idle: 250, turn: 700, rise: 850, glide: 1350, land: 650,
  rest: forms.wyvern.recovery, bite: forms.wyvern.windup,
};

/** 각도는 라디안이며 회전은 항상 짧은 쪽을 택한다. */
function wrap(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** 출발점은 이륙 후 고정한다. 이동 중의 전리품과 사건은 실제 몸체가 있는 칸에 귀속한다. */
export function glideAt(w: { from: Coord; to: Coord }, progress: number): Coord {
  return {
    x: w.from.x + (w.to.x - w.from.x) * progress,
    y: w.from.y + (w.to.y - w.from.y) * progress,
  };
}

/** 현재 논리 시각의 발 위치와 고도, 머리 방향을 피격·이동·화면에서 공유한다. */
export function wyvernPose(state: State, actor: Actor) {
  const step = state.enemies.find(e => e.id === actor.id);
  const w = step?.wyvern;
  if (!step || !w) return { pos: actor.pos, yaw: Math.PI, lift: 0, progress: 0 };
  const progress = Math.min(1, Math.max(0, 1 - (step.at - state.timeMs) / span[w.phase]));
  const yaw = w.phase === 'turn' ? wrap(w.start + wrap(w.yaw - w.start) * progress) : w.yaw;
  const lift = w.phase === 'rise' ? peak * progress : w.phase === 'glide' ? peak : w.phase === 'land' ? peak * (1 - progress) : 0;
  const pos = w.phase === 'glide' ? glideAt(w, progress) : actor.pos;
  return { pos, yaw, lift, progress };
}

/** 지속 피해나 즉시 사격이 엔진에 전달되기 전에 칸 단위 위치를 동기화한다. */
export function syncGlide(state: State): State {
  if (state.rules < 45) return state;
  const step = state.enemies.find(e => e.wyvern?.phase === 'glide');
  if (!step) return state;
  const floor = getCurrentFloorState(state.game);
  const actor = floor.enemies.find(e => e.id === step.id);
  if (!actor) return state;
  const pos = cell(wyvernPose(state, actor).pos);
  if (pos.x === actor.pos.x && pos.y === actor.pos.y) return state;
  const enemies = floor.enemies.map(e => e === actor ? { ...actor, pos } : e);
  const floors = state.game.floors.map(f => f === floor ? { ...f, enemies } : f);
  return { ...state, game: { ...state.game, floors } };
}

/** 이륙 때 정한 착지 자리는 예약한다. 활공 중 이미 지나온 칸은 점유하지 않는다. */
export function blocksWyvern(state: State, actor: Actor, from: Coord, to: Coord) {
  const w = state.enemies.find(e => e.id === actor.id)?.wyvern;
  const pose = wyvernPose(state, actor);
  if (w && 'to' in w && bodyBlocks(w.to, w.yaw, from, to)) return true;
  return pose.lift <= 1.3 && bodyBlocks(pose.pos, pose.yaw, from, to);
}

/** 최대 다섯 칸 활공한다. 기둥·낮은 천장·다른 몸체가 있으면 한 칸씩 줄이고 제자리 착지도 허용한다. */
function approach(state: State, actor: Actor, yaw: number, player: Coord) {
  const floor = getCurrentFloorState(state.game);
  const distance = Math.hypot(player.x - actor.pos.x, player.y - actor.pos.y);
  for (let i = Math.min(5, Math.floor(distance - 2.6)); i > 0; i--) {
    const to = cell(along(actor.pos, yaw, i));
    if (Math.hypot(player.x - to.x, player.y - to.y) < 2.3 ||
      floor.enemies.some(e => e.id !== actor.id && e.hp > 0 && Math.hypot(e.pos.x - to.x, e.pos.y - to.y) < 2.5)) continue;
    if (roomToFly(floor.map, actor.pos, to)) return to;
  }
  return actor.pos;
}

/** 이동·회피할 수 있도록 물기도 준비가 시작된 방향으로만 맞는다. */
function bite(map: DungeonMap, actor: Actor, yaw: number, player: Coord) {
  const x = player.x - actor.pos.x, y = player.y - actor.pos.y;
  const d = Math.hypot(x, y);
  return d <= 2.9 && x * Math.sin(yaw) - y * Math.cos(yaw) >= d * .65 && clearPath(map.tiles, actor.pos, player);
}

/** 공격 예고와 발밑의 표시를 분리한다. 가려진 적의 정보는 이 함수의 호출부에서 걸러 낸다. */
export function wyvernView(state: State, actor: Actor, step: Step | undefined, player: Coord) {
  const { yaw, lift, progress } = wyvernPose(state, actor);
  const w = step?.wyvern;
  const phase = w?.phase ?? 'idle';
  const danger = phase === 'bite' && bite(getCurrentFloorState(state.game).map, actor, yaw, player);
  return { facing: yaw, lift, recovering: phase === 'rest', wyvern: {
    phase, progress, danger, until: step?.at ?? state.timeMs,
  } };
}

/** 1개 광장에 1마리. 숨은 위치와 공격자 이름은 선 경고에 넣지 않는다. */
export function visibleFire(state: State, player: Coord) {
  if (state.flames) {
    const fire = fireView(state, state.flames, player, true);
    return fire && { ...fire, landing: undefined, at: state.flames.at + (state.flames.remaining - 1) * 500 };
  }
  if (state.rules < 45) return undefined;
  const step = state.enemies.find(e => e.wyvern && 'to' in e.wyvern);
  const w = step?.wyvern;
  if (!step || !w || !('to' in w)) return undefined;
  const fire = fireView(state, { from: w.to, yaw: w.yaw }, player, false);
  if (!fire) return undefined;
  const landing = state.game.visible[w.to.y]?.[w.to.x] && clearPath(getCurrentFloorState(state.game).map.tiles, player, w.to);
  return { ...fire, ...(landing && { landing: w.to }), at: step.at + (w.phase === 'rise' ? span.glide : 0) };
}

/** 광장 밖까지 쫓지 않는다. 회전 때 한 번만 조준하고 이륙부터 착지까지는 방향과 종점을 고정한다. */
export function advanceWyvern(state: State, actor: Actor, step: Step, player: Coord, pack: ContentPack): State {
  const floor = getCurrentFloorState(state.game);
  const w = step.wyvern;
  const yaw = w?.yaw ?? Math.PI;
  const distance = Math.hypot(player.x - actor.pos.x, player.y - actor.pos.y);
  const visible = insideSquare(player) && (distance <= actor.fovRadius || actor.hp < actor.maxHp) && clearPath(floor.map.tiles, actor.pos, player);
  const schedule = (next: Wyvern, source = state): State => ({
    ...source, enemies: source.enemies.map(e => e.id === actor.id
      ? { id: e.id, phase: 'ready', at: state.timeMs + span[next.phase], wyvern: next } : e),
  });
  const turn = (next: 'rise' | 'bite', source = state) => {
    if (!visible) return schedule({ phase: 'idle', yaw }, source);
    const target = Math.atan2(player.x - actor.pos.x, actor.pos.y - player.y);
    const change = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, wrap(target - yaw)));
    return schedule({ phase: 'turn', start: yaw, yaw: wrap(yaw + change), next }, source);
  };
  switch (w?.phase) {
    case 'turn': {
      if (w.next === 'bite' || !roomToFly(floor.map, actor.pos, actor.pos)) return schedule({ phase: 'bite', yaw });
      const to = approach(state, actor, yaw, player);
      return schedule({ phase: 'rise', yaw, to, from: actor.pos });
    }
    case 'rise': return schedule({ ...w, phase: 'glide' });
    case 'glide': return schedule({ phase: 'land', yaw }, breathe(state, actor, yaw, player, pack));
    case 'land': return schedule({ phase: 'rest', yaw });
    case 'rest': return turn('bite');
    case 'bite': {
      if (!bite(floor.map, actor, yaw, player)) return turn('rise');
      const hit = rangedImpact(state.game, actor.id, actor.name, actor.attack, pack, false);
      return turn('rise', { ...state, game: hit.game, publicEvents: [...state.publicEvents, ...hit.events] });
    }
    default: return turn('rise');
  }
}
