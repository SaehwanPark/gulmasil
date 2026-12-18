import { exposed, groundHeight, eyeHeight } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { sameCoord, type Actor, type Coord, type DungeonMap } from '../engine/types.ts';
import { alertLevel, noticeLimit, pursuing, searchMs, sneaking, soundMs, type Awareness, type Sighting } from './awareness.ts';
import { campaignCombat } from './clockRules.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { bodyRadius, cell } from './motion.ts';
import { enemyScale } from './projectile.ts';
import { liftOf } from './soar.ts';
import { fieldCompanies } from './stroll.ts';

/** 고정 표본 간격(ms). 이동·준비와 같은 시각이면 직전 구간의 끝에서 먼저 본다. */
export const sampleMs = 100;

/** 전용 지휘·승급과 독립된 감지 규칙이다. 이전 전장만 부대 조건을 요구한다. */
export function usesWatch(id: string, rules: number) {
  return campaignCombat(id, rules) || rules >= 37 && fieldCompanies(id, rules);
}

/** 저장 복원과 실행이 같은 방향별 감지 조건을 쓴다. */
export function directional(state: ExperimentalClockState) {
  return usesWatch(state.game.scenarioId, state.rules);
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

/** 특수 체형과 비행을 우선하고 나머지는 병종에 따라 시야·수색 수치를 고른다. */
function profile(actor: Actor, campaign: boolean) {
  if (campaign && actor.isBoss) return profiles.boss;
  if (campaign && actor.rangedRange) return profiles.bow;
  if (campaign && actor.kind === 'shield_bearer') return profiles.shield;
  if (actor.stature && actor.stature !== 'specter') return profiles.boss;
  if (actor.flight) return profiles.spirit;
  const rank = actor.company?.rank;
  if (rank === 'captain' || rank === 'shield') return profiles[rank];
  return rank === 'bow' || rank === 'hex' ? profiles.bow : profiles.soldier;
}

/** 북쪽을 0으로 시계 방향 방위각을 라디안으로 계산한다. */
export function bearing(from: Coord, to: Coord) {
  return Math.atan2(to.x - from.x, from.y - to.y);
}

type Schedule = ExperimentalClockState['enemies'][number];

/** 최초 시선은 배치와 입구만으로 정한다. 은폐한 플레이어를 따라 회전하지 않는다. */
export function guardYaw(map: DungeonMap, actor: Actor, memory: Schedule | undefined) {
  return memory?.windup?.yaw ?? memory?.facing ?? bearing(actor.company?.home ?? actor.pos, map.startPos);
}

/** 가로 세 지점에서 발·몸통·머리 표본까지 열린 비율. 벽과 지면, 천장을 모두 지난다. */
function exposure(state: ExperimentalClockState, actor: Actor, center: Coord, player: Coord) {
  const map = getCurrentFloorState(state.game).map;
  const eye = eyeHeight * enemyScale(actor) + liftOf(state, actor);
  const foot = state.air?.foot ?? groundHeight(map.ground, player);
  const dx = player.x - center.x, dy = player.y - center.y;
  const edge = bodyRadius / Math.max(.01, Math.hypot(dx, dy));
  let open = 0;
  for (const offset of [0, -edge, edge]) {
    const p = { x: player.x + dy * offset, y: player.y - dx * offset };
    if (!clearPath(map.tiles, center, p)) continue;
    const base = foot - groundHeight(map.ground, p);
    for (const height of [.15, .75, 1.29]) {
      if (exposed(map.ground, center, p, eye, height + base)) open++;
    }
  }
  return open / 9;
}
/** 라디안 방향 차이가 도 단위 시야 반각 안에 있는지 경계까지 포함해 검사한다. */
function inside(yaw: number, direction: number, halfAngle: number) {
  return Math.cos(direction - yaw) >= Math.cos(halfAngle * Math.PI / 180);
}

/** 원거리 타격의 목격자도 자신의 시야를 쓴다. 일반 이동 소리와 별개로 피격 지점이 보여야 한다. */
export function witnesses(state: ExperimentalClockState, actor: Actor, memory: Schedule, center: Coord, hit: Coord) {
  const map = getCurrentFloorState(state.game).map;
  const role = profile(actor, campaignCombat(state.game.scenarioId, state.rules));
  return Math.hypot(hit.x - center.x, hit.y - center.y) <= Math.min(3, actor.fovRadius * role.range) &&
    inside(guardYaw(map, actor, memory), bearing(center, hit), role.angle) &&
    clearPath(map.tiles, center, hit) && exposed(map.ground, center, hit, eyeHeight * enemyScale(actor) + liftOf(state, actor));
}

/** 직접 맞으면 공격을 받은 방향으로 돌아본다. 그 자리에서 식별하지 못한 공격자는 발사 칸만 기억한다. */
export function struck(state: ExperimentalClockState, actor: Actor, memory: Schedule, center: Coord,
  origin: Coord, clue: Sighting): Awareness {
  const direction = bearing(center, origin);
  const facing = memory.windup?.yaw ?? direction;
  const role = profile(actor, campaignCombat(state.game.scenarioId, state.rules));
  const close = Math.hypot(origin.x - center.x, origin.y - center.y) <= actor.fovRadius * role.range;
  const seen = (close || pursuing(memory.sighting)) && inside(facing, direction, role.angle) &&
    exposure(state, actor, center, origin) > 0;
  return { facing, sighting: seen ? { at: clue.at, pos: clue.pos } : clue, sound: undefined, notice: undefined };
}

/** 추격은 거리로 풀지 않는다. 잃어버린 뒤에는 마지막 좌표만 향하고 그 근처에서 좌우를 훑는다. */
export function watch(state: ExperimentalClockState, actor: Actor, memory: Schedule,
  player: Coord, center: Coord, elapsed: number): Awareness {
  const at = state.timeMs;
  const map = getCurrentFloorState(state.game).map;
  const role = profile(actor, campaignCombat(state.game.scenarioId, state.rules));
  const prior = memory.sighting;
  const tracking = pursuing(prior);
  const distance = Math.hypot(player.x - center.x, player.y - center.y);
  const locked = memory.windup?.yaw;
  const yaw = guardYaw(map, actor, memory);
  const direction = bearing(center, player);
  const front = inside(yaw, direction, role.angle / 2);
  const fraction = inside(yaw, direction, role.angle) && (tracking || distance <= actor.fovRadius * role.range)
    ? exposure(state, actor, center, player) : 0;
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
  const high = alertLevel(previous) === '고도 경계';
  const score = (previous?.exposure ?? 0) - elapsed * (high ? 1 : 2);
  const notice = previous && score > 0 ? { ...previous, exposure: score } : undefined;
  const goal = memory.support?.pos ?? sound?.pos ?? notice?.pos;
  const aim = goal ? bearing(center, goal) : memory.from ? bearing(memory.from, actor.pos) : guardYaw(map, actor, undefined);
  // 고도 경계에서 단서가 끊기면 마지막으로 본 방향의 양옆을 300ms마다 번갈아 살핀다.
  if (notice && goal === notice.pos && alertLevel(notice) === '고도 경계') {
    const scan = aim + (Math.floor((at - notice.at) / 300) % 2 ? .35 : -.35);
    return { facing: locked ?? Math.atan2(Math.sin(scan), Math.cos(scan)), notice };
  }
  return { facing: locked ?? aim, notice, sound };
}

/** 수색 중에는 마지막으로 본 칸 이외의 플레이어 정보를 경로에 넣지 않는다. */
export function investigate(entry: Awareness, actor: Actor, map: DungeonMap, timeMs: number, campaign: boolean) {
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
  const level = alertLevel(entry.notice);
  if (clue && level !== '의심') {
    // 사수는 이미 가까운 단서를 향해 돌진하는 대신 그 자리에서 사선을 확보한다.
    if (level === '경계' && profile(actor, campaign) === profiles.bow &&
      Math.hypot(clue.x - actor.pos.x, clue.y - actor.pos.y) <= 3) return actor.pos;
    return clue;
  }
}
