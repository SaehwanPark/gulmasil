import { yard, type SitePlan } from './site.ts';

/** 남쪽 독립 현관, 두 길로 갈리는 장례실, 북쪽 제단. 회랑의 끊어진 두 칸 아래도 통과할 수 있다. */
export const ossuary: SitePlan = roll => {
  const { point: p, paint, map, cover } = yard(29, 49, Boolean(roll(0, 1)), 4);
  paint(7, 33, 21, 47);
  paint(9, 30, 19, 32);
  paint(3, 15, 25, 29);
  paint(6, 12, 10, 15);
  paint(16, 12, 23, 15);
  paint(5, 1, 23, 13);
  // 현관 서편은 낮은 통로 또는 큰 회피실로 열리며 장례실 옆에서 다시 합류한다.
  const aisle = roll(2, 5);
  paint(6 - aisle, 25, 6, 40);
  paint(6 - aisle, 36, 8, 40);
  paint(5, roll(30, 33), 6, 34, 'wall');
  const pillars = roll(3, 5);
  for (const x of [14 - pillars, 14 + pillars]) {
    cover('pier', x, 39);
    cover('sarcophagus', x, 35, x, 36);
  }
  cover('sarcophagus', 13, 31, 15, 32);
  for (const y of [18, 24]) {
    const x = roll(7, 10);
    cover('sarcophagus', x, y, x + 1, y + 2);
    const side = roll(15, 17);
    cover('sarcophagus', side, y + 1, side + 2, y + 1);
  }
  // 회랑 양 끝에서 올라갈 수 있다. 중간은 뛰거나 아래로 내려와 중앙 석관을 돌아간다.
  paint(21, 14, 25, 19, 1);
  paint(21, 22, 25, 26, 1);
  for (let i = 1; i <= 4; i++) {
    paint(21, 26 + i, 24, 26 + i, 1 - i / 4);
    paint(21, 14 - i, 23, 14 - i, 1 - i / 4);
  }
  const shift = roll(-1, 1);
  cover('sarcophagus', 11 + shift, 21, 13 + shift, 22);
  // 제단의 뒤쪽까지 같은 높이로 잇고 넓은 계단의 정면을 비워 둔다.
  paint(5, 1, 23, 8, 1);
  for (let i = 1; i <= 4; i++) paint(8, 8 + i, 20, 8 + i, 1 - i / 4);
  for (const x of [8, 20]) cover('sarcophagus', x, 4, x, 7);
  for (const x of [10, 16]) {
    cover('pier', x, 11);
  }
  return {
    map: map(14, roll(43, 46)), forward: [p(roll(11, 17), roll(6, 8))], back: [p(13, 45)], throne: p(14, 5),
    loot: p(24, 17), watch: p(21, 24),
    posts: [p(11, 29), p(17, 27), p(6, 20), p(19, 18), p(9, 12), p(16, 10), p(18, 5)],
    traps: [p(12, 25), p(17, 15), p(6, 8)],
  };
};

/** 첫 현관에는 혼자 오는 야생견만 둔다. 사수와 해골은 첫 엄폐선 뒤에서 기다린다. */
export const firstBurial: SitePlan = roll => {
  const site = ossuary(roll);
  const { startPos } = site.map;
  const west = site.watch.x > startPos.x;
  const p = (x: number, y: number) => ({ x: west ? x : site.map.width - x - 1, y });
  const posts = [p(11, 29), p(4, 26), p(4, 18), p(6, 6), p(18, 14), p(19, 19), p(22, 5)];
  return { ...site, posts, guard: [
    { kind: 'goblin_archer', pos: site.watch },
    { kind: 'skeleton', pos: { x: 11, y: 28 } },
    { kind: 'skeleton', pos: { x: 16, y: 28 } },
    { kind: 'wild_hound', pos: { ...startPos, y: startPos.y - 6 } },
  ] };
};

/** 측면 계단의 높은 묘랑과 낮은 묘지. 장벽의 틈으로 빠져나와 중앙 또는 후방에 합류한다. */
export const cemetery: SitePlan = roll => {
  const { point: p, paint, map, cover } = yard(25, 42, Boolean(roll(0, 1)));
  paint(4, 23, 21, 40);
  paint(5, 1, 21, 18);
  paint(8, 18, 12, 23);
  paint(17, 18, 20, 23);
  paint(2, 9, 5, 32, 1.25);
  for (let i = 1; i <= 5; i++) {
    paint(3, 32 + i, 5, 32 + i, 1.25 - i / 4);
    paint(3, 9 - i, 5, 9 - i, 1.25 - i / 4);
  }
  for (const y of [12, 16, 24, 29]) cover('grave', 5, y, 5, y + 1);
  for (const y of [8, 14, 26, 32]) {
    const left = roll(8, 11), right = roll(15, 18);
    cover('grave', left, y, left + 1, y);
    cover('grave', right, y - 1, right, y + 1);
  }
  // 동쪽 벽은 짧은 매장실 또는 골목을 남긴다. 중앙의 묘비 두 줄과 사선이 다르다.
  paint(19, 16, roll(21, 23), roll(24, 27));
  paint(20, 18, 20, 19, 'wall');
  cover('grave', 12, 19, 12, 21);
  cover('grave', 16, 16, 17, 17);
  const field = map(13, roll(37, 39));
  return {
    map: field, forward: [p(roll(8, 17), roll(2, 5))], back: [field.startPos], throne: p(13, 5),
    loot: p(3, 15), watch: p(13, 26),
    guard: [
      { kind: 'goblin_archer', pos: p(13, 26), existing: true },
      { kind: 'necromancer', pos: p(6, 15), existing: true },
      { kind: 'skeleton', pos: p(11, 30), existing: true },
      { kind: 'skeleton', pos: p(17, 28), existing: true },
    ],
    posts: [p(10, 28), p(18, 27), p(9, 16), p(8, 11), p(17, 12), p(13, 7)],
    traps: [p(11, 25), p(19, 14)],
  };
};
