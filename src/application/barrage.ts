import { z } from 'zod';
import { salvoPower } from '../content/masters.ts';
import { forms } from '../engine/stature.ts';
import { eyeHeight, groundHeight, surfaceHit } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord } from '../engine/types.ts';
import { boltSteps, entry, nextPoint } from './boltPath.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { bodyRadius, cell, motionMs } from './motion.ts';

export const pattern = z.enum(['fan', 'series', 'salvo']);
export type Pattern = z.infer<typeof pattern>;
const tick = z.int().min(250).max(3000).multipleOf(motionMs);
/** 시간은 ms, 탄속은 칸/ms, 간격은 rad. 한 보폭이 탄 반경보다 길어지지 않게 제한한다. */
const specification = z.strictObject({
  speed: z.number().min(.004).max(.01), power: z.int().min(1).max(12),
  aim: tick, lock: tick, recovery: tick, shots: z.int().min(1).max(4),
  sides: z.int().min(0).max(4), spacing: z.number().min(0).max(.6),
}).refine(p => p.sides ? p.shots === 1 && p.spacing >= .36 && p.spacing * p.sides < Math.PI / 2 : p.spacing === 0);
export const patterns = {
  salvo: specification.parse({ speed: .009, power: salvoPower, aim: forms.mage.windup, lock: 500,
    recovery: forms.mage.recovery, shots: 4, sides: 0, spacing: 0 }),
  fan: specification.parse({ speed: .008, power: 8, aim: 600, lock: 750, recovery: 1650, shots: 1, sides: 3, spacing: .4 }),
  series: specification.parse({ speed: .009, power: 7, aim: 400, lock: 450, recovery: 1800, shots: 3, sides: 0, spacing: 0 }),
};
export const barrageSchema = z.strictObject({
  pattern, stage: z.enum(['aim', 'lock']), shot: z.int().positive(),
}).refine(b => b.shot <= patterns[b.pattern].shots);
export type Barrage = z.infer<typeof barrageSchema>;

/** 마법사 한 명의 장벽은 첫 조준부터 마지막 발사 처리까지 유지한다. */
export function barrierId(state: ExperimentalClockState) {
  return state.enemies.find(e => e.windup?.barrage?.pattern === 'salvo')?.id;
}

/** 거리 경계를 넘나들어도 마지막으로 끝낸 패턴과 번갈아 쓴다. */
export function nextPattern(previous?: Pattern): Pattern {
  return previous === 'fan' ? 'series' : 'fan';
}

/** 한 줄의 방향을 왼쪽부터 발사 순서로 반환한다. */
export function directions(kind: Pattern, yaw: number) {
  const { spacing, sides } = patterns[kind];
  return Array.from({ length: sides * 2 + 1 }, (_, i) => yaw + spacing * (i - sides));
}

/** 북쪽 기준 시계 방향 라디안. 준비 표시와 고정 판정이 같은 방향을 사용한다. */
function aimYaw(actor: Actor, player: Coord) {
  return Math.atan2(player.x - actor.pos.x, actor.pos.y - player.y);
}

/** 준비를 시작하면 거리 재진입으로 취소하지 않는다. 차폐 뒤의 새 위치를 조준에 쓰지 않는다. */
export function planBarrage(actor: Actor, player: Coord, kind: Pattern, previous?: Barrage, fallback?: number) {
  const lock = previous?.stage === 'aim';
  const shot = previous ? previous.shot + (lock ? 0 : 1) : 1;
  const barrage: Barrage = { pattern: kind, shot, stage: lock ? 'lock' : 'aim' };
  const duration = patterns[kind][barrage.stage];
  return { barrage, duration, yaw: fallback ?? aimYaw(actor, player), ranged: true };
}

/** 관찰에 사수 좌표나 가려진 경로를 넣지 않고 실제 보폭 중 보이는 점과 현재 위험만 남긴다. */
export function visibleBarrage(state: ExperimentalClockState, player: Coord) {
  const schedule = state.enemies.find(e => e.windup?.barrage);
  const windup = schedule?.windup;
  if (!schedule || !windup?.barrage) return;
  const { map, enemies } = getCurrentFloorState(state.game);
  const actor = enemies.find(e => e.id === schedule.id);
  if (!actor) return;
  const { pattern: kind, shot, stage } = windup.barrage;
  const config = patterns[kind];
  const foot = state.air?.foot ?? groundHeight(map.ground, player);
  const height = groundHeight(map.ground, actor.pos) + eyeHeight;
  const yaw = stage === 'aim' && clearPath(map.tiles, actor.pos, player) ? aimYaw(actor, player) : windup.yaw;
  const step = motionMs * config.speed;
  const points: Coord[] = [];
  let danger = false;
  let incomingYaw: number | undefined;
  for (const angle of directions(kind, yaw)) {
    const start = points.length;
    let intersects = false;
    let pos = actor.pos;
    for (let i = 1; i <= boltSteps; i++) {
      const ray = { pos, height, yaw: angle, slope: 0 };
      const next = nextPoint(map, ray, step);
      if (!next) break;
      if (entry(ray, player, foot, 1.3, bodyRadius, step) !== Infinity) intersects = true;
      pos = next.pos;
      const tile = cell(pos);
      if (i % 3 || !state.game.visible[tile.y]?.[tile.x] || !clearPath(map.tiles, player, pos) ||
        map.ground && surfaceHit(map.ground, player, pos, foot + eyeHeight, height)) continue;
      points.push(pos);
    }
    // 사선의 보이는 두 점으로 알아낼 수 있는 진행 방향만 알린다.
    if (intersects && points.length > start) {
      danger = true;
      if (points.length - start >= 2) incomingYaw = angle;
    }
  }
  if (!points.length) return;
  return { pattern: kind, shot, stage, danger, points, ...(incomingYaw !== undefined && { incomingYaw }), at: schedule.at, shots: config.shots };
}
