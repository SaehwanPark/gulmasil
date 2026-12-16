import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

type Schedule = ExperimentalClockState['enemies'][number];
const distance = (a: Coord, b: Coord) => Math.hypot(a.x - b.x, a.y - b.y);

/** 대장이 직접 본 첫 시각을 기준으로 집결, 명령 준비, 측면 압박을 반복한다. */
export function orderPhase(entry: Schedule | undefined, now: number) {
  if (entry?.rallyAt === undefined) return undefined;
  const elapsed = (now - entry.rallyAt) % 5400;
  return elapsed < 650 ? '집결' : elapsed < 1550 ? '측면 준비' : elapsed < 3950 ? '포위' : '재정비';
}

/** 명령은 위치를 전파하지 않는다. 본인이 본 목표와 대장 양쪽에 접근 가능한 근거리 병사만 반응한다. */
export function officer(state: ExperimentalClockState, actor: Actor) {
  if (!actor.company || actor.company.rank === 'captain') return;
  const { enemies, map } = getCurrentFloorState(state.game);
  const leader = enemies.find(e => e.company?.rank === 'captain' && e.company.band === actor.company?.band);
  if (!leader || distance(leader.pos, actor.pos) > 6 || !clearPath(map.tiles, actor.pos, leader.pos)) return;
  const phase = orderPhase(state.enemies.find(e => e.id === leader.id), state.timeMs);
  if (phase && phase !== '재정비') return { id: leader.id, phase };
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
