import { yard, type SitePlan } from './site.ts';

/** 두 화맥 사이의 좁은 직행로와 석주 뒤로 이어지는 측면의 계단. */
export const causeway: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(45, 57, Boolean(roll(0, 1)), 6);
  paint(10, 38, 34, 54);
  paint(4, 32, 16, 44);
  paint(5, 12, 16, 29);
  paint(8, 26, 13, 34);
  paint(17, 24, 28, 39);
  paint(11, 6, 27, 25);
  paint(24, 10, 40, 29);
  paint(28, 3, 37, 15);
  paint(14, 2, 30, 9);
  // 갈림길 입구에서 정령과 정면으로 마주쳐도 석주 뒤에 설 수 있다.
  for (const x of [16, 27]) {
    cover('pier', x, 48);
    const y = roll(41, 43);
    cover('rock', x - 1, y, x + 1, y + 1);
    cover('pier', x + 1, 37);
  }
  for (const x of [19, 25]) paint(x, 25, x, 38, 'fire_trap');
  cover('pier', 21, 32);
  cover('pier', 24, 28);
  const edge = roll(20, 23);
  paint(7, edge, 12, 34, 1.25);
  stairs(7, 12, 34, 1.25, 1);
  stairs(7, 12, edge, 1.25, -1);
  cover('pier', 9, roll(26, 31));
  cover('rock', 14, 18, 16, 22);
  cover('pier', 11, 12);
  const perch = roll(29, 32);
  paint(perch, 14, 38, 22, 1);
  stairs(perch, 35, 22, 1, 1);
  stairs(32, 36, 14, 1, -1);
  cover('pier', 35, 18);
  for (const x of [18, 25]) {
    const y = roll(10, 14);
    cover('rock', x, y, x + 2, y + 1);
    cover('pier', x, 7);
  }
  return {
    map: map(22, 52), forward: [p(roll(22, 28), 4)], back: [], throne: p(22, 6),
    watch: p(perch, 21), loot: p(37, 15),
    posts: [p(12, 42), p(31, 44), p(21, 36), p(9, 32), p(12, 24), p(8, 14), p(14, 11),
      p(23, 27), p(18, 18), p(25, 20), p(35, 28), p(39, 20), p(29, 12), p(35, 8), p(24, 5), p(15, 6)],
    traps: [p(8, 41), p(10, 18), p(32, 13), p(21, 10)],
  };
};

/** 상인이 머무는 전실 양쪽의 낮은 담과 계단. 귀환할 때 회랑에서 전실 앞으로 바로 내려온다. */
export const furnace: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(49, 44, Boolean(roll(0, 1)), 5.5);
  paint(16, 30, 33, 41);
  paint(4, 23, 21, 36);
  paint(28, 22, 45, 36);
  paint(9, 8, 16, 23);
  paint(33, 7, 40, 23);
  paint(14, 3, 36, 16);
  paint(18, 15, 30, 25);
  paint(13, 20, 36, 24);
  cover('rock', 21, 31, 28, 32);
  cover('pier', 18, 35);
  cover('pier', 31, 35);
  const ledge = roll(18, 20);
  paint(ledge, 22, 29, 30, 1.25);
  stairs(22, 27, 22, 1.25, -1);
  cover('pier', 25, 25);
  for (const x of [8, 34]) {
    const y = roll(26, 30);
    cover('rock', x, y, x + 3, y + 1);
    cover('pier', x + 6, 25);
    cover('pier', x + 5, 33);
  }
  paint(10, 13, 10, 20, 'fire_trap');
  paint(15, 12, 15, 19, 'fire_trap');
  const ramp = roll(32, 35);
  paint(ramp, 11, 40, 20, 1.5);
  stairs(ramp, 38, 20, 1.5, 1);
  stairs(ramp, 40, 11, 1.5, -1);
  cover('pier', ramp + 1, 14);
  for (const x of [17, 27]) {
    const y = roll(8, 11);
    cover('rock', x, y, x + 2, y + 1);
    cover('pier', x + 3, 6);
  }
  return {
    map: map(roll(22, 26), 39), forward: [p(roll(21, 26), 4)], back: [], throne: p(23, 7),
    watch: p(27, 24), loot: p(39, 13),
    posts: [p(15, 30), p(8, 33), p(6, 25), p(13, 16), p(17, 9), p(19, 19), p(24, 24),
      p(35, 33), p(43, 27), p(33, 24), p(37, 16), p(36, 8), p(30, 12), p(24, 6)],
    traps: [p(10, 31), p(36, 20), p(20, 13), p(25, 9)],
  };
};

/** 두 화맥을 가로지르는 지름길. 중간 석주 뒤로 돌거나 서쪽으로 우회해 높은 감시단을 친다. */
export const crossing: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(46, 55, Boolean(roll(0, 1)), 6);
  paint(7, 36, 33, 52);
  paint(25, 24, 40, 44);
  paint(8, 16, 28, 31);
  paint(5, 12, 13, 39);
  paint(29, 7, 36, 28);
  paint(16, 3, 33, 18);
  paint(16, 31, 23, 37);
  for (const y of [32, 35]) paint(16, y, 22, y, 'fire_trap');
  cover('pier', 18, 34);
  for (const x of [14, 23]) {
    const y = roll(40, 43);
    cover('rock', x, y, x + 2, y + 1);
    cover('pier', x + 2, 47);
    cover('pier', x, 28);
  }
  const top = roll(15, 18);
  paint(5, top, 12, 30, 1.5);
  stairs(5, 12, 30, 1.5, 1);
  stairs(5, 12, top, 1.5, -1);
  cover('pier', 9, roll(18, 23));
  cover('pier', 8, 27);
  const shelf = roll(29, 31);
  paint(shelf, 15, 36, 28, 1.25);
  stairs(shelf, 36, 28, 1.25, 1);
  stairs(shelf, 36, 15, 1.25, -1);
  cover('rock', 30, 36, 33, 37);
  cover('rock', 33, 21, 34, 23);
  cover('pier', 38, 30);
  cover('pier', 20, 25);
  cover('rock', 17, 19, 21, 20);
  for (const x of [19, 27]) {
    const y = roll(8, 11);
    cover('rock', x, y, x + 1, y + 2);
    cover('pier', x + 2, 6);
  }
  return {
    map: map(20, 50), forward: [p(roll(19, 26), 4)], back: [], throne: p(23, 8),
    watch: p(12, 26), loot: p(6, 16),
    posts: [p(12, 42), p(30, 44), p(10, 36), p(36, 39), p(27, 28), p(35, 23), p(8, 16),
      p(8, 28), p(19, 29), p(15, 24), p(26, 21), p(18, 15), p(30, 12), p(34, 9), p(18, 6), p(29, 5)],
    traps: [p(14, 38), p(30, 25), p(20, 15), p(17, 9)],
  };
};

/** 마지막 제단. 입구의 열주와 용암 사이를 지나 중앙 계단 또는 양쪽 뒷계단으로 재진입한다. */
export const highAltar: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(47, 59, Boolean(roll(0, 1)), 7);
  paint(10, 41, 36, 56);
  paint(5, 31, 18, 46);
  paint(28, 31, 41, 46);
  paint(13, 28, 33, 35);
  paint(9, 24, 16, 30);
  paint(30, 24, 37, 30);
  paint(5, 4, 41, 25);
  const edge = roll(12, 14);
  paint(12, 4, 34, edge, 1.75);
  stairs(19, 27, edge, 1.75, 1);
  for (const x of [12, 31]) {
    const end = roll(17, 19);
    paint(x, edge, x + 3, end, 1.75);
    stairs(x, x + 3, end, 1.75, 1);
    cover('pier', x + 1, 9);
    cover('pier', x + 1, roll(14, 16));
  }
  // 평지 회피 공간과 재진입 계단을 비우고 접근로의 가장자리에만 불길을 둔다.
  for (const x of [9, 36]) {
    const y = roll(33, 35);
    paint(x, y, x + 1, y + 6, 'fire_trap');
    cover('rock', x, 20, x + 1, 21);
    cover('pier', x, 13);
  }
  for (const x of [15, 29]) {
    const y = roll(37, 39);
    cover('rock', x, y, x + 2, y + 2);
    cover('pier', x, 33);
    cover('pier', x + 1, 48);
    cover('rock', x + 1, 23, x + 3, 24);
  }
  cover('rock', 21, 45, 25, 46);
  cover('pier', 20, 31);
  cover('pier', 26, 31);
  return {
    map: map(23, 54), forward: [p(23, 5)], back: [], throne: p(23, edge - 2),
    watch: p(18, 12), loot: p(7, 7),
    posts: [p(13, 44), p(32, 45), p(10, 37), p(41, 36), p(16, 34), p(27, 32), p(12, 27), p(35, 26),
      p(9, 23), p(38, 18), p(8, 13), p(19, 19), p(29, 14), p(8, 7), p(32, 8), p(39, 6)],
    traps: [p(7, 43), p(32, 32), p(36, 15), p(18, 6)],
  };
};
