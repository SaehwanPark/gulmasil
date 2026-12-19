import { yard, type SitePlan } from './site.ts';

/** 세 귀환로에서 내려다보이는 분지. 서쪽은 능선 뒤로, 동쪽은 봉화굴 위쪽으로 돌아갈 수 있다. */
const summit: SitePlan = roll => {
  const { paint, point: p, map, stairs, cover } = yard(27, 26, false);
  paint(2, 2, 21, 21);
  paint(5, 1, 19, 2);
  paint(7, 21, 16, 23);
  paint(20, 6, 24, 16);
  paint(2, 18, 21, 21, 1.25);
  paint(7, 21, 16, 23, 1.25);
  stairs(2, 7, 18, 1.25, -1);
  stairs(13, 17, 18, 1.25, -1);
  paint(2, 1, 21, 4, 1);
  stairs(2, 21, 4, 1, 1);
  for (const x of [7, 13]) {
    cover('pine', x, roll(6, 8));
    cover('rock', x, roll(9, 10), x, 11);
    cover('rock', x, roll(14, 16));
    cover('pine', x, roll(20, 21));
  }
  cover('rock', 8, 15, 9, 16);
  cover('rock', 11, roll(16, 17), 12, 17);
  const watch = roll(18, 20);
  paint(watch, 9, 23, 12, 1);
  stairs(watch, 23, 12, 1, 1);
  cover('pine', 17, roll(5, 7));
  cover('rock', 15, roll(9, 11));
  cover('rock', roll(19, 21), 17);
  cover('pine', 23, roll(8, 11));
  return {
    map: map(10, 19), back: [p(17, 19), p(3, 19), p(10, 18)],
    forward: [p(10, 2), p(3, 2), p(17, 2)], reserved: [p(10, 6)],
    watch: p(10, 6), throne: p(10, 9), loot: p(21, 10),
    posts: [p(5, 7), p(17, 14), p(6, 10), p(16, 6)], traps: [],
  };
};

/** 정문 사선과 배수로를 긴 벽으로 나눈다. 수문을 연 경우에만 그 너머의 빈칸에서 시작한다. */
const sluice: SitePlan = roll => {
  const { paint, point: p, map, stairs, cover } = yard(26, 25, false);
  paint(2, 2, 21, 21, 1);
  paint(8, 1, 14, 2, 1);
  paint(6, 21, 15, 22, 1);
  paint(20, 6, 23, 17, 1);
  paint(2, 10, 21, 14);
  for (const x of [2, 14]) {
    stairs(x, x + 5, 18, 1, -1);
    stairs(x, x + 5, 6, 1, 1);
  }
  paint(8, 9, 12, 9);
  paint(5, 9, 7, 9);
  cover('pier', 6, 13, 6, 17);
  cover('pier', 8, 14, 8, 17);
  cover('pier', 12, roll(14, 15), 12, 17);
  cover('pier', 7, roll(10, 11));
  cover('pier', 13, roll(9, 11));
  for (const x of [6, 14]) {
    cover('crown', x, roll(4, 6));
    cover('pier', x, roll(7, 8));
  }
  cover('crown', roll(9, 11), 6);
  cover('pier', 18, roll(9, 11), 18, 13);
  cover('rock', 19, roll(15, 17));
  return {
    map: map(10, 19), back: [p(17, 19)], forward: [p(10, 2)], reserved: [p(4, 12)],
    encounter: p(9, 19), throne: p(10, 9), loot: p(21, 12), watch: p(8, 19),
    guard: [{ kind: 'goblin_archer', pos: p(8, 19), existing: true }],
    posts: [p(4, 5), p(14, 14), p(19, 16), p(17, 6)], traps: [],
  };
};

/** 중앙 경사에서 감시자가 여섯 칸을 내려다본다. 양쪽 바위가 첫 사격 전에 벗어날 틈을 만든다. */
const ridge: SitePlan = roll => {
  const { paint, point: p, map, stairs, cover } = yard(26, 25, false);
  paint(2, 2, 21, 21);
  paint(5, 20, 14, 23);
  paint(19, 4, 23, 13, 1.5);
  paint(2, 1, 21, 13, 1.5);
  stairs(2, 21, 13, 1.5, 1);
  paint(6, 4, 14, 8, 2.5);
  for (const x of [2, 15]) {
    for (let i = 1; i <= 3; i++) {
      paint(x, 2 + i, x + 3, 2 + i, 1.5 + i / 4);
      paint(x, 9 - i, x + 3, 9 - i, 1.5 + i / 4);
    }
  }
  for (const x of [7, 13]) {
    cover('rock', x, roll(15, 16), x, 17);
    cover('rock', x, roll(10, 11), x, 12);
    cover('pine', x, roll(5, 8));
    cover('pine', x, roll(20, 21));
  }
  cover('rock', roll(9, 11), 5, 11, 6);
  cover('pine', roll(15, 17), 11);
  cover('rock', 19, roll(12, 14), 20, 15);
  cover('pine', 3, roll(13, 15));
  return {
    map: map(10, 19), back: [p(17, 19)], forward: [p(10, 2)],
    throne: p(10, 13), fixedBoss: true, watch: p(10, 13), loot: p(18, 9),
    posts: [p(3, 7), p(19, 6), p(6, 14)], traps: [p(14, 9), p(8, 7)],
  };
};

/** 두 편도 문에서 반대편 난간이 보인다. 왕좌 뒤의 높은 북쪽 계단은 영주를 처치해도 직접 사용해야 한다. */
const keep: SitePlan = roll => {
  const { paint, point: p, map, stairs, cover } = yard(25, 26, false, 6);
  paint(2, 2, 21, 21);
  paint(7, 1, 13, 2, 1);
  paint(7, 20, 16, 23);
  paint(18, 8, 22, 16);
  paint(2, 2, 21, 4, 1);
  paint(2, 16, 6, 21, 1);
  stairs(2, 6, 16, 1, -1);
  paint(14, 18, 21, 21, 1.5);
  stairs(14, 21, 18, 1.5, -1);
  for (const x of [4, 16]) {
    stairs(x - 2, x + 2, 4, 1, 1);
    const inner = x === 4 ? 6 : 14;
    cover('crown', inner, roll(10, 11));
    cover('pier', inner, roll(6, 7));
    cover('crown', inner, roll(14, 16), inner, 16);
  }
  cover('pier', 7, 13, 7, roll(17, 19));
  cover('pier', 13, roll(14, 16), 13, 19);
  cover('pier', 8, roll(5, 7));
  cover('crown', 10, roll(6, 7));
  cover('pier', 12, roll(4, 7));
  cover('pier', 19, roll(8, 10));
  cover('crown', 20, roll(13, 15));
  return {
    map: map(10, 19), forward: [p(10, 1)], back: [], reserved: [p(3, 19), p(17, 19)],
    throne: p(10, 9), watch: p(12, 10), loot: p(20, 10),
    posts: [p(4, 7), p(10, 17), p(14, 9)], traps: [p(8, 11), p(12, 8)],
  };
};

export const northernMarch = new Map<string, SitePlan>([
  ['peaks', summit], ['fort', sluice], ['pass', ridge], ['castle', keep],
]);
