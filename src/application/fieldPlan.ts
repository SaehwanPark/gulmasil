import type { Coord, DungeonMap, FloorState } from '../engine/types.ts';
import { groundWaypoint, headroom } from './ground.ts';

/** 저장된 입구가 지형 조각의 기준이다. 이전 배치는 평행 이동량이 0이다. */
export function anchor(map: DungeonMap, entrance: Coord) {
  const dx = map.startPos.x - entrance.x, dy = map.startPos.y - entrance.y;
  return /** 원본 명소의 좌표를 저장된 전장 입구에 맞춰 평행 이동한다. */ (x: number, y: number) => ({ x: x + dx, y: y + dy });
}

const axes = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/** 각 변은 양방향이다. 대각선도 열린 변을 경유해야 하므로 연결 성분은 같다. 거리는 직교 보행 칸 수다. */
export function walking(map: DungeonMap, origin: Coord, wallsOnly = false) {
  const dist = new Int32Array(map.width * map.height).fill(-1);
  const queue = [origin];
  /** 격자 좌표를 거리 배열의 행 우선 인덱스로 바꾼다. */
  const key = (p: Coord) => p.x + p.y * map.width;
  /** 출발지에서의 직교 걸음 수를 읽고 미도달이면 음수를 반환한다. */
  const distance = (p: Coord) => dist[key(p)] ?? -1;
  dist[key(origin)] = 0;
  for (const p of queue) {
    for (const [dx, dy] of axes) {
      const next = { x: p.x + dx, y: p.y + dy };
      if (distance(next) >= 0 || !groundWaypoint(map.tiles, wallsOnly ? undefined : map.ground, p, next)) continue;
      dist[key(next)] = distance(p) + 1;
      queue.push(next);
    }
  }
  return { distance, count: queue.length };
}

export class LayoutError extends Error {}

/** 실패 좌표를 담은 LayoutError를 던져 이 배치 후보의 검증을 중단한다. */
function reject(reason: string, pos: Coord): never {
  throw new LayoutError(reason + ' (' + pos.x + ',' + pos.y + ')');
}

/** 전환 전후의 실제 바닥을 대조한다. 잠긴 문은 높이를 전부 무시해도 우회할 수 없어야 한다. */
export function validateField(field: FloorState, opened: FloorState, goals: readonly Coord[], lock: Coord | undefined, roofs: readonly Coord[] = []) {
  const { map, enemies, encounters, groundItems } = field;
  const exit = opened.map.exitPos;
  if (!exit || opened.map.tiles[exit.y]?.[exit.x] !== 'stairs_exit') throw new LayoutError('출구 누락');
  const occupied = new Set<number>();
  const ids = new Set<string>();
  /**
   * 필수 배치의 좌표와 ID를 한 번씩만 등록한다.
   * @throws 필요한 공간이 부족하거나 배치가 중복된 경우.
   */
  function reserve(p: Coord, id: string, wall = false) {
    const tile = map.tiles[p.y]?.[p.x];
    const surface = map.ground?.[p.y]?.[p.x];
    const index = p.y * map.width + p.x;
    if (!surface || !tile || (!wall && (tile === 'wall' || !headroom(surface))) ||
      occupied.has(index) || ids.has(id)) reject('배치 충돌 ' + id, p);
    occupied.add(index);
    ids.add(id);
  }
  reserve(map.startPos, '입구');
  if (exit.x !== map.startPos.x || exit.y !== map.startPos.y) reserve(exit, '출구', true);
  const relic = field.relicPos ?? opened.relicPos;
  if (relic) reserve(relic, '목표');
  for (const e of [...encounters, ...enemies]) reserve(e.pos, e.id);
  for (const e of groundItems) reserve(e.pos, e.item.id);
  // 시장처럼 출발 칸이 출구인 경우 회수 명령이 열쇠가 된다. 지형으로 잠그는 문과 구분한다.
  if (!lock && (exit.x !== map.startPos.x || exit.y !== map.startPos.y || !goals.length)) reject('귀환 목표 누락', exit);
  if (lock && map.tiles[lock.y]?.[lock.x] !== 'wall' && walking(map, map.startPos, true).distance(lock) >= 0) {
    reject('잠긴 관문 우회', lock);
  }
  const before = walking(map, map.startPos);
  const after = walking(opened.map, exit);
  if (lock && after.distance(lock) < 0) reject('개방한 목표 단절', lock);
  for (const p of goals) {
    if (before.distance(p) < 0 || after.distance(p) < 0) reject('필수 동선 단절', p);
  }
  // 3칸 너비의 지붕은 양옆으로 두 걸음 이내에 언제나 낮은 본선으로 내려선다.
  const raised = new Set<number>();
  for (const p of roofs) {
    const top = map.ground?.[p.y]?.[p.x];
    if (!top || !headroom(top, .65) || map.tiles[p.y]?.[p.x] !== 'floor' ||
      before.distance(p) >= 0 || after.distance(p) >= 0 ||
      enemies.some(
        /** 지붕 착지점에 적을 겹쳐 놓지 못하게 한다. */
        e => e.pos.x === p.x && e.pos.y === p.y)) reject('지붕 착지 불가', p);
    const escape = [-1, 1].some(/** 지붕에서 남북 두 칸 안에 개방 전후 모두 지나는 보행로가 있는지 확인한다. */ dy => {
      for (const step of [1, 2]) {
        const to = { x: p.x, y: p.y + step * dy };
        const ground = map.ground?.[to.y]?.[to.x];
        if (!ground || map.tiles[to.y]?.[to.x] !== 'floor' || ground.level > top.level + .25) return false;
        if (before.distance(to) >= 0 && after.distance(to) >= 0) return true;
      }
      return false;
    });
    if (!escape) reject('지붕 복귀 단절', p);
    raised.add(p.y * map.width + p.x);
  }
  for (const [y, row] of opened.map.tiles.entries()) {
    for (const [x, tile] of row.entries()) {
      if (tile === 'wall' || raised.has(y * map.width + x)) continue;
      const p = { x, y };
      if (after.distance(p) < 0) reject('전환 후 고립', p);
      // 걸어 들어갈 수 없는 낮은 발판에 떨어지거나 높은 단에서 뛰어내린 뒤 고립되는 것을 막는다.
      if (before.distance(p) >= 0 || map.tiles[y]?.[x] === 'wall') continue;
      for (const [dx, dy] of axes) {
        const from = { x: x + dx, y: y + dy };
        if (before.distance(from) >= 0) reject('전환 전 고립', p);
      }
    }
  }
  return { before, after };
}

/** 부적합한 배치만 다음 시도에서 다시 뽑는다. 정의 누락 등 저작 오류는 즉시 전파한다. */
export function generateField<T>(seed: string, course: string, build: (attempt: number) => T) {
  const reasons: string[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return { value: build(attempt), reasons };
    } catch (error) {
      if (!(error instanceof LayoutError)) throw error;
      reasons.push(error.message);
    }
  }
  throw new LayoutError([course, seed, ...reasons].join(' · '));
}
