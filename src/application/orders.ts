import { getCurrentFloorState } from '../engine/step.ts';
import { exposed } from '../engine/elevation.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Actor, type Coord } from '../engine/types.ts';
import { pursuing } from './awareness.ts';
import { groundWaypoint } from './ground.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

type Schedule = ExperimentalClockState['enemies'][number];
/** 대장과 지원병의 거리를 연속 좌표의 직선 칸 수로 잰다. */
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
  const leader = enemies.find(
    /** 현재 부대와 같은 소속의 대장을 찾는다. */
    e => e.company?.rank === 'captain' && e.company.band === actor.company?.band);
  if (!leader || distance(leader.pos, actor.pos) > 6 || !clearPath(map.tiles, actor.pos, leader.pos) ||
    state.rules >= 27 && !exposed(map.ground, actor.pos, leader.pos)) return;
  const phase = orderPhase(state.enemies.find(
    /** 대장의 행동 일정으로 현시점의 지휘 단계를 구한다. */
    e => e.id === leader.id), state.timeMs);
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
    const lead = enemies.find(
      /** 같은 부대에서 추격 중인 첫 척후를 선두로 둔다. */
      e => e.company?.band === actor.company?.band && e.company?.rank === 'scout' &&
        state.enemies.some(/** 피격 위치를 조사하는 적과 직접 추격 중인 적을 구분한다. */ s => s.id === e.id && pursuing(s.sighting)));
    if (!lead || lead.id === actor.id) return target;
  }
  const dx = actor.pos.x - target.x, dy = actor.pos.y - target.y;
  const options = DIRECTIONS.map(
    /** 현재 칸 주위 여덟 방향을 측면 후보로 잡는다. */
    dir => offsetCoord(actor.pos, dir)).filter(
    /** 비어 있는 경유점과 사선을 확보하고 병종별 거리 조건을 지키는 칸을 남긴다. */
    pos => {
      const middle = groundWaypoint(map.tiles, map.ground, actor.pos, pos);
      if (!middle || enemies.some(
        /** 목적지나 중간 지점에 적이 서면 측면 진입을 막는다. */
        e => sameCoord(pos, e.pos) || sameCoord(middle, e.pos)) ||
        !clearPath(map.tiles, pos, target) || !exposed(map.ground, pos, target)) return false;
      const next = distance(pos, target);
      return rank === 'bow' ? next > d && next <= (actor.rangedRange ?? 0) : next < d && next >= 1.5;
    });
  // 1칸 폭에서는 추격한다. 후보 중 정면에서 더 멀어지는 쪽을 쓴다.
  if (options.length < 2) return target;
  /** 현재 추격 직선에서 옆으로 벗어난 정도를 외적의 크기로 비교한다. */
  const side = (p: Coord) => Math.abs((p.x - target.x) * dy - (p.y - target.y) * dx);
  return options.sort(/** 정면에서 더 멀리 벌어지는 칸을 우선한다. */ (a, b) => side(b) - side(a))[0] ?? target;
}

/** 병종과 대장 명령에 따라 추격 목표를 조정한다. 목표가 없을 때는 대장만 순찰한다. */
export function formationGoal(state: ExperimentalClockState, actor: Actor, target: Coord | undefined) {
  const unit = actor.company;
  if (!unit) return target;
  const { tiles } = getCurrentFloorState(state.game).map;
  /** 순찰·후퇴·포위 목표가 일반 바닥인지 검사한다. */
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
  const sides = [-1, 1].map(
    /** 목표를 사이에 둔 양쪽 측면을 만든다. */
    sign => ({ x: target.x + flank.x * sign, y: target.y + flank.y * sign }));
  if (sides.some(
    /** 두 측면 중 하나라도 막혔으면 정면 목표를 유지한다. */
    p => !open(p) || !clearPath(tiles, target, p))) return target;
  return sides[(unit.home.x + unit.home.y) % 2] ?? target;
}

/** 죽은 대장의 미실행 명령만 취소한다. 발사된 탄은 별도 일정에 남는다. */
export function releaseOrders(state: ExperimentalClockState, schedules: readonly Schedule[]) {
  return schedules.map(/** 지휘관을 잃은 부하의 미실행 일정을 취소하고 1,100ms 뒤로 미룬다. */ entry => {
    if (!entry.commander || schedules.some(
      /** 지휘관의 행동 일정이 아직 남아 있는지 확인한다. */
      s => s.id === entry.commander)) return entry;
    return { id: entry.id, at: state.timeMs + 1100, phase: 'ready' as const, shaken: true };
  });
}

/** 첫 목격 때 사선을 보완할 사수, 거리, 배치 순으로 한 명만 부른다. 목적지는 대장 앞 3칸 이내에 고정한다. */
export function rally(state: ExperimentalClockState, captain: Actor, seen: Coord,
  reachable: (actor: Actor, pos: Coord) => boolean): ExperimentalClockState {
  const { enemies, map } = getCurrentFloorState(state.game);
  const origin = captain.pos;
  const candidates = enemies.filter(
    /** 같은 부대에서 대장과 시야가 연결되는 근거리 부하를 선별한다. */
    e => e.company && e.company.rank !== 'captain' &&
      e.company.band === captain.company?.band && distance(e.pos, origin) <= 6 &&
      clearPath(map.tiles, e.pos, origin) && exposed(map.ground, e.pos, origin) &&
      state.enemies.some(
        /** 목격·지휘·준비·동요가 없는 부하만 새 명령을 받을 수 있다. */
        s => s.id === e.id && !s.sighting && !s.commander && !s.windup && !s.shaken))
    .sort(
      /** 사수를 우선하고 같은 우선순위는 대장과 가까운 순서로 정한다. */
      (a, b) => Number(b.company?.rank === 'bow') - Number(a.company?.rank === 'bow') ||
        distance(a.pos, origin) - distance(b.pos, origin));
  const goals = DIRECTIONS.flatMap(/** 각 방향으로 두세 걸음 떨어진 지점을 지원 후보로 만든다. */ dir => {
    const step = offsetCoord(origin, dir);
    const pos = offsetCoord(step, dir);
    return [pos, offsetCoord(pos, dir)];
  }).filter(
    /** 대장 세 칸 안에서 목격 지점에 더 가까운 빈 바닥만 허용한다. */
    p => distance(p, origin) <= 3 && distance(p, seen) < distance(origin, seen) &&
      map.tiles[p.y]?.[p.x] === 'floor' && !sameCoord(p, seen) &&
      !enemies.some(
        /** 다른 적이 선 칸을 지원 목적지에서 제외한다. */
        e => sameCoord(e.pos, p))).sort(
      /** 목격 위치와 가까운 후보부터 시도한다. */
      (a, b) => distance(a, seen) - distance(b, seen));
  for (const ally of candidates) {
    const pos = goals.find(/** 이 지원병이 실제로 도달할 첫 칸을 고른다. */ p => reachable(ally, p));
    if (!pos) continue;
    const support = { pos, until: state.timeMs + 2400 };
    return { ...state, enemies: state.enemies.map(
      /** 선택한 부하 한 명에만 지휘관과 만료 시각이 있는 지원 명령을 연결한다. */
      e => e.id === ally.id
        ? { ...e, commander: captain.id, support } : e) };
  }
  return state;
}
