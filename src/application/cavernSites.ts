import { yard, type SitePlan } from './site.ts';

/** 입구에서 낮은 포자 길과 바위턱이 함께 보인다. 턱 아래로 빠져도 북쪽 끝에 두 단이 있다. */
export const spring: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(39, 52, Boolean(roll(0, 1)), 5);
  paint(9, 38, 29, 49);
  paint(12, 36, 24, 41);
  paint(16, 28, 21, 38);
  paint(roll(4, 7), 13, 29, 28);
  paint(12, 23, 26, 30);
  paint(19, 6, 35, 23);
  paint(7, 2, 27, 10);
  paint(10, 8, 17, 15);
  // 좌우 한쪽은 입구까지 통하는 우회 굴, 다른 한쪽은 보상으로 이어지는 높은 암반이다.
  const tunnel = roll(7, 10);
  paint(tunnel, 26, tunnel + 2, 40);
  paint(18, 31, 20, 37, .5);
  stairs(18, 20, 31, .5, -1);
  paint(16, 34, 17, 34, 'poison_cloud');
  cover('rock', 21, 31, 21, 33);
  cover('cap', 14, 39);
  cover('cap', 23, 38);
  cover('rock', 12, 42, 13, 43);
  cover('rock', 24, 43, 26, 44);
  const ledge = roll(26, 28);
  paint(ledge, 7, 35, 20, 1.25);
  stairs(ledge, 35, 20, 1.25, 1);
  stairs(ledge, 35, 7, 1.25, -1);
  cover('cap', 32, 15);
  for (const x of [10, 20]) {
    const y = roll(17, 22);
    cover('rock', x, y, x + 2, y + 2);
    cover('cap', x + 3, y - 1);
    cover('cap', x, roll(5, 8));
  }
  return {
    map: map(19, 47), forward: [p(roll(8, 15), 4)], back: [], throne: p(15, 6),
    watch: p(ledge, 17), loot: p(33, 10),
    posts: [p(9, 28), p(17, 26), p(26, 24), p(8, 16), p(18, 18), p(32, 12), p(19, 8), p(9, 6)],
    traps: [p(14, 23), p(24, 14), p(12, 7)],
  };
};

/** 상점 뒤 바위에 몸을 숨길 수 있다. 일찍 갈라진 길이 긴 돌 선반과 버섯 군락에서 합류한다. */
export const rift: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(46, 43, Boolean(roll(0, 1)), 4.75);
  paint(3, 28, 19, 40);
  paint(6, 24, 14, 30);
  paint(2, 10, 18, 25);
  paint(13, 7, 26, 18);
  paint(24, 3, 42, 21);
  paint(28, 17, 39, 30);
  paint(15, 30, 36, 34);
  paint(roll(16, 19), 21, 31, 26);
  cover('rock', 8, 30, 11, 31);
  cover('cap', 6, 33);
  cover('cap', 17, 32);
  const bed = roll(24, 26);
  paint(19, bed, 27, bed, 'poison_cloud');
  const ridge = roll(7, 10);
  paint(ridge, 11, 19, 22, 1);
  stairs(ridge, 13, 22, 1, 1);
  stairs(15, 19, 11, 1, -1);
  cover('cap', ridge + 1, 17);
  cover('rock', 16, 13, 17, 15);
  const perch = roll(28, 30);
  paint(perch, 20, 36, 29, .75);
  stairs(perch, 36, 29, .75, 1);
  stairs(32, 36, 20, .75, -1);
  for (const x of [26, 34]) {
    const y = roll(9, 13);
    cover('rock', x, y, x + 2, y + 1);
    cover('cap', x + 3, y + 1);
    cover('cap', x + 5, roll(5, 9));
  }
  return {
    map: map(roll(8, 12), 38), forward: [p(roll(33, 40), 4)], back: [], throne: p(35, 6),
    watch: p(32, 24), loot: p(ridge + 2, 12),
    posts: [p(7, 24), p(25, 32), p(35, 24), p(7, 13), p(21, 15), p(30, 17), p(39, 11), p(26, 7)],
    traps: [p(6, 16), p(29, 16), p(33, 7)],
  };
};

/** 양쪽 둥지를 연결하는 좁은 목. 암반 뒤로 물러나면 두 방향의 사선이 동시에 끊긴다. */
export const nursery: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(43, 49, Boolean(roll(0, 1)), 5.25);
  paint(12, 35, 30, 46);
  paint(6, 26, 21, 37);
  paint(3, 14, 16, 30);
  paint(22, 17, 39, 34);
  paint(28, 12, 36, 19);
  paint(10, 8, 32, 15);
  paint(15, 2, 28, 9);
  paint(16, 20, 24, 23);
  paint(24, 33, 28, 38);
  const path = roll(17, 20);
  paint(path, 23, path + 2, 29);
  paint(path, 25, path + 1, 25, 'poison_cloud');
  cover('rock', 15, 32, 17, 35);
  cover('rock', 23, 36, 25, 37);
  cover('cap', 19, 38);
  const low = roll(19, 21);
  paint(5, low, 13, 29, 1.25);
  stairs(8, 13, 29, 1.25, 1);
  stairs(5, 11, low, 1.25, -1);
  const high = roll(24, 27);
  paint(high, 15, 35, 26, 1);
  stairs(30, 35, 26, 1, 1);
  stairs(high, 31, 15, 1, -1);
  for (const x of [8, 30]) {
    const y = roll(21, 24);
    cover('rock', x, y, x + 1, y + 1);
    cover('cap', x + 3, y - 1);
    cover('cap', x + 1, roll(15, 17));
  }
  cover('rock', 19, 10, 22, 11);
  cover('cap', 24, 6);
  return {
    map: map(roll(19, 23), 44), forward: [p(roll(17, 26), 3)], back: [], throne: p(21, 6),
    watch: p(13, 23), loot: p(34, 18),
    posts: [p(11, 35), p(28, 34), p(18, 24), p(9, 25), p(30, 20), p(15, 14), p(27, 12), p(20, 6)],
    traps: [p(12, 19), p(33, 27), p(25, 11)],
  };
};

/** 여왕실 양 끝의 높은 선반과 중앙 평지. 독구름이 퍼질 때 바위 뒤나 반대쪽 입구로 달린다. */
export const hollow: SitePlan = roll => {
  const { paint, point: p, map, cover, stairs } = yard(39, 52, Boolean(roll(0, 1)), 5.5);
  paint(10, 37, 28, 49);
  paint(6, 29, 31, 40);
  paint(11, 24, 15, 30);
  paint(23, 24, 27, 30);
  paint(4, 6, 34, 25);
  paint(11, 2, 27, 11);
  const y = roll(32, 35);
  cover('rock', 17, y, 21, y + 2);
  cover('cap', 13, 40);
  cover('cap', 25, 40);
  paint(24, 27, 26, 27, 'poison_cloud');
  for (const x of [5, 29]) {
    const lip = roll(16, 20);
    paint(x, 12, x + 4, lip, 1.5);
    stairs(x, x + 4, lip, 1.5, 1);
    stairs(x, x + 4, 12, 1.5, -1);
    cover('cap', x + 2, roll(13, 16));
  }
  for (const x of [12, 24]) {
    const south = roll(16, 19);
    cover('rock', x, south, x + 2, south + 1);
    cover('cap', x + 1, roll(8, 10));
    cover('rock', x - 1, 33, x, 35);
  }
  return {
    map: map(19, roll(46, 48)), forward: [p(roll(16, 22), 4)], back: [], throne: p(19, 11),
    watch: p(29, 15), loot: p(6, 12),
    posts: [p(11, 36), p(24, 36), p(16, 30), p(25, 24), p(9, 14), p(20, 18), p(30, 10), p(12, 7)],
    traps: [p(14, 21), p(27, 15), p(22, 7)],
  };
};
