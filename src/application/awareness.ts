import type { SkillDefinition } from '../content/schema.ts';
import { exposed } from '../engine/elevation.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { sameCoord, type Actor, type Coord, type DungeonMap } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { cell } from './motion.ts';

type Clue = { readonly at: number; readonly pos: Coord };
export type Sighting = Clue & { readonly impact?: true | undefined; readonly lostAt?: number | undefined };
export type Awareness = {
  readonly facing?: number | undefined;
  readonly sighting?: Sighting | undefined;
  readonly sound?: Clue | undefined;
  readonly notice?: { readonly at: number; readonly exposure: number; readonly pos?: Coord | undefined } | undefined;
};

/** 평지와 경사에서 같은 충돌 판정을 적용하는 수동 보행 속도 비율. */
export const sneakScale = .45;
export const recoveryMs = { landing: 300, attack: 600 } as const;
/** 먼 적 피격 뒤 조사 및 휴식 제한 시간(ms). */
export const searchMs = 4800;
/** 노출량은 거리에 따라 가중한 ms. 시선 규칙은 100ms마다, 이전 규칙은 적 준비·효과 시점에 누적한다. */
export const noticeLimit = 3600;
export const soundMs = 1800;
const radii = { run: 3, quiet: .75, landing: 4, melee: 3, sweep: 4, shot: 6, area: 6 };
type Sound = keyof typeof radii;

/** 공격력 계열과 소리가 퍼지는 범위를 분리한다. 방패 투척도 발사음이 나고 자기 강화는 조용하다. */
export function attackSound(kind: 'melee' | 'shoot' | 'skill', skill?: SkillDefinition): Sound | undefined {
  if (skill?.aoe) return skill.aoe.shape === 'cleave' || skill.aoe.shape === 'around_self' ? 'sweep' : 'area';
  if (skill?.target === 'self') return;
  return kind === 'melee' || skill?.target === 'adjacent_enemy' ? 'melee' : 'shot';
}

/** Shift를 계속 눌러도 공격 준비·착지 직후와 공중에서는 은폐가 풀린다. */
export function sneaking(state: ExperimentalClockState) {
  const action = state.pendingAction?.kind;
  return Boolean(state.sneakHeld && !state.air && action !== 'melee' && action !== 'ranged' &&
    state.timeMs >= (state.revealedUntil ?? 0));
}

/** 직접 목격을 잃기 전만 추격으로 보고 피격 지점 기억은 수색으로 구분한다. */
export function pursuing(sighting: Sighting | undefined) {
  return sighting !== undefined && !sighting.impact && sighting.lostAt === undefined;
}

/** 노출량은 내부 판정에만 쓰고, 접근과 적극 확인의 경계는 표시와 행동이 공유한다. */
export function alertLevel(notice: Awareness['notice']) {
  if (!notice) return;
  if (notice.pos && notice.exposure < noticeLimit * .3) return '의심';
  if (notice.pos && notice.exposure >= noticeLimit * .7) return '고도 경계';
  return '경계';
}

/** 목격·유효한 소리·경계 순으로 현재 논리 시각에 표시할 반응을 구한다. */
export function reaction(memory: Awareness | undefined, timeMs: number) {
  if (memory?.sighting) return pursuing(memory.sighting) ? '추격' : '수색';
  if (memory?.sound && timeMs - memory.sound.at < soundMs) return '조사';
  return alertLevel(memory?.notice);
}

/** 한 모서리까지 양쪽 길이 실제로 열리면 꺾인 거리와 감쇠 1칸을 더한다. 벽을 관통하지 않는다. */
function audible(map: DungeonMap, from: Coord, to: Coord, radius: number) {
  const dx = Math.abs(from.x - to.x), dy = Math.abs(from.y - to.y);
  if (Math.hypot(dx, dy) > radius) return false;
  /** 벽과 지면 차폐를 함께 통과하는 소리 경로인지 확인한다. */
  const open = (a: Coord, b: Coord) => clearPath(map.tiles, a, b) && exposed(map.ground, a, b);
  if (open(from, to)) return true;
  if (dx + dy + 1 > radius) return false;
  return [{ x: from.x, y: to.y }, { x: to.x, y: from.y }].some(
    /** 모서리 전후의 두 선분이 모두 열려야 소리가 돌아간다. */
    turn => open(from, turn) && open(turn, to));
}

/** 한 번 들은 위치만 조사한다. 목격·원거리 피격·지원 명령을 발소리로 덮어쓰지 않는다. */
export function makeSound(state: ExperimentalClockState, origin: Coord, kind: Sound,
  center: (state: ExperimentalClockState, actor: Actor) => Coord): ExperimentalClockState {
  if (state.rules < 29) return state;
  const floor = getCurrentFloorState(state.game);
  const sound = { at: state.timeMs, pos: cell(origin) };
  const enemies = state.enemies.map(/** 추격·지원·준비나 기존 소리 조사가 진행 중인 적은 새 소리로 덮지 않는다. */ entry => {
    if (entry.sighting || entry.support || entry.shaken || entry.windup ||
      entry.sound && state.timeMs - entry.sound.at < soundMs) return entry;
    const actor = floor.enemies.find(/** 청취자의 실제 위치를 행동 일정의 ID로 찾는다. */ enemy => enemy.id === entry.id);
    if (!actor || !audible(floor.map, origin, center(state, actor), radii[kind])) return entry;
    return { ...entry, sound };
  });
  const delay = kind === 'landing' ? recoveryMs.landing : kind === 'run' || kind === 'quiet' ? 0 : recoveryMs.attack;
  return { ...state, enemies, ...(delay && { revealedUntil: Math.max(state.revealedUntil ?? 0, state.timeMs + delay) }) };
}

/** 가까운 노출과 추격 중 재목격은 즉시 발견한다. 시야가 끊기면 남은 경계는 위치 정보 없이 감쇠한다. */
export function perceive(state: ExperimentalClockState, memory: Awareness, player: Coord, center: Coord,
  range: number, visible: boolean): Awareness {
  const at = state.timeMs;
  const distance = Math.hypot(player.x - center.x, player.y - center.y);
  const last = memory.sighting;
  const searching = last?.impact ? at - last.at < searchMs : last && at - last.at < 2400 && distance <= range + 1;
  const sighting = last && searching && !sameCoord(last.pos, center) ? last : undefined;
  if (state.rules < 29) return { sighting: visible ? { at, pos: cell(player) } : sighting };
  const sound = memory.sound && at - memory.sound.at < soundMs && !sameCoord(memory.sound.pos, center)
    ? memory.sound : undefined;
  const prior = memory.notice;
  const elapsed = prior ? at - prior.at : 0;
  const weight = distance <= 3.5 ? 3 : distance <= 5 ? 2 : 1;
  const exposure = (prior?.exposure ?? 0) + elapsed * (visible ? weight : -2);
  if (visible && (!sneaking(state) || distance <= 2.25 || last && !last.impact && searching || exposure >= noticeLimit)) {
    return { sighting: { at, pos: cell(player) } };
  }
  return { sighting, ...(sound && { sound }), ...((visible || exposure > 0) && { notice: { at, exposure } }) };
}
