import { yard, type SitePlan } from './site.ts';

/** 사수의 긴 복도와 직각으로 꺾이는 묘실. 야생견과 사수가 함께 오는 현관 양옆을 열어 둔다. */
export const cloister: SitePlan = roll => {
  const { paint, point: p, map, cover } = yard(31, 47, Boolean(roll(0, 1)), 4.25);
  paint(6, 30, 24, 44);
  paint(4, 14, 15, 32);
  paint(19, 12, 28, 33);
  paint(4, 3, 24, 16);
  paint(12, 21, 22, 25);
  const crypt = roll(2, 5);
  paint(crypt, 17, 7, 27);
  for (const x of [11, 19]) {
    cover('pier', x, 38);
    cover('sarcophagus', x - 1, 33, x + 1, 33);
  }
  cover('sarcophagus', 14, 29, 16, 30);
  const gap = roll(19, 22);
  cover('sarcophagus', 8, gap, 9, gap + 3);
  // 석관 반대편 샛길을 넓히기도 하고 회랑 아래에서 짧게 끊기도 한다.
  const arm = roll(16, 18);
  paint(14, arm, roll(17, 19), arm + 2);
  const wing = roll(3, 6);
  paint(wing, 28, 8, 34);
  cover('pier', 13, 17);
  cover('pier', 13, 24);
  for (const y of [9, 13]) {
    const x = roll(7, 10);
    cover('sarcophagus', x, y, x + 1, y);
  }
  // 회랑 두 끝의 계단으로 올라가고 중간 난간에서 횡단 통로로 떨어질 수 있다.
  paint(21, 15, 28, 28, 1.25);
  for (let i = 1; i <= 5; i++) {
    paint(21, 28 + i, 24, 28 + i, 1.25 - i / 4);
    paint(21, 15 - i, 28, 15 - i, 1.25 - i / 4);
  }
  for (const y of [18, 24]) cover('pier', roll(23, 26), y);
  cover('sarcophagus', 17, 9, 18, 12);
  return {
    map: map(15, roll(40, 42)), forward: [p(roll(10, 18), roll(4, 6))], back: [], throne: p(15, 8),
    watch: p(21, 22), loot: p(27, 17),
    posts: [p(6, 28), p(10, 25), p(11, 18), p(23, 18), p(6, 9), p(15, 13), p(21, 7)],
    traps: [p(11, 22), p(23, 16), p(9, 6)],
  };
};

/** 지하 매장실. 끊어진 중앙 둑은 짧지만 시야가 트이고, 아래에서는 석관 너머로 횡단한다. */
export const vault: SitePlan = roll => {
  const { paint, point: p, map, cover } = yard(35, 37, Boolean(roll(0, 1)), 4);
  paint(9, 23, 29, 34);
  paint(2, 8, 12, 30);
  paint(19, 7, 32, 26);
  paint(6, 1, 24, 11);
  paint(10, 13, 21, 18);
  const span = roll(14, 16);
  paint(10, roll(19, 22), 13, 24);
  paint(span, 11, span + 3, 23, 1);
  for (let i = 1; i <= 4; i++) {
    paint(span, 23 + i, span + 3, 23 + i, 1 - i / 4);
    paint(span, 11 - i, span + 3, 11 - i, 1 - i / 4);
  }
  paint(span, 16, span + 3, 17);
  for (const y of [11, 17, 23]) {
    const x = roll(5, 8);
    cover('sarcophagus', x, y, x + 1, y + 2);
    cover('pier', roll(21, 24), y + 1);
  }
  cover('sarcophagus', 13, 29, 16, 29);
  cover('sarcophagus', 23, 28, 25, 29);
  const altar = roll(26, 28);
  paint(altar, 9, 32, 17, 1);
  for (let i = 1; i <= 4; i++) paint(altar, 17 + i, 30, 17 + i, 1 - i / 4);
  cover('pier', 29, 14);
  cover('pier', 11, 7);
  return {
    map: map(roll(17, 23), 33), forward: [p(roll(7, 13), roll(2, 4))], back: [], throne: p(11, 5),
    watch: p(span + 1, 13), loot: p(31, 11),
    posts: [p(8, 27), p(11, 13), p(6, 7), p(17, 8), p(23, 12), p(26, 23), p(29, 18)],
    traps: [p(9, 21), p(26, 16), p(20, 8)],
  };
};

/** 수호자의 장례실. 양쪽 높은 회랑과 넓은 중앙 계단은 같은 제단에서 만난다. */
export const wake: SitePlan = roll => {
  const { paint, point: p, map, cover } = yard(33, 45, Boolean(roll(0, 1)), 4.75);
  paint(7, 27, 25, 42);
  paint(9, 20, 14, 26);
  paint(18, 20, 23, 26);
  paint(5, 2, 27, 21);
  const lip = roll(9, 11);
  paint(5, 2, 27, lip, 1);
  for (let i = 1; i <= 4; i++) paint(12, lip + i, 20, lip + i, 1 - i / 4);
  for (const x of [5, 24]) {
    const end = roll(18, 21);
    paint(x, 6, x + 3, end, 1);
    for (let i = 1; i <= 4; i++) paint(x, end + i, x + 3, end + i, 1 - i / 4);
    cover('pier', x + 1, roll(13, 16));
  }
  for (const x of [11, 21]) {
    cover('pier', x, 7);
    const side = roll(-1, 1);
    cover('sarcophagus', x - 1 + side, 17, x + 1 + side, 18);
    const y = roll(29, 32);
    cover('sarcophagus', x, y, x + 1, y + 1);
    cover('pier', x, 36);
  }
  const entrance = roll(14, 16);
  cover('sarcophagus', entrance, 26, entrance + 2, 28);
  return {
    map: map(16, roll(39, 41)), forward: [p(roll(14, 18), 3)], back: [], throne: p(16, lip - 1),
    watch: p(24, 18), loot: p(6, 12),
    posts: [p(9, 31), p(19, 29), p(11, 23), p(21, 23), p(8, 16), p(21, 13), p(10, 12), p(26, 10)],
    traps: [p(14, 32), p(20, 19), p(10, 13)],
  };
};
