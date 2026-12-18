import type { Coord, DungeonMap, Surface, TileKind } from '../engine/types.ts';
import type { Vault } from './vaults.ts';

/** 도입한 시점, 외곽 초소 수와 북쪽 합류 구간. 입구·출구는 명소에 고정한다. */
export const profiles = {
  bridge: { since: 32, posts: 3, high: [7, 10] },
  court: { since: 30, posts: 5, high: [3, 6] },
  prison: { since: 33, posts: 4, high: [5, 7] },
  market: { since: 32, posts: 4, high: [3, 8] },
  mine: { since: 33, posts: 3, high: [5, 8] },
  doors: { since: 33, posts: 5, high: [5, 7] },
  shrine: { since: 34, posts: 4, high: [7, 10] },
  gallery: { since: 34, posts: 5, high: [8, 12] },
  fort: { since: 35, posts: 5, high: [3, 5] },
  heart: { since: 35, posts: 0, high: [7, 10] },
} as const;
export type District = keyof typeof profiles;

/** 전장 이름과 도입 규칙으로 확장 지형을 쓸 수 있는지 좁힌다. */
export function expanded(course: string | undefined, rules: number): course is District {
  return Object.entries(profiles).some(
    /** 같은 이름이어도 해당 규칙 시점에 아직 열리지 않은 외곽은 제외한다. */
    ([name, profile]) => name === course && profile.since <= rules);
}

export type Roll = (low: number, high: number) => number;
export type Pave = (x: number, y: number, tile?: TileKind, surface?: Surface) => void;

// JSON으로 저장하면 −0은 0이 된다. 처음부터 같은 값으로 유지한다.
/** 천장 없는 평면을 만들고 저장 왕복과 일치하게 음의 0을 정규화한다. */
const flat = (level: number): Surface => ({ level: level === 0 ? 0 : level, ceiling: null, riseX: 0, riseY: 0 });

/** 명소의 지역 좌표에서 외곽의 절대 높이를 계산한다. 지붕으로 뛰기 전까지 모든 계단은 1/4칸이다. */
export function outskirts(course: District, x: number, y: number): Surface {
  if (course === 'court') return flat(Math.max(0, Math.min(3.5, (19 - y) / 4)) -
    Math.max(0, Math.min(1.5, (y - 22) / 4, (40 - y) / 4)));
  const rise = Math.max(0, Math.abs(x - 9) - 9) / 4;
  if (course === 'gallery') {
    // 중앙 아치의 11칸 높이를 유지한다. 좁은 양측 회랑과 바깥 기둥 너머는 낮은 천장으로 덮는다.
    return { ...flat(0), ceiling: Math.abs(x - 9) > 11 ? 4 : 11 };
  }
  if (course === 'shrine') return flat(Math.min(1.5, Math.max(0, (18 - y) / 4)) +
    Math.max(0, Math.min(1.5, (3 - y) / 4, rise)));
  // 요새의 양쪽 성가퀴를 따라 올라가면 북쪽 높은 단에서 동서를 건너갈 수 있다.
  if (course === 'fort') return flat(Math.max(0, Math.min(3, (14 - y) / 4, Math.max(rise, -y / 4))));
  if (course === 'heart') return flat(-Math.max(0, Math.min(1.5, (16 - y) / 4, rise)));
  if (course === 'bridge') return flat(Math.max(0, Math.min(2, (13 - y) / 4, rise)));
  if (course === 'prison' || course === 'doors') return { ...flat(0), ceiling: 4 };
  if (course === 'mine') {
    const depth = Math.max(0, Math.min(1.25, (15 - y) / 4, rise));
    return { ...flat(-depth), ceiling: 4 };
  }
  // 지붕과 노점 사이로 낮은 골목이 흐른다. 두 끝에서는 다시 평지로 합류한다.
  return flat(-Math.max(0, Math.min(.75, (15 - y) / 4, (y + 4) / 4, rise)));
}

// 원형 중정의 동쪽 외벽에서 시작한다. 낮은 회랑의 두 칸 폭과 보관소 사이에 한 줄의 벽을 남긴다.
const courtRadius = 12;
const lowerRows = [21, 20, 19] as const;
const stairWidths = [7, 7, 5, 3, 1] as const;

/** 저장된 외벽에서 본선을 찾는다. 외곽 마당의 너비에 따라 보관소 쪽 마지막 벽이 달라진다. */
export function courtLamp({ tiles, startPos }: DungeonMap, entrance: number) {
  const x = startPos.x + courtRadius;
  const top = startPos.y - entrance;
  // 두 칸 폭의 남쪽 가장자리를 먼저 찾으면 새 계단과 구분된다.
  const row = lowerRows.find(y => tiles[top + y + 1]?.[x] === 'floor');
  if (row === undefined) return [];
  for (let d = stairWidths[0] - 1; d >= 0; d--) {
    if (tiles[top + row - 1]?.[x + d] === 'wall') {
      return [{ x: x + d, y: top + row, kind: 'lamp' as const, height: 2.45 }];
    }
  }
  return [];
}

/** 성문 바깥 가로벽은 도개교 남쪽에만 구멍을 낸다. 시장의 북쪽 골목은 인장 부근과 외곽 지붕을 잇는다. */
export function passages(course: District, center: Coord, top: number, entrance: number, roll: Roll, pave: Pave, rules: number) {
  const vaults: Vault[] = [];
  const court = course === 'court';
  const radius = court ? courtRadius : 9, span = court ? 20 : 15;
  if (course === 'mine') {
    // 폭파 전에는 바위가 남아 있다. 폭파 후 서쪽 평지에서 -0.75 운반로까지 양방향으로 걷는다.
    pave(center.x - 3, top + 8, 'wall', { ...flat(-.375), riseX: -.75, ceiling: 4 });
  }
  for (const side of [-1, 1]) {
    const [min, max] = profiles[course].high;
    const high = roll(min, max);
    const low = court ? roll(lowerRows[2], lowerRows[0]) : roll(entrance - 1, entrance);
    /** 좌우 선택에 맞춰 중심에서 바깥으로 잰 거리를 열로 바꾼다. */
    const axis = (distance: number) => center.x + side * distance;
    // 서쪽 망루의 순찰 반경과 보물방을 겹치지 않는다. 중정은 종탑과 회랑 사이의 간격을 지킨다.
    const start = rules < 36 || court ? span : side < 0 ? roll(13, 15) : roll(16, 20);
    if (rules >= 31) vaults.push({ gear: side < 0 ? 'weapon' : 'armor',
      /** 외곽 방향과 북쪽을 축으로 삼아 통로 내부의 좌표를 지도에 맞춘다. */
      at: (out, north) => ({ x: axis(start + out), y: top + low - north }) });
    for (const entry of [high, low]) {
      const end = entry === low ? Math.max(span, start) : span;
      for (let d = radius; d <= end; d++) {
        for (let dy = 0; dy <= 1; dy++) pave(axis(d), top + entry + dy);
      }
    }
    if (court && side > 0 && rules >= 52) {
      // 방어구 앞에서 계단의 수비대가 먼저 보이도록 북쪽으로 한 단씩 좁힌다. 본선과 다락은 그대로다.
      for (const [rise, width] of stairWidths.entries()) {
        for (let d = 0; d < width; d++) pave(axis(radius + d), top + low - 2 - rise);
      }
    }
    if (course === 'doors') {
      // 중앙문 너머 양옆의 작은 방은 북쪽 출구 홀에만 연결한다.
      pave(axis(3), top + roll(1, 3));
      const south = roll(14, 16);
      for (let d = radius; d <= span; d++) pave(axis(d), top + south);
    }
    if (course === 'prison') {
      // 세 격실의 뒤쪽 통로와 바깥 감시로를 따로 잇는다.
      pave(axis(3), top + roll(14, 15));
      const passage = roll(11, 13);
      for (let d = radius; d <= span; d++) pave(axis(d), top + passage);
    }
    if (course === 'mine') {
      // 화염을 통과해 짧게 건너거나 한 칸 옆 선로로 우회할 수 있다.
      const fire = top + roll(1, 4);
      for (let i = 0; i < 3; i++) pave(axis(span), fire + i, 'fire_trap');
    }
    if (course === 'heart') {
      // 화염 줄기 사이에 한 칸을 비워 뜨거운 바닥을 밟지 않고 외곽을 한 바퀴 돌 수 있게 한다.
      const gap = roll(-2, 2);
      for (let i = -4; i <= 4; i++) pave(axis(span + i), top - 4, i === gap ? 'floor' : 'fire_trap');
    }
    if (course === 'market') {
      // 좌판 안쪽의 시야 차폐를 보존해야 첫 교전과 옆 골목의 사수가 분리된다.
      if (rules >= 36 && side > 0) {
        // 인장 옆 동쪽 통로를 꺾어 안쪽에서 보물방으로 곧장 사선이 열리지 않게 한다.
        for (let d = 10; d <= 12; d++) pave(axis(d), top + high - 1);
        for (let dy = 0; dy < 2; dy++) pave(axis(11), top + high + dy, 'wall');
      }
      const stall = roll(10, 13);
      for (let d = radius; d < span; d++) pave(axis(d), top + stall);
    }
    if (course === 'bridge' && side < 0) pave(axis(2), top + roll(12, 17));
  }
  return vaults;
}
