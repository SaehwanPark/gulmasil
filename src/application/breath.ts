import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord, DungeonMap } from '../engine/types.ts';
import { usesFalloff } from './clockRules.ts';
import { clearPath, obstruction } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { publicExperimentalEvents } from './experimentalObservation.ts';
import { bodyRadius, cell } from './motion.ts';
import { rangedImpact } from './pulse.ts';
import { along, insideSquare } from './wyvernBody.ts';

type State = ExperimentalClockState;
const range = 12;
const interval = 500;
const radius = .55;
export const heading = z.number().min(-Math.PI).max(Math.PI);
export const anchor = z.strictObject({ x: z.int().nonnegative(), y: z.int().nonnegative() });
export const flameSchema = z.strictObject({
  from: anchor, yaw: heading, at: z.int().nonnegative(), remaining: z.int().min(1).max(4),
});
export type Flames = z.infer<typeof flameSchema>;
type Ray = Pick<Flames, 'from' | 'yaw'>;

/** 불길의 중심선은 첫 기둥 또는 벽 앞에서 잘린다. 시전자와 무관하게 네 번만 남는다. */
function lane(map: DungeonMap, { from, yaw }: Ray) {
  const end = along(from, yaw, range);
  return range * (obstruction(map.tiles, from, end) ?? 1);
}

/** 몸체가 기둥 모서리 너머 불길 가장자리에만 닿아도 기둥이 엄폐를 보장한다. */
function catches(map: DungeonMap, ray: Ray, p: Coord) {
  const x = p.x - ray.from.x, y = p.y - ray.from.y;
  const depth = x * Math.sin(ray.yaw) - y * Math.cos(ray.yaw);
  return insideSquare(p) && depth >= .8 && depth <= lane(map, ray) &&
    Math.abs(x * Math.cos(ray.yaw) + y * Math.sin(ray.yaw)) <= radius + bodyRadius &&
    clearPath(map.tiles, ray.from, p);
}

/** 지면이 보이는 부분만 잘라서 보낸다. 원점이나 가려진 기둥까지의 거리는 공개하지 않는다. */
export function fireView(state: State, ray: Ray, player: Coord, live: boolean) {
  const map = getCurrentFloorState(state.game).map;
  const length = lane(map, ray);
  const points = [];
  for (let i = .8; i < length; i += .32) {
    const pos = along(ray.from, ray.yaw, i);
    const tile = cell(pos);
    if (insideSquare(pos) && state.game.visible[tile.y]?.[tile.x] && clearPath(map.tiles, player, pos)) points.push(pos);
  }
  const danger = catches(map, ray, player) && (!live || (state.air?.foot ?? 2) <= 2.4);
  if (points.length || danger) return { points, yaw: ray.yaw, radius, live, danger };
  return undefined;
}

/** 브레스는 발사 순간만 직격하고 불길은 발사자의 사망이나 다음 행동으로 취소하지 않는다. */
export function breathe(state: State, actor: Actor, yaw: number, player: Coord, pack: ContentPack): State {
  const flames = { from: actor.pos, yaw, at: state.timeMs + interval, remaining: 4 };
  if (!catches(getCurrentFloorState(state.game).map, flames, player)) return { ...state, flames };
  const distance = usesFalloff(state) ? Math.hypot(player.x - actor.pos.x, player.y - actor.pos.y) : undefined;
  const hit = rangedImpact(state.game, actor.id, actor.name, actor.attack + 1, pack, true, distance, 'fire');
  return { ...state, flames, game: hit.game,
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, hit.game, hit.events)] };
}

/** 잔불은 지면 위 0.4칸까지 닿는다. 이전 틱 피격이나 직격 여부와 무관하게 새 위치를 검사한다. */
export function tickFlames(state: State, fire: Flames, player: Coord, pack: ContentPack): State {
  const flames = fire.remaining > 1 ? { ...fire, at: fire.at + interval, remaining: fire.remaining - 1 } : undefined;
  if ((state.air?.foot ?? 2) > 2.4 || !catches(getCurrentFloorState(state.game).map, fire, player)) return { ...state, flames };
  const hit = rangedImpact(state.game, 'embers', '잔불', 2, pack, true, undefined, 'fire');
  return { ...state, flames, game: hit.game, publicEvents: [...state.publicEvents, ...hit.events] };
}
