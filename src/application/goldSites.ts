import { yard, type SitePlan } from './site.ts';

/** 첫 실거미 뒤에서 비스듬히 보이는 광맥과 보급대. 뛰지 않아도 뒤편의 두 단으로 접근한다. */
const lode: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(33, 45, Boolean(roll(0, 1)), 4.5);
  paint(6, 29, 26, 42);
  paint(2, 13, 13, 32);
  paint(18, 12, 29, 30);
  paint(7, 18, 25, 21);
  paint(9, 3, 25, 14);
  paint(19, 31, 25, 36, .5);
  stairs(19, 23, 31, .5, -1);
  cover('ore', 24, 35, 25, 36);
  cover('ore', 11, 35, 11, 37);
  cover('pier', 12, 31);
  cover('pier', 20, 31);
  const cut = roll(6, 9);
  paint(cut, 16, cut + 3, 25, 1.25);
  stairs(cut, cut + 3, 16, 1.25, -1);
  stairs(cut, cut + 3, 25, 1.25, 1);
  for (const x of [4, 22]) {
    const y = roll(20, 24);
    cover('ore', x, y, x + 1, y + 2);
    cover('pier', x + 2, roll(15, 18));
  }
  const vein = roll(13, 18);
  cover('ore', vein, 9, vein + 2, 10);
  return {
    map: map(16, 40), forward: [p(roll(11, 23), 4)], back: [], throne: p(16, 6),
    watch: p(cut + 1, 22), equipment: p(20, 35), loot: p(22, 34),
    guard: [{ kind: 'crypt_weaver', pos: p(16, 36) }],
    posts: [p(8, 28), p(25, 27), p(10, 20), p(5, 16), p(16, 20), p(21, 15), p(12, 10), p(22, 7)],
    traps: [p(9, 23), p(25, 20), p(18, 11)],
  };
};

/** 2층 갱도 양쪽의 작업실에는 현관에서 바로 들어간다. 두 입구의 지주가 안쪽 사선을 자른다. */
const foundry: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(37, 44, Boolean(roll(0, 1)), 4);
  paint(8, 33, 28, 41);
  paint(13, 21, 23, 37);
  paint(3, 10, 18, 27);
  paint(19, 9, 33, 27);
  paint(10, 2, 26, 14);
  for (const x of [10, 23]) {
    cover('ore', x, 35, x + 3, 36);
    cover('pier', x + 2, 32);
    cover('pier', x + 2, 21);
  }
  const level = roll(3, 5) / 4;
  const outer = roll(24, 26);
  paint(outer, 12, 32, 22, level);
  stairs(outer, 29, 22, level, 1);
  stairs(outer, 29, 12, level, -1);
  cover('ore', 30, 16, 31, 18);
  const vein = roll(7, 10);
  cover('ore', vein, 15, vein + 2, 18);
  cover('pier', 15, roll(12, 16));
  cover('pier', 20, 9);
  const bend = roll(4, 7);
  paint(bend, 26, 9, 34);
  cover('ore', roll(21, 24), 28, 24, 29);
  cover('pier', roll(9, 13), 9);
  return {
    map: map(18, 39), shop: p(12, 39), forge: p(24, 39), forward: [p(roll(13, 23), 4)], back: [], throne: p(17, 8),
    watch: p(outer, 18), equipment: p(29, 14), loot: p(31, 13),
    posts: [p(9, 27), p(18, 29), p(16, 21), p(30, 24), p(6, 13), p(18, 14), p(24, 9), p(11, 8)],
    traps: [p(17, 23), p(11, 14), p(26, 20)],
  };
};

/** 짧은 환승 갱도와 긴 수호자 광장. 승강대 위에서 양쪽 채굴장을 살핀다. */
function excavation(guardian: boolean): SitePlan {
  return roll => {
    const length = guardian ? 46 : 32;
    const { paint, map, point: p, stairs, cover } = yard(37, length, Boolean(roll(0, 1)), guardian ? 6 : 3.75);
    paint(9, 20, 27, length - 3);
    paint(4, 12, 14, 25);
    paint(21, 9, 32, 23);
    paint(8, 3, 27, 16);
    paint(roll(3, 6), roll(7, 10), 10, 14);
    paint(26, roll(5, 8), roll(30, 33), 12);
    const edge = roll(10, 13);
    paint(16, 4, 25, edge, 1);
    stairs(18, 22, edge, 1, 1);
    cover('pier', 17, 7);
    const seam = roll(6, 9);
    cover('ore', seam, 15, seam + 1, 17);
    cover('ore', 25, roll(16, 17), 26, 19);
    for (const x of [12, 22]) {
      cover('pier', x, roll(21, 23));
      if (guardian) {
        const y = roll(29, 33);
        cover('ore', x - 1, y, x + 1, y + 1);
        cover('pier', x, 38);
      }
    }
    if (guardian) {
      paint(4, 23, 8, 36, 1.5);
      stairs(4, 8, 23, 1.5, -1);
      stairs(4, 8, 36, 1.5, 1);
      paint(9, 37, 11, 42);
    }
    const posts = [p(9, 21), p(25, 22), p(30, 14), p(14, 11), p(9, 6), p(21, 8)];
    return {
      map: map(roll(16, 20), length - 5), forward: [p(roll(19, 24), 5)], back: [], throne: p(20, edge - 1),
      watch: guardian ? p(8, 28) : p(23, 11), equipment: guardian ? p(5, 25) : p(29, 12), loot: p(28, 15),
      posts: guardian ? [...posts, p(15, 34), p(24, 28), p(6, 31)] : posts,
      traps: [p(28, 13), p(9, 11), p(13, 19)],
    };
  };
}

export const goldMine = [lode, foundry, excavation(false), excavation(true)] as const;

/** 시장 양쪽 천막의 틈과 높은 상가. 교차로 너머 정면의 약탈자를 옆길에서 만날 수 있다. */
const bazaar: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(37, 45, Boolean(roll(0, 1)), 5);
  paint(8, 29, 28, 42);
  paint(3, 10, 33, 32);
  paint(12, 2, 25, 13);
  const walk = roll(23, 26);
  paint(walk, 14, 32, 28, 1.25);
  stairs(walk, 30, 28, 1.25, 1);
  stairs(walk, 30, 14, 1.25, -1);
  for (const x of [8, 20, 29]) {
    const side = roll(-1, 1);
    for (const y of [16, 24]) {
      const row = y + roll(-1, 1);
      cover('stall', x - 1 + side, row, x + 1 + side, row + 1);
    }
  }
  for (const x of [13, 22]) {
    cover('stall', x, 34, x + 1, 34);
    cover('pier', x, roll(7, 9));
  }
  cover('pier', 15, 27);
  cover('pier', 15, 16);
  return {
    map: map(18, 40), shop: p(13, 39), forward: [p(roll(15, 22), 4)], back: [], throne: p(18, 6),
    equipment: p(31, 20), loot: p(30, 20), watch: p(walk, 22),
    posts: [p(10, 32), p(23, 30), p(8, 21), p(15, 25), p(30, 27), p(17, 18), p(10, 13), p(25, 11), p(18, 7)],
    traps: [p(19, 29), p(9, 19), p(22, 13)],
  };
};

/** 하역장의 좁은 동서 연결로. 난간 너머 화물을 보고 낮은 길 끝에서 돌아 올라온다. */
const freight: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(44, 30, Boolean(roll(0, 1)), 4.5);
  paint(2, 10, 16, 27);
  paint(10, 17, 35, 24);
  paint(12, 6, 33, 13);
  paint(27, 3, 41, 22);
  const deck = roll(15, 18);
  paint(deck, 10, 26, 18, 1);
  stairs(deck, deck + 3, 10, 1, -1);
  stairs(22, 26, 18, 1, 1);
  for (const x of [7, 29]) {
    const y = roll(14, 18);
    cover('stall', x, y, x + 2, y + 1);
    cover('pier', x + 4, roll(10, 13));
  }
  cover('ore', roll(19, 23), 14, 24, 15);
  cover('pier', roll(16, 20), 21);
  cover('stall', 35, 8, 37, 9);
  return {
    map: map(8, 25), shop: p(4, 25), forward: [p(roll(33, 39), 5)], back: [], throne: p(33, 7),
    equipment: p(19, 17), loot: p(20, 17), watch: p(26, 12),
    posts: [p(14, 18), p(5, 13), p(14, 10), p(21, 10), p(24, 22), p(33, 19), p(38, 14), p(29, 8)],
    traps: [p(15, 22), p(20, 12), p(36, 11)],
  };
};

/** 징세소와 호송대 본영. 출구를 지키는 단상 앞으로 천막을 끼고 양쪽에서 접근한다. */
function caravan(chief: boolean): SitePlan {
  return roll => {
    const end = chief ? 47 : 39;
    const { paint, map, point: p, stairs, cover } = yard(39, end, Boolean(roll(0, 1)), 5);
    paint(8, 25, 30, end - 3);
    paint(4, 12, 14, 29);
    paint(24, 10, 34, 29);
    paint(9, 3, 30, 19);
    paint(13, 16, 27, 22);
    if (chief) {
      paint(14, 19, 24, 27);
      paint(16, 5, 22, 13, 1.5);
      stairs(16, 22, 13, 1.5, 1);
      cover('stall', 16, 31, 22, 32);
    } else {
      paint(12, 6, 26, 13, .75);
      stairs(12, 16, 13, .75, 1);
      stairs(22, 26, 13, .75, 1);
    }
    const post = roll(18, 21);
    paint(26, post, 32, 26, 1.25);
    stairs(26, 30, 26, 1.25, 1);
    stairs(28, 32, post, 1.25, -1);
    cover('pier', 28, 23);
    for (const x of [9, 24]) {
      const y = roll(11, 14);
      cover('stall', x, y, x + 2, y + 1);
      cover('pier', x + 1, roll(25, 28));
      cover('stall', x + 2, roll(18, 20), x + 3, 21);
      if (chief) cover('pier', x + 2, roll(35, 38));
    }
    return {
      map: map(19, end - 6), shop: p(15, end - 4), forward: [p(roll(16, 22), 5)], back: [], throne: p(19, 10),
      equipment: p(31, 22), loot: p(30, 22), watch: p(27, 22),
      posts: [p(13, 27), p(24, 24), p(9, 18), p(30, 25), p(32, 14), p(13, 12), p(25, 7), p(12, 6)],
      traps: [p(8, 25), p(23, 15), p(30, 18)],
    };
  };
}

export const undercity = [bazaar, freight, caravan(false), caravan(true)] as const;
