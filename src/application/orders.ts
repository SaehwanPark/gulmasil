import { getCurrentFloorState } from '../engine/step.ts';
import { exposed } from '../engine/elevation.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Actor, type Coord } from '../engine/types.ts';
import { groundWaypoint } from './ground.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

type Schedule = ExperimentalClockState['enemies'][number];
const distance = (a: Coord, b: Coord) => Math.hypot(a.x - b.x, a.y - b.y);

/** 대장이 직접 본 첫 시각을 기준으로 집결, 명령 준비, 측면 압박을 반복한다. */
export function orderPhase(entry: Schedule | undefined, now: number) {
  if (entry?.rallyAt === undefined || entry.sighting?.lostAt !== undefined) return undefined;
  const elapsed = (now - entry.rallyAt) % 5400;
  return elapsed < 650 ? '집결' : elapsed < 1550 ? '측면 준비' : elapsed < 3950 ? '포위' : '재정비';
}

/** 명령은 위치를 전파하지 않는다. 본인이 본 목표와 대장 양쪽에 접근 가능한 근거리 병사만 반응한다. */
export function officer(state: ExperimentalClockState, actor: Actor) {
  if (!actor.company || actor.company.rank === 'captain') return;
  const { enemies, map } = getCurrentFloorState(state.game);
  const leader = enemies.find(e => e.company?.rank === 'captain' && e.company.band === actor.company?.band);
  if (!leader || distance(leader.pos, actor.pos) > 6 || !clearPath(map.tiles, actor.pos, leader.pos) ||
    state.rules >= 27 && !exposed(map.ground, actor.pos, leader.pos)) return;
  const phase = orderPhase(state.enemies.find(e => e.id === leader.id), state.timeMs);
  if (phase && phase !== '재정비') return { id: leader.id, phase } as const;
}

/** 선두는 계속 추격한다. 둘째부터는 즉시 걸어갈 수 있고 시야가 열리는 옆 칸만 쓴다. */
function splitGoal(state: ExperimentalClockState, actor: Actor, target: Coord, phase: ReturnType<typeof orderPhase>) {
  const { enemies, map } = getCurrentFloorState(state.game);
  const rank = actor.company?.rank;
  const d = distance(actor.pos, target);
  if (rank === 'bow') {
    if (d >= 3 || phase !== '포위') return target;
  } else {
    if (rank !== 'scout' || d <= 2 || d > 4) return target;
    const lead = enemies.find(e => e.company?.band === actor.company?.band && e.company?.rank === 'scout' &&
      state.enemies.some(s => s.id === e.id && s.sighting && !s.sighting.impact && s.sighting.lostAt === undefined));
    if (!lead || lead.id === actor.id) return target;
  }
  const dx = actor.pos.x - target.x, dy = actor.pos.y - target.y;
  const options = DIRECTIONS.map(dir => offsetCoord(actor.pos, dir)).filter(pos => {
    const middle = groundWaypoint(map.tiles, map.ground, actor.pos, pos);
    if (!middle || enemies.some(e => sameCoord(pos, e.pos) || sameCoord(middle, e.pos)) ||
      !clearPath(map.tiles, pos, target) || !exposed(map.ground, pos, target)) return false;
    const next = distance(pos, target);
    return rank === 'bow' ? next > d && next <= (actor.rangedRange ?? 0) : next < d && next >= 1.5;
  });
  // 1칸 폭에서는 추격한다. 후보 중 정면에서 더 멀어지는 쪽을 쓴다.
  if (options.length < 2) return target;
  const side = (p: Coord) => Math.abs((p.x - target.x) * dy - (p.y - target.y) * dx);
  return options.sort((a, b) => side(b) - side(a))[0] ?? target;
}

export function formationGoal(state: ExperimentalClockState, actor: Actor, target: Coord | undefined) {
  const unit = actor.company;
  if (!unit) return target;
  const { tiles } = getCurrentFloorState(state.game).map;
  const open = (pos: Coord) => tiles[pos.y]?.[pos.x] === 'floor';
  if (!target) {
    if (unit.rank !== 'captain') return;
    const patrol = { x: unit.home.x - Math.floor(state.timeMs / 1800) % 2, y: unit.home.y };
    return open(patrol) ? patrol : unit.home;
  }
  const command = officer(state, actor);
  if (state.rules >= 27 && command) return splitGoal(state, actor, target, command.phase);
  if (!command || command.phase !== '포위') return target;
  const dx = actor.pos.x - target.x, dy = actor.pos.y - target.y;
  if (unit.rank === 'bow' && Math.hypot(dx, dy) < 3) {
    const back = { x: actor.pos.x + Math.sign(dx), y: actor.pos.y + Math.sign(dy) };
    return open(back) ? back : target;
  }
  if (unit.rank !== 'scout' || Math.hypot(dx, dy) < 1.8) return target;
  const flank = Math.abs(dx) > Math.abs(dy) ? { x: 0, y: 2 } : { x: 2, y: 0 };
  const sides = [-1, 1].map(sign => ({ x: target.x + flank.x * sign, y: target.y + flank.y * sign }));
  if (sides.some(p => !open(p) || !clearPath(tiles, target, p))) return target;
  return sides[(unit.home.x + unit.home.y) % 2] ?? target;
}

/** 죽은 대장의 미실행 명령만 취소한다. 발사된 탄은 별도 일정에 남는다. */
export function releaseOrders(state: ExperimentalClockState, schedules: readonly Schedule[]) {
  return schedules.map(entry => {
    if (!entry.commander || schedules.some(s => s.id === entry.commander)) return entry;
    return { id: entry.id, at: state.timeMs + 1100, phase: 'ready' as const, shaken: true };
  });
}

/** 첫 목격 때 사선을 보완할 사수, 거리, 배치 순으로 한 명만 부른다. 목적지는 대장 앞 3칸 이내에 고정한다. */
export function rally(state: ExperimentalClockState, captain: Actor, seen: Coord,
  reachable: (actor: Actor, pos: Coord) => boolean): ExperimentalClockState {
  const { enemies, map } = getCurrentFloorState(state.game);
  const origin = captain.pos;
  const candidates = enemies.filter(e => e.company && e.company.rank !== 'captain' &&
    e.company.band === captain.company?.band && distance(e.pos, origin) <= 6 &&
    clearPath(map.tiles, e.pos, origin) && exposed(map.ground, e.pos, origin) &&
    state.enemies.some(s => s.id === e.id && !s.sighting && !s.commander && !s.windup && !s.shaken))
    .sort((a, b) => Number(b.company?.rank === 'bow') - Number(a.company?.rank === 'bow') ||
      distance(a.pos, origin) - distance(b.pos, origin));
  const goals = DIRECTIONS.flatMap(dir => {
    const step = offsetCoord(origin, dir);
    const pos = offsetCoord(step, dir);
    return [pos, offsetCoord(pos, dir)];
  }).filter(p => distance(p, origin) <= 3 && distance(p, seen) < distance(origin, seen) &&
    map.tiles[p.y]?.[p.x] === 'floor' && !sameCoord(p, seen) &&
    !enemies.some(e => sameCoord(e.pos, p))).sort((a, b) => distance(a, seen) - distance(b, seen));
  for (const ally of candidates) {
    const pos = goals.find(p => reachable(ally, p));
    if (!pos) continue;
    const support = { pos, until: state.timeMs + 2400 };
    return { ...state, enemies: state.enemies.map(e => e.id === ally.id
      ? { ...e, commander: captain.id, support } : e) };
  }
  return state;
}
