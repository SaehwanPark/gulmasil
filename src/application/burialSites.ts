import { yard, type SitePlan } from './site.ts';

/** 남쪽 독립 현관, 두 길로 갈리는 장례실, 북쪽 제단. 회랑의 끊어진 두 칸 아래도 통과할 수 있다. */
export const ossuary: SitePlan = roll => {
  const { point: p, paint, map } = yard(29, 49, Boolean(roll(0, 1)));
  paint(7, 33, 21, 47);
  paint(9, 30, 19, 32);
  paint(3, 15, 25, 29);
  paint(6, 12, 10, 15);
  paint(16, 12, 23, 15);
  paint(5, 1, 23, 13);
  // 현관 서편은 낮은 통로 또는 큰 회피실로 열리며 장례실 옆에서 다시 합류한다.
  const aisle = roll(1, 4);
  paint(6 - aisle, 25, 6, 40);
  paint(6 - aisle, 36, 8, 40);
  paint(5, roll(30, 33), 6, 34, 'wall');
  const pillars = roll(3, 5);
  for (const x of [14 - pillars, 14 + pillars]) {
    paint(x, 39, x, 39, 'wall');
    paint(x, 35, x, 36, 'wall');
  }
  paint(13, 31, 15, 32, 'wall');
  for (const y of [18, 24]) {
    const x = roll(7, 10);
    paint(x, y, x + 1, y + 2, 'wall');
    const side = roll(15, 17);
    paint(side, y + 1, side + 2, y + 1, 'wall');
  }
  // 회랑 양 끝에서 올라갈 수 있다. 중간은 뛰거나 아래로 내려와 중앙 석관을 돌아간다.
  paint(21, 14, 25, 19, 1);
  paint(21, 22, 25, 26, 1);
  for (let i = 1; i <= 4; i++) {
    paint(21, 26 + i, 24, 26 + i, 1 - i / 4);
    paint(21, 14 - i, 23, 14 - i, 1 - i / 4);
  }
  const shift = roll(-1, 1);
  paint(11 + shift, 21, 13 + shift, 22, 'wall');
  paint(9, 2, 19, 6, 1);
  for (const x of [10, 16]) {
    for (let i = 1; i <= 4; i++) paint(x, 6 + i, x + 2, 6 + i, 1 - i / 4);
    paint(x, 11, x, 11, 'wall');
  }
  return {
    map: map(14, roll(43, 46)), forward: [p(roll(11, 17), roll(2, 4))], back: [p(13, 45)], throne: p(14, 5),
    loot: p(24, 17), watch: p(21, 24),
    posts: [p(11, 29), p(17, 27), p(6, 20), p(19, 18), p(9, 12), p(16, 10), p(18, 5)],
    traps: [p(12, 25), p(17, 15), p(6, 8)],
  };
};

/** 측면 계단의 높은 묘랑과 낮은 묘지. 장벽의 틈으로 빠져나와 중앙 또는 후방에 합류한다. */
export const cemetery: SitePlan = roll => {
  const { point: p, paint, map } = yard(25, 42, Boolean(roll(0, 1)));
  paint(4, 23, 21, 40);
  paint(5, 1, 21, 18);
  paint(8, 18, 12, 23);
  paint(17, 18, 20, 23);
  paint(2, 9, 5, 32, 1.25);
  for (let i = 1; i <= 5; i++) {
    paint(3, 32 + i, 5, 32 + i, 1.25 - i / 4);
    paint(3, 9 - i, 5, 9 - i, 1.25 - i / 4);
  }
  for (const y of [12, 16, 24, 29]) paint(5, y, 5, y + 1, 'wall');
  for (const y of [8, 14, 26, 32]) {
    const left = roll(8, 11), right = roll(15, 18);
    paint(left, y, left + 1, y, 'wall');
    paint(right, y - 1, right, y + 1, 'wall');
  }
  // 동쪽 벽은 짧은 매장실 또는 골목을 남긴다. 중앙의 묘비 두 줄과 사선이 다르다.
  paint(19, 16, roll(21, 23), roll(24, 27));
  paint(20, 18, 20, 19, 'wall');
  paint(12, 19, 12, 21, 'wall');
  paint(16, 16, 17, 17, 'wall');
  return {
    map: map(13, roll(37, 39)), forward: [p(roll(8, 17), roll(2, 5))], back: [p(12, 38)], throne: p(13, 5),
    loot: p(3, 15), watch: p(13, 26),
    posts: [p(10, 28), p(18, 27), p(9, 16), p(8, 11), p(17, 12), p(13, 7)],
    traps: [p(11, 25), p(19, 14)],
  };
};
