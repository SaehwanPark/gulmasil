import { exposed, groundHeight, eyeHeight } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { sameCoord, type Actor, type Coord, type DungeonMap } from '../engine/types.ts';
import { noticeLimit, searchMs, sneaking, soundMs, type Awareness } from './awareness.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { bodyRadius, cell } from './motion.ts';
import { liftOf } from './soar.ts';
import { fieldCompanies } from './stroll.ts';

/** 고정 표본 간격(ms). 이동·준비와 같은 시각이면 직전 구간의 끝에서 먼저 본다. */
export const sampleMs = 100;

export function directional(state: ExperimentalClockState) {
  return state.rules >= 37 && fieldCompanies(state.game.scenarioId, state.rules);
}

// 구역별 감지 반경을 상한으로 둔다. 각도는 정면에서 한쪽 끝까지의 도수, 수색 시간은 ms다.
const profiles = {
  soldier: { range: 1, angle: 70, rate: 1.6, search: 3600 },
  bow: { range: 1, angle: 55, rate: 1.8, search: 3000 },
  shield: { range: .9, angle: 80, rate: 1.3, search: 4200 },
  spirit: { range: 1, angle: 105, rate: 2.1, search: 3600 },
  captain: { range: 1, angle: 85, rate: 2, search: 4800 },
  boss: { range: 1, angle: 110, rate: 2.5, search: 5400 },
};

export function profile(actor: Actor) {
  if (actor.stature && actor.stature !== 'specter') return profiles.boss;
  if (actor.flight) return profiles.spirit;
  const rank = actor.company?.rank;
  if (rank === 'captain' || rank === 'shield') return profiles[rank];
  return rank === 'bow' || rank === 'hex' ? profiles.bow : profiles.soldier;
}

export function bearing(from: Coord, to: Coord) {
  return Math.atan2(to.x - from.x, from.y - to.y);
}

/** 최초 시선은 배치와 입구만으로 정한다. 은폐한 플레이어를 따라 회전하지 않는다. */
export function guardYaw(map: DungeonMap, actor: Actor) {
  return bearing(actor.company?.home ?? actor.pos, map.startPos);
}

/** 가로 세 지점에서 발·몸통·머리 표본까지 열린 비율. 벽과 지면, 천장을 모두 지난다. */
function exposure(map: DungeonMap, center: Coord, eye: number, player: Coord, lift: number) {
  const dx = player.x - center.x, dy = player.y - center.y;
  const edge = bodyRadius / Math.max(.01, Math.hypot(dx, dy));
  let open = 0;
  for (const offset of [0, -edge, edge]) {
    const p = { x: player.x + dy * offset, y: player.y - dx * offset };
    if (!clearPath(map.tiles, center, p)) continue;
    const base = groundHeight(map.ground, player) + lift - groundHeight(map.ground, p);
    for (const height of [.15, .75, 1.29]) {
      if (exposed(map.ground, center, p, eye, height + base)) open++;
    }
  }
  return open / 9;
}

type Schedule = ExperimentalClockState['enemies'][number];

/** 추격은 거리로 풀지 않는다. 잃어버린 뒤에는 마지막 좌표만 향하고 그 근처에서 좌우를 훑는다. */
export function watch(state: ExperimentalClockState, actor: Actor, memory: Schedule,
  player: Coord, center: Coord, elapsed: number): Awareness {
  const at = state.timeMs;
  const map = getCurrentFloorState(state.game).map;
  const role = profile(actor);
  const prior = memory.sighting;
  const tracking = prior && !prior.impact && prior.lostAt === undefined;
  const distance = Math.hypot(player.x - center.x, player.y - center.y);
  const locked = memory.windup?.yaw;
  const yaw = locked ?? memory.facing ?? guardYaw(map, actor);
  const direction = bearing(center, player);
  const cosine = Math.cos(direction - yaw);
  const front = cosine >= Math.cos(role.angle * Math.PI / 360);
  const inCone = cosine >= Math.cos(role.angle * Math.PI / 180);
  const lift = state.air ? state.air.foot - groundHeight(map.ground, player) : 0;
  const fraction = inCone && (tracking || distance <= actor.fovRadius * role.range)
    ? exposure(map, center, eyeHeight + liftOf(state, actor), player, lift) : 0;
  const previous = memory.notice;
  if (fraction > 0) {
    const pace = distance <= 2.25 ? 8 : distance <= 3.5 ? 5 : distance <= 5 ? 3.5 : 2.5;
    const hidden = sneaking(state);
    const gain = elapsed * pace * role.rate * fraction * (front ? 1 : .4) * (hidden ? .18 : 3);
    const score = (previous?.exposure ?? 0) + Math.round(gain);
    const facing = locked ?? direction;
    const close = front && fraction >= .5 && distance <= (hidden ? 1.6 : 2.25);
    if (prior && !prior.impact || score >= noticeLimit || close) {
      return { facing, sighting: { at, pos: cell(player) } };
    }
    if (score > 0) return { facing, notice: { at, exposure: score, pos: cell(player) } };
  }
  if (prior) {
    const pos = prior.pos;
    const lostAt = prior.lostAt ?? at;
    const age = at - lostAt;
    if (prior.impact ? at - prior.at < searchMs : age < role.search) {
      const arrived = sameCoord(pos, actor.pos);
      const scan = Math.floor((prior.impact ? at - prior.at : age) / 600);
      const facing = locked ?? (arrived ? ((scan + 2) % 4 - 2) * Math.PI / 2 : bearing(center, pos));
      return { facing, sighting: prior.impact ? prior : { ...prior, lostAt } };
    }
  }
  const sound = memory.sound && at - memory.sound.at < soundMs && !sameCoord(memory.sound.pos, actor.pos)
    ? memory.sound : undefined;
  // 잠깐 가려지면 고도 경계는 단서를 더 오래 붙잡고 계속 확인한다.
  const high = previous && previous.exposure >= noticeLimit * .7;
  const score = (previous?.exposure ?? 0) - elapsed * (high ? 1 : 2);
  const notice = previous && score > 0 ? { ...previous, at, exposure: score } : undefined;
  const goal = memory.support?.pos ?? sound?.pos ?? notice?.pos;
  const facing = locked ?? (goal ? bearing(center, goal) : memory.from ? bearing(memory.from, actor.pos)
    : guardYaw(map, actor));
  return { facing, notice, sound };
}

/** 수색 중에는 마지막으로 본 칸 이외의 플레이어 정보를 경로에 넣지 않는다. */
export function investigate(entry: Awareness, actor: Actor, map: DungeonMap, timeMs: number) {
  const last = entry.sighting;
  if (last?.lostAt !== undefined) {
    const step = Math.floor((timeMs - last.lostAt) / 600);
    const p = last.pos;
    if (sameCoord(actor.pos, p)) {
      const angle = step * Math.PI / 2;
      const next = { x: p.x + Math.round(Math.sin(angle)), y: p.y - Math.round(Math.cos(angle)) };
      if (map.tiles[next.y]?.[next.x] === 'floor') return next;
    }
    return p;
  }
  if (last?.impact) return last.pos;
  const clue = entry.notice?.pos;
  if (clue && entry.notice && entry.notice.exposure >= noticeLimit * .3) {
    // 사수는 이미 가까운 단서를 향해 돌진하는 대신 그 자리에서 사선을 확보한다.
    if (entry.notice.exposure < noticeLimit * .7 && profile(actor) === profiles.bow &&
      Math.hypot(clue.x - actor.pos.x, clue.y - actor.pos.y) <= 3) return actor.pos;
    return clue;
  }
}
