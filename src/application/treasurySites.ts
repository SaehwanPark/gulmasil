import { yard, type SitePlan } from './site.ts';

/** 두 채의 금고를 담 사이로 지나거나, 금빛 기둥을 따라 진열대에 오른 뒤 옆 회랑으로 빠진다. */
const hoard: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(49, 51, Boolean(roll(0, 1)), 6);
  paint(10, 31, 38, 48);
  paint(4, 15, 21, 37);
  paint(27, 12, 44, 38);
  paint(17, 12, 30, 27);
  paint(11, 3, 37, 17);
  paint(22, 26, 26, 32);
  const crown = roll(17, 19);
  paint(9, crown, 17, 32, 1.5);
  stairs(9, 17, crown, 1.5, -1);
  stairs(9, 17, 32, 1.5, 1);
  paint(29, 16, 40, 31, 1);
  stairs(29, 38, 16, 1, -1);
  stairs(31, 40, 31, 1, 1);
  cover('crown', 11, 31);
  cover('crown', 16, 31);
  cover('crown', 36, 20);
  cover('ore', 12, 22, 14, 23);
  const ridge = roll(21, 25);
  cover('ore', 30, ridge, 34, ridge + 1);
  cover('pier', 24, 29);
  for (const x of [18, 29]) {
    const row = roll(35, 38);
    cover('ore', x, row, x + 1, row + 3);
    cover('pier', x, roll(19, 22));
    cover('crown', x + 1, roll(8, 11));
  }
  return {
    map: map(24, 45), forward: [p(roll(18, 30), 5)], back: [], throne: p(24, 11),
    equipment: p(13, 29), loot: p(15, 28), watch: p(37, 27),
    posts: [p(14, 38), p(26, 35), p(37, 37), p(7, 30), p(13, 24), p(33, 29), p(22, 22),
      p(39, 21), p(27, 16), p(14, 13), p(34, 11), p(19, 6), p(27, 6), p(40, 15)],
    traps: [p(25, 33), p(7, 23), p(32, 18), p(20, 12)],
  };
};

/** 상인과 재련대가 있으면 남쪽 두 천막에 붙인다. 부채꼴로 갈라진 세 길은 북쪽 단상에서 합친다. */
const arcades: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(50, 48, Boolean(roll(0, 1)), 5.5);
  paint(15, 31, 34, 45);
  paint(3, 15, 20, 36);
  paint(29, 13, 46, 36);
  paint(18, 11, 31, 34);
  paint(10, 3, 40, 19);
  for (const x of [17, 30]) cover('stall', x, 39, x + 2, 40);
  const edge = roll(14, 17);
  paint(14, 3, 35, edge, 1.25);
  for (const x of [14, 22, 31]) {
    stairs(x, x + 4, edge, 1.25, 1);
    cover('crown', x + 1, roll(8, 11));
  }
  paint(6, 19, 12, 31, .75);
  stairs(6, 11, 31, .75, 1);
  stairs(6, 11, 19, .75, -1);
  cover('ore', 8, 25, 9, 27);
  for (const x of [17, 28]) {
    const gap = roll(25, 27);
    cover('ore', x, gap, x + 3, gap + 2);
    cover('pier', x + 2, roll(31, 33));
  }
  cover('crown', 24, 24, 25, 25);
  cover('ore', 37, roll(21, 23), 39, 25);
  return {
    map: map(roll(23, 26), 42), forward: [p(roll(18, 30), 5)], back: [], throne: p(26, 12),
    shop: p(20, 40), forge: p(29, 40), equipment: p(11, 24), loot: p(9, 23), watch: p(24, 16),
    posts: [p(21, 31), p(31, 34), p(11, 31), p(14, 25), p(40, 29), p(24, 22), p(33, 21),
      p(7, 18), p(41, 16), p(18, 14), p(28, 12), p(18, 6), p(33, 7)],
    traps: [p(15, 31), p(24, 27), p(33, 16), p(43, 20)],
  };
};

/** 마지막 연결층은 보물을 찾으러 옆으로 빠지지 않으면 두 기둥 사이를 곧장 지난다. */
const passage: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(43, 36, Boolean(roll(0, 1)), 5);
  paint(12, 20, 30, 33);
  paint(5, 10, 37, 24);
  paint(14, 3, 29, 13);
  paint(3, 15, 12, 27);
  paint(29, 7, 39, 17);
  const lip = roll(12, 14);
  paint(6, lip, 14, 21, 1);
  stairs(6, 14, 21, 1, 1);
  stairs(8, 14, lip, 1, -1);
  paint(28, 11, 34, 22, 1.25);
  stairs(28, 34, 11, 1.25, -1);
  stairs(28, 34, 22, 1.25, 1);
  for (const x of [17, 24]) {
    const y = roll(16, 19);
    cover('ore', x, y, x + 1, y + 2);
    cover('crown', x + 1, roll(9, 11));
    cover('pier', x, roll(24, 26));
  }
  cover('crown', 32, 16);
  cover('ore', 8, 16, 9, 17);
  return {
    map: map(roll(19, 23), 31), forward: [p(roll(17, 26), 5)], back: [], throne: p(21, 10),
    equipment: p(30, 17), loot: p(31, 17), watch: p(12, 15),
    posts: [p(13, 22), p(20, 21), p(26, 21), p(7, 20), p(35, 19), p(31, 13),
      p(16, 13), p(23, 12), p(19, 7), p(26, 7), p(36, 9)],
    traps: [p(13, 17), p(24, 14), p(16, 10), p(33, 15)],
  };
};

/** 왕좌 아래로는 광역 예고를 벗어날 넓은 마당이 있다. 두 바깥 날개와 정면의 세 계단은 퇴로도 된다. */
const throne: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(51, 61, Boolean(roll(0, 1)), 7);
  paint(11, 39, 39, 58);
  paint(4, 22, 17, 45);
  paint(33, 22, 46, 45);
  paint(18, 21, 32, 44);
  paint(9, 10, 41, 29);
  paint(15, 3, 35, 16);
  const edge = roll(15, 18);
  paint(15, 3, 35, edge, 1.5);
  for (const x of [15, 22, 31]) {
    stairs(x, x === 22 ? 28 : x + 4, edge, 1.5, 1);
    cover('crown', x + 1, roll(6, 8));
  }
  for (const x of [7, 37]) {
    const end = roll(26, 28);
    paint(x, end, x + 6, 39, 1.25);
    stairs(x, x + 6, 39, 1.25, 1);
    stairs(x, x + 6, end, 1.25, -1);
    cover('pier', x + 1, roll(31, 34));
    cover('ore', x + 4, 35, x + 5, 36);
  }
  for (const x of [18, 32]) {
    cover('crown', x, 13);
    cover('crown', x, roll(25, 27));
    cover('pier', x, roll(43, 48));
  }
  const y = roll(32, 35);
  cover('ore', 21, y, 29, y + 1);
  cover('crown', 25, 42);
  return {
    map: map(25, 54), forward: [p(roll(24, 28), 5)], back: [], throne: p(25, 13),
    equipment: p(40, 33), loot: p(40, 32), watch: p(10, 30),
    posts: [p(13, 45), p(33, 42), p(23, 41), p(17, 33), p(29, 30), p(9, 37), p(22, 27),
      p(36, 28), p(43, 37), p(13, 21), p(39, 13), p(20, 15), p(31, 17), p(20, 7), p(31, 7)],
    traps: [p(21, 38), p(40, 30), p(12, 32), p(29, 25)],
  };
};

export const treasury = [hoard, arcades, passage, throne] as const;
