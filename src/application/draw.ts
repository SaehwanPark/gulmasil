import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { exposed, groundHeight } from '../engine/elevation.ts';
import { forms } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { sameCoord, type Actor, type Coord, type DungeonMap } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { groundWaypoint } from './ground.ts';
import { bodyRadius, cell, motionMs, reachRadius } from './motion.ts';
import { applyVolleyHit } from './volley.ts';

type State = ExperimentalClockState;
type Center = (state: State, actor: Actor) => Coord;
const steps = 18;
const range = 4.6;
const beyond = 1.9;
const blade = 1.45;
export const cutWidth = .41;
const tile = z.strictObject({ x: z.int(), y: z.int() });

/** 양 끝은 방향을 확정할 때 정한다. 0은 준비, 이후 10ms마다 한 보폭씩 지난다. */
export const drawSchema = z.strictObject({
  from: tile, to: tile, step: z.int().min(0).lt(steps), hit: z.boolean(),
}).refine(({ from, to, step, hit }) => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return length >= 1 && length <= range + beyond + Math.SQRT1_2 && (step > 0 || !hit);
});
export type Draw = z.infer<typeof drawSchema>;

function angle(from: Coord, to: Coord) {
  return Math.atan2(to.x - from.x, from.y - to.y);
}

/** 8방향으로 꺾지 않고 플레이어 뒤쪽의 실제 정지 칸을 향해 경고와 이동을 함께 고정한다. */
export function planDraw(map: DungeonMap, from: Coord, player: Coord) {
  const dx = player.x - from.x, dy = player.y - from.y;
  const gap = Math.hypot(dx, dy);
  if (!gap || gap > range || !clearPath(map.tiles, from, player)) return null;
  const to = cell({ x: player.x + beyond * dx / gap, y: player.y + beyond * dy / gap });
  return { yaw: angle(from, to), ranged: false, duration: forms.duelist.windup, draw: { from, to, step: 0, hit: false } };
}

/** 전투·시야·충돌에서 사용하는 현재 중심. 점유 칸은 이 점을 반올림해 정한다. */
export function drawCenter({ from, to, step }: Draw) {
  return { x: from.x + (to.x - from.x) * step / steps, y: from.y + (to.y - from.y) * step / steps };
}

/** 네 모서리가 같은 변을 지나야 한다. 일반 보행이 옆 칸을 경유하는 좁은 모서리에서는 멈춘다. */
function open(map: DungeonMap, from: Coord, to: Coord) {
  const r = forms.duelist.radius;
  for (const x of [-r, r]) {
    for (const y of [-r, r]) {
      const a = { x: from.x + x, y: from.y + y }, b = { x: to.x + x, y: to.y + y };
      const start = cell(a), end = cell(b);
      const middle = groundWaypoint(map.tiles, map.ground, start, end);
      if (!middle || !clearPath(map.tiles, a, b) ||
        middle.x !== (start.x + end.x) / 2 || middle.y !== (start.y + end.y) / 2) return false;
    }
  }
  return true;
}

/** 저장한 진행 지점이 이번 발도의 실제 보행면 위에 있는지 확인한다. */
export function validDraw(map: DungeonMap, pos: Coord, draw: Draw, yaw: number) {
  if (yaw !== angle(draw.from, draw.to) || !sameCoord(pos, cell(drawCenter(draw)))) return false;
  let from = draw.from;
  for (let step = 0; step <= draw.step; step++) {
    const to = drawCenter({ ...draw, step });
    if (!open(map, from, to)) return false;
    from = to;
  }
  return true;
}

function gapToSegment(p: Coord, a: Coord, b: Coord) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (!dx && !dy) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/** 예고는 지금 보이는 몸체가 정지했다는 가정으로, 실제 통과는 매 보폭 최신 위치로 같은 선분을 검사한다. */
function trace(state: State, actor: Actor, draw: Draw, player: Coord, center: Center, known?: ReadonlySet<string>) {
  const { map, enemies } = getCurrentFloorState(state.game);
  const others = enemies.filter(e => e.id !== actor.id && e.hp > 0 && (!known || known.has(e.id))).map(e => ({
    pos: e.pos, center: center(state, e), gap: forms.duelist.radius + reachRadius(e.stature, e.form),
  }));
  const yaw = angle(draw.from, draw.to);
  const foot = state.air?.foot ?? groundHeight(map.ground, player);
  const origin = drawCenter(draw);
  let pos = origin, hit = false;
  let step = draw.step;
  do {
    const next = drawCenter({ ...draw, step: step + 1 });
    const square = cell(next);
    if (known && !state.game.visible[square.y]?.[square.x]) break;
    const blocked = !open(map, pos, next) || others.some(e => sameCoord(e.pos, square) ||
      gapToSegment(e.center, pos, next) < e.gap || gapToSegment(e.pos, pos, next) < e.gap);
    const stop = blocked || sameCoord(square, cell(player)) || gapToSegment(player, pos, next) < bodyRadius + forms.duelist.radius ||
      Math.hypot(player.x - square.x, player.y - square.y) < bodyRadius + forms.duelist.radius;
    const edge = stop ? pos : next;
    const tip = { x: edge.x + blade * Math.sin(yaw), y: edge.y - blade * Math.cos(yaw) };
    if (!hit && !draw.hit && gapToSegment(player, pos, tip) <= cutWidth + bodyRadius + 1e-9 &&
      Math.abs(groundHeight(map.ground, pos) - foot) <= .8 && clearPath(map.tiles, pos, player) &&
      exposed(map.ground, pos, player, .8, .8 + foot - groundHeight(map.ground, player)) &&
      !others.some(e => gapToSegment(e.center, pos, player) < e.gap)) hit = true;
    if (stop) break;
    pos = next;
    step++;
  } while (known && step < steps);
  return { hit, pos: cell(pos), step, length: Math.hypot(pos.x - origin.x, pos.y - origin.y) + blade };
}

/** 공개된 직선 길이와 고정 자세만 남기고 경로 끝의 미확인 칸과 적은 숨긴다. */
export function drawWarning(state: State, actor: Actor, draw: Draw, player: Coord, center: Center, known: ReadonlySet<string>) {
  const { length, hit } = trace(state, actor, draw, player, center, known);
  return { length, danger: hit, cutting: draw.step > 0 };
}

/** 기본 일정은 납도다. 다음 보폭을 밟을 때만 덮어쓰며 첫 유효타를 통과가 끝날 때까지 기억한다. */
export function advanceDraw(state: State, actor: Actor, draw: Draw, player: Coord, center: Center, pack: ContentPack): State {
  const result = trace(state, actor, draw, player, center);
  const floor = getCurrentFloorState(state.game);
  const floors = sameCoord(result.pos, actor.pos) ? state.game.floors : state.game.floors.map(f => f !== floor ? f :
    { ...f, enemies: f.enemies.map(e => e.id === actor.id ? { ...e, pos: result.pos } : e) });
  const more = result.step > draw.step && result.step < steps;
  const windup = { yaw: angle(draw.from, draw.to), ranged: false, duration: forms.duelist.windup,
    draw: { ...draw, step: result.step, hit: draw.hit || result.hit } };
  const enemies = more ? state.enemies.map(e => e.id !== actor.id ? e : {
    ...e, at: state.timeMs + motionMs, phase: 'impact' as const, recoveryYaw: undefined, windup,
  }) : state.enemies;
  const next = { ...state, game: { ...state.game, floors }, enemies };
  return result.hit ? applyVolleyHit(next, actor.id, actor.name, actor.attack, pack, false) : next;
}
