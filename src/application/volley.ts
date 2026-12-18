import { pattern, patterns, type Pattern } from './barrage.ts';
import { forms } from '../engine/stature.ts';
import { enemyScale } from './projectile.ts';
import { liftOf } from './soar.ts';
import { fieldCompanies } from './stroll.ts';
import { usesFalloff } from './clockRules.ts';
import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { eyeHeight, groundHeight, surfaceHit } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { publicExperimentalEvents } from './experimentalObservation.ts';
import { bodyRadius, cell, motionMs } from './motion.ts';
import { rangedImpact } from './pulse.ts';

export const volley = { speed: .006, radius: .1, range: 140, blast: 1.1, magic: 5 } as const;
export const pointSchema = z.strictObject({ x: z.number().nonnegative(), y: z.number().nonnegative() });
export const boltSchema = z.strictObject({
  pos: pointSchema, height: z.number().finite(), yaw: z.number().finite(), slope: z.number().finite(),
  remaining: z.number().int().positive().max(volley.range), at: z.number().int().nonnegative(),
  pattern: pattern.optional(),
  owner: z.string().min(1), name: z.string().min(1), power: z.number().int().positive().max(50),
});
export type Bolt = z.infer<typeof boltSchema>;

/** 사수가 쓰러져도 이미 발사한 탄은 남는다. 발사 지점과 소유자 ID는 관찰에 전달하지 않는다. */
export function launchBolt(state: ExperimentalClockState, actor: Actor, yaw: number, slope: number, kind?: Pattern): ExperimentalClockState {
  const height = groundHeight(getCurrentFloorState(state.game).map.ground, actor.pos) + eyeHeight;
  const bolt = { pos: actor.pos, height, yaw, slope, remaining: volley.range, at: state.timeMs + motionMs,
    owner: actor.id, name: actor.name, ...(kind && { pattern: kind }),
    power: kind ? patterns[kind].power : actor.rangedDamage ?? actor.attack };
  return { ...state, bolts: [...(state.bolts ?? []), bolt] };
}

/** 현재 눈높이에서 보이는 화살의 위치·높이·방향만 공개한다. */
export function visibleBolts(state: ExperimentalClockState, origin: Coord) {
  const { game } = state;
  const { tiles, ground } = getCurrentFloorState(game).map;
  const eye = (state.air?.foot ?? groundHeight(ground, origin)) + eyeHeight;
  return state.bolts?.flatMap(/** 시야 격자에 들어와도 벽이나 지면이 막으면 화살을 숨긴다. */ ({ pos, height, yaw, pattern }) => {
    const tile = cell(pos);
    return game.visible[tile.y]?.[tile.x] && clearPath(tiles, origin, pos) &&
      (!ground || !surfaceHit(ground, origin, pos, eye, height)) ? [{ pos, height, yaw, ...(pattern && { pattern }) }] : [];
  });
}

/** 피해를 확정한 뒤 관찰 필터를 통과한 사건만 모험 기록에 더한다. */
export function applyVolleyHit(state: ExperimentalClockState, owner: string, name: string, power: number,
  pack: ContentPack, ranged = true, distance?: number): ExperimentalClockState {
  const { game, events } = rangedImpact(state.game, owner, name, power, pack, ranged, usesFalloff(state) ? distance : undefined);
  return { ...state, game, publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, game, events)] };
}

/** 한 보폭 안에서 수평 원과 수직 높이 구간을 모두 처음 만족하는 수평 거리(칸). */
function entry(bolt: Bolt, pos: Coord, foot: number, height: number, radius: number, step: number) {
  const dx = pos.x - bolt.pos.x, dy = pos.y - bolt.pos.y;
  const sin = Math.sin(bolt.yaw), cos = Math.cos(bolt.yaw);
  const along = dx * sin - dy * cos;
  const chord = (radius + volley.radius) ** 2 - (dx * cos + dy * sin) ** 2;
  if (chord < -1e-9) return Infinity;
  const half = Math.sqrt(Math.max(0, chord));
  let from = Math.max(0, along - half), to = Math.min(step, along + half);
  const bottom = foot - volley.radius - bolt.height;
  const top = foot + height + volley.radius - bolt.height;
  if (bolt.slope === 0) {
    if (bottom > 0 || top < 0) return Infinity;
  } else {
    const a = bottom / bolt.slope, b = top / bolt.slope;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to + 1e-9 ? from : Infinity;
}

type Center = (state: ExperimentalClockState, actor: Actor) => Coord;
type Hit = (state: ExperimentalClockState, target: Actor, source: { id: string; name: string },
  power: number, pack: ContentPack, distance: number) => ExperimentalClockState;

/** 정확히 같은 접점이면 플레이어, 그다음 ID 오름차순. 앞선 발이 죽인 적은 다음 발의 후보에서 빠진다. */
function firstBody(state: ExperimentalClockState, bolt: Bolt, player: Coord, foot: number, step: number, center: Center) {
  let first = entry(bolt, player, foot, 1.3, bodyRadius, step);
  let target: Actor | undefined;
  const { enemies, map } = getCurrentFloorState(state.game);
  for (const enemy of enemies) {
    if (enemy.id === bolt.owner || enemy.hp <= 0) continue;
    const pos = center(state, enemy);
    const body = enemy.form && forms[enemy.form];
    const scale = enemyScale(enemy);
    const radius = body?.radius ?? bodyRadius * scale;
    if (Math.hypot(pos.x - bolt.pos.x, pos.y - bolt.pos.y) > radius + step + volley.radius + 1e-9) continue;
    const base = groundHeight(map.ground, pos) + liftOf(state, enemy);
    const at = entry(bolt, pos, base, body?.height ?? 1.3 * scale, radius, step);
    if (at < first || at === first && target && enemy.id < target.id) {
      first = at;
      target = enemy;
    }
  }
  return first === Infinity ? undefined : target ?? state.game.player;
}

/** 한 틱 0.06칸. 같은 순간에는 이동 후 지형, 몸체 순서로 검사하고 발사 순서대로 처리한다. */
export function advanceBolts(state: ExperimentalClockState, player: Coord, pack: ContentPack,
  center: Center, hit: Hit): ExperimentalClockState {
  const crossfire = state.rules >= 47 && fieldCompanies(state.game.scenarioId, state.rules);
  const { ground, tiles } = getCurrentFloorState(state.game).map;
  const foot = state.air?.foot ?? groundHeight(ground, player);
  let result = state;
  const bolts: Bolt[] = [];
  for (const bolt of state.bolts ?? []) {
    if (bolt.at !== state.timeMs) { bolts.push(bolt); continue; }
    const { pos, yaw, slope, height, remaining } = bolt;
    const step = motionMs * (bolt.pattern ? patterns[bolt.pattern].speed : volley.speed);
    const next = { x: pos.x + step * Math.sin(yaw), y: pos.y - step * Math.cos(yaw) };
    const z = height + slope * step;
    if (!clearPath(tiles, pos, next) || ground && surfaceHit(ground, pos, next, height, z)) continue;
    const body = crossfire ? firstBody(result, bolt, player, foot, step, center)
      : Math.hypot(player.x - next.x, player.y - next.y) <= bodyRadius + volley.radius &&
      z >= foot - volley.radius && z <= foot + 1.3 + volley.radius ? state.game.player : undefined;
    if (body) {
      // 고정 보폭이므로 사수 이동·사망·저장 복원과 무관하게 원점부터의 수평 거리가 남는다.
      const distance = (volley.range - remaining + 1) * step;
      result = !crossfire
        ? applyVolleyHit(result, bolt.owner, bolt.name, bolt.power, pack, true, distance)
        : hit(result, body, { id: bolt.owner, name: bolt.name }, bolt.power, pack, distance);
      if (result.game.status !== 'playing') break;
    } else if (remaining > 1) {
      bolts.push({ ...bolt, at: bolt.at + motionMs, remaining: remaining - 1, pos: next, height: z });
    }
  }
  return { ...result, bolts: bolts.length ? bolts : undefined };
}
