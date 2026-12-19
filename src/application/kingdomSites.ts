import { yard, type SitePlan } from './site.ts';

/** 첫 철갑충의 돌진을 피할 앞마당과 두 길을 함께 살펴볼 수 있는 갈림길이다. */
const crossroads: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(37, 37, Boolean(roll(0, 1)), 5);
  paint(11, 22, 25, 33);
  paint(6, 10, 13, 25);
  paint(23, 10, 29, 25);
  paint(10, 3, 26, 12);
  paint(15, 12, 21, 22);
  const lip = roll(14, 17);
  paint(6, lip, 12, 22, 1);
  stairs(7, 12, 22, 1, 1);
  stairs(7, 12, lip, 1, -1);
  cover('ore', 8, 17, 9, 18);
  cover('sarcophagus', 26, roll(15, 17), 28, 18);
  for (const x of [13, 23]) {
    cover('pier', x, roll(23, 25));
    cover('pier', x, roll(9, 11));
  }
  cover('pier', 18, roll(16, 19));
  cover('ore', 11, 5, 12, 7);
  cover('grave', 24, 6);
  const gap = roll(2, 3);
  return {
    map: map(18, 31), forward: [p(18 - gap, 5), p(18 + gap, 5)], back: [], throne: p(18, 9),
    hints: { fk_mine_1: '높은 운반로에서 갱도로 내려서기', fk_crypt_1: '석관 뒤에 숨어 회랑 매복 피하기' },
    shop: p(24, 25), loot: p(26, 14), equipment: p(8, 15), watch: p(12, 11),
    guard: [{ kind: 'iron_beetle', pos: p(18, 29) }],
    posts: [p(10, 16), p(28, 14), p(17, 14), p(10, 10), p(25, 10), p(17, 7)],
    traps: [p(28, 21), p(9, 12), p(16, 12)],
  };
};

/** 옆이 열린 운반로에서 아래로 내려설 수 있다. 광산 심층에는 더 낮은 맞은편 선로가 추가된다. */
function mine(deep: boolean): SitePlan {
  return roll => {
    const { paint, map, point: p, stairs, cover } = yard(47, 50, Boolean(roll(0, 1)), 6);
    paint(11, 32, 33, 42);
    paint(16, 36, 29, 45);
    paint(11, 13, 26, 34);
    if (!deep) paint(8, 9, 12, 31);
    paint(22, 20, 32, 26);
    paint(13, 7, 32, 17);
    paint(16, 3, 30, 11);
    const inner = roll(16, 18);
    const height = deep ? 2 : 1.5;
    paint(11, 18, inner, 34, height);
    stairs(11, inner, 34, height, 1);
    stairs(11, inner, 18, height, -1);
    cover('ore', 11, 27, 12, 29);
    cover('rock', 16, 20, inner, 21);
    cover('pier', 13, roll(22, 25));
    if (deep) {
      paint(29, 16, 35, 32, 1.25);
      stairs(29, 35, 32, 1.25, 1);
      stairs(29, 35, 16, 1.25, -1);
      cover('pier', 33, 20);
      cover('ore', 29, 27, 31, 28);
    } else {
      paint(29, 15, 33, 32);
      cover('rock', 29, 21, 30, 23);
      cover('ore', 32, roll(26, 28), 33, 30);
    }
    for (const x of [11, 24, 32]) {
      const y = roll(30, 33);
      cover('rock', x, y, x + 1, y + 2);
      cover('ore', x, roll(15, 17), x + 1, 17);
    }
    cover('rock', 20, roll(35, 37), 21, 38);
    cover('ore', 20, 22, 21, roll(24, 26));
    cover('pier', 19, roll(9, 12));
    cover('pier', 28, roll(9, 12));
    const field = map(23, 42);
    const gap = roll(3, 5);
    return {
      map: field, forward: deep ? [p(23 - gap, 5), p(23 + gap, 5)] : [p(roll(17, 29), 6)],
      back: [field.startPos], throne: p(23, 11), hints: { fk_mine_2: '두 운반로 아래 감독관의 굴' },
      equipment: p(14, 30), loot: p(21, 28), watch: p(15, 25),
      guard: [{ kind: 'goblin_archer', pos: p(15, 25), existing: true },
        { kind: deep ? 'shield_bearer' : 'orc', pos: p(23, 27), existing: true }],
      posts: [p(12, 35), p(32, 35), p(20, 31), p(13, 23), p(28, 26), p(32, 23), p(14, 18),
        p(24, 21), p(32, 19), p(19, 13), p(26, 15), p(14, 9), p(26, 7)],
      traps: [p(19, 29), p(31, 19), p(10, 17), p(30, 10)],
    };
  };
}

/** 돌무덤 사이에서 시야를 끊고 양옆 회랑에서 안으로 들어간다. 내실 정예는 석관 너머에서 길을 지킨다. */
function mausoleum(inner: boolean): SitePlan {
  return roll => {
    const { paint, map, point: p, stairs, cover } = yard(45, 48, Boolean(roll(0, 1)), 5.5);
    paint(13, 30, 31, 41);
    paint(8, 12, 12, 35);
    paint(32, 12, 36, 35);
    paint(10, 30, 34, 33);
    paint(12, 3, 32, 12);
    paint(16, 12, 28, 31);
    paint(11, 20, 33, 23);
    paint(11, 10, 33, 14);
    for (const x of [8, 32]) {
      const lip = roll(15, 18);
      paint(x, lip, x + 4, 30, 1);
      stairs(x, x + 4, 30, 1, 1);
      stairs(x, x + 4, lip, 1, -1);
      cover('grave', x + 1, roll(25, 27));
      cover('sarcophagus', x + 2, 18, x + 2, 20);
      cover('pier', x + 1, roll(11, 13));
    }
    for (const x of [15, 27]) {
      const edge = roll(25, 27);
      cover('sarcophagus', x, edge, x + 2, edge + 1);
      cover('grave', x, roll(34, 36));
      cover('pier', x, roll(12, 15));
    }
    cover('sarcophagus', 20, 31, 24, 32);
    if (inner) {
      paint(14, 3, 30, 12, 1.25);
      paint(21, 13, 23, 14, 1.25);
      stairs(16, 20, 12, 1.25, 1);
      stairs(24, 28, 12, 1.25, 1);
      cover('sarcophagus', 21, 15, 23, 17);
      // 관문에서 보이는 양옆 매복에 맞서려면 석관 앞으로 돌아갈 필요 없이 여기서 회랑으로 내려선다.
      for (let i = 1; i <= 5; i++) {
        paint(17 - i, 9, 17 - i, 11, 1.25 - i / 4);
        paint(27 + i, 9, 27 + i, 11, 1.25 - i / 4);
      }
      cover('pier', 18, 10);
      cover('pier', 26, 10);
    } else {
      cover('sarcophagus', 20, 20, 20, 23);
      cover('sarcophagus', 24, 18, 24, 21);
      cover('grave', 21, roll(10, 13));
    }
    const field = map(roll(20, 24), 39);
    const gap = roll(2, 5);
    return {
      map: field, forward: inner ? [p(22 - gap, 5), p(22 + gap, 5)] : [p(roll(15, 29), 6)],
      back: [field.startPos], throne: p(22, 10), hints: { fk_crypt_2: '묘지기의 석관과 좌우 회랑' },
      equipment: p(34, 23), loot: p(10, 22), watch: p(22, 18),
      guard: [{ kind: inner ? 'necromancer' : 'skeleton', pos: p(22, 29), existing: true },
        { kind: 'wraith', pos: p(32, 25), existing: true }],
      posts: [p(13, 32), p(30, 31), p(7, 30), p(38, 28), p(18, 23), p(26, 21), p(34, 15),
        p(10, 17), p(21, 15), p(15, 10), p(28, 7)],
      traps: [p(10, 32), p(21, 24), p(36, 17), p(28, 11)],
    };
  };
}

export const kingdomFork = new Map<string, SitePlan>([
  ['fk_entrance', crossroads],
  ['fk_mine_1', mine(false)], ['fk_mine_2', mine(true)],
  ['fk_crypt_1', mausoleum(false)], ['fk_crypt_2', mausoleum(true)],
]);
