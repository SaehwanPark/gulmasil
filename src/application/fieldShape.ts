import type { Coord, Surface, TileKind } from '../engine/types.ts';
import type { Vault } from './vaults.ts';

export type District = 'court' | 'bridge' | 'market';
export type Roll = (low: number, high: number) => number;
export type Pave = (x: number, y: number, tile?: TileKind, surface?: Surface) => void;

const flat = (level: number): Surface => ({ level, ceiling: null, riseX: 0, riseY: 0 });

/** 명소의 지역 좌표에서 외곽의 절대 높이를 계산한다. 지붕으로 뛰기 전까지 모든 계단은 1/4칸이다. */
export function outskirts(course: District, x: number, y: number): Surface {
  if (course === 'court') return flat(Math.max(0, Math.min(3.5, (19 - y) / 4)) -
    Math.max(0, Math.min(1.5, (y - 22) / 4, (40 - y) / 4)));
  const rise = Math.max(0, Math.abs(x - 9) - 9) / 4;
  if (course === 'bridge') return flat(Math.max(0, Math.min(2, (13 - y) / 4, rise)));
  // 지붕과 노점 사이로 낮은 골목이 흐른다. 두 끝에서는 다시 평지로 합류한다.
  return flat(-Math.max(0, Math.min(.75, (15 - y) / 4, (y + 4) / 4, rise)));
}

/** 성문 바깥 가로벽은 도개교 남쪽에만 구멍을 낸다. 시장의 북쪽 골목은 인장 부근과 외곽 지붕을 잇는다. */
export function passages(course: District, center: Coord, top: number, roll: Roll, pave: Pave, loot: boolean) {
  const vaults: Vault[] = [];
  const court = course === 'court';
  const radius = court ? 12 : 9, span = court ? 20 : 15;
  for (const side of [-1, 1]) {
    const high = court ? roll(3, 6) : course === 'bridge' ? roll(7, 10) : roll(3, 8);
    const low = court ? roll(19, 21) : roll(19, 20);
    const axis = (distance: number) => center.x + side * distance;
    if (loot) vaults.push({ gear: side < 0 ? 'weapon' : 'armor',
      at: (out, north) => ({ x: axis(span + out), y: top + low - north }) });
    for (const entry of [high, low]) {
      for (let d = radius; d <= span; d++) {
        for (let dy = 0; dy <= 1; dy++) pave(axis(d), top + entry + dy);
      }
    }
    if (course === 'market') {
      // 좌판 안쪽의 시야 차폐를 보존해야 첫 교전과 옆 골목의 사수가 분리된다.
      const stall = roll(10, 13);
      for (let d = radius; d < span; d++) pave(axis(d), top + stall);
    }
    if (course === 'bridge' && side < 0) pave(axis(2), top + roll(12, 17));
  }
  return vaults;
}
