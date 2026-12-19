import { northernMarch } from './marchNorth.ts';
import { yard, type SitePlan } from './site.ts';

/** 서쪽 소나무 뒤는 수도원으로 향하는 그늘길이다. 물레방아로 곧장 가면 동쪽 궁수에게 측면을 보인다. */
const westWood: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(26, 25, false);
  paint(2, 2, 20, 20);
  paint(6, 1, 13, 2);
  paint(7, 20, 18, 22);
  paint(18, 5, 22, 18);
  for (const x of [2, 5, 15, 18]) {
    cover('pine', x, 1);
    cover('pine', x, 23);
  }
  for (const y of [4, 8, 12, 16, 20]) {
    cover('pine', 1, y);
    cover('pine', 24, y);
  }
  const ridge = roll(4, 6);
  paint(2, 7, ridge, 14, .75);
  stairs(2, ridge, 7, .75, -1);
  stairs(2, ridge, 14, .75, 1);
  paint(17, 8, 22, 14, 1);
  stairs(17, 22, 8, 1, -1);
  stairs(17, 22, 14, 1, 1);
  for (const x of [3, 8, 16, 19]) {
    cover('pine', x, roll(5, 7));
    cover('pine', x, roll(14, 16));
  }
  cover('pine', 7, roll(9, 11), 7, 12);
  cover('pine', 13, roll(5, 8));
  cover('rock', 11, roll(8, 9), 12, 9);
  cover('rock', 12, 17, 13, roll(17, 18));
  cover('pine', 20, roll(9, 11));
  cover('pine', roll(13, 16), 21);
  return {
    map: map(10, 19), forward: [p(10, 2), p(3, 2)], back: [p(17, 19)],
    watch: p(14, 12), lookout: 'goblin_archer', throne: p(10, 7), loot: p(19, 11),
    posts: [p(13, 14), p(8, 6), p(5, 10), p(18, 13)], traps: [p(15, 7)],
  };
};

/** 은광 입구의 0.75칸 낙차만 장화가 받쳐 준다. 북쪽 절단면은 반대편 계단으로 돌거나 뛰어오른다. */
const silverMine: SitePlan = roll => {
  const { paint, map, point: p, cover, crossing } = yard(26, 25, false, 5);
  paint(2, 2, 21, 21, 1);
  paint(5, 1, 16, 2, 1);
  paint(6, 21, 17, 22, 1);
  paint(20, 5, 23, 14, 1);
  paint(6, 13, 14, 18, .25);
  for (const [a, b] of [[2, 5], [15, 21]] as const) {
    for (let i = 1; i <= 3; i++) {
      paint(a, 19 - i, b, 19 - i, 1 - i / 4);
      paint(a, 12 + i, b, 12 + i, 1 - i / 4);
    }
  }
  crossing(10, 18);
  for (let i = 1; i <= 3; i++) {
    paint(6, 9 - i, 15, 9 - i, 1.75);
    paint(6, 2 + i, 15, 2 + i, 1.75);
    for (const x of [4, 16]) {
      paint(x - 1, 9 - i, x + 1, 9 - i, 1 + i / 4);
      paint(x - 1, 2 + i, x + 1, 2 + i, 1 + i / 4);
    }
  }
  for (const x of [7, 13]) {
    cover('ore', x, roll(15, 17));
    cover('ore', x, roll(10, 11));
    cover('ore', x, roll(4, 6), x, 6);
  }
  cover('ore', roll(8, 11), 5);
  cover('ore', 18, roll(6, 8), 19, 9);
  cover('ore', roll(3, 6), 20);
  cover('rock', 20, roll(16, 18));
  return {
    map: map(10, 19), forward: [p(10, 2)], back: [p(17, 19)],
    throne: p(10, 9), loot: p(20, 6), encounter: p(9, 19),
    watch: p(14, 10), posts: [p(6, 9), p(19, 14), p(10, 6)], traps: [],
  };
};

/** 왕실의 망령은 중앙 기둥 너머에 있다. 석관 사이로 통하는 두 회랑에서 안쪽 함정을 피한다. */
const royalCrypt: SitePlan = roll => {
  const { paint, map, point: p, cover, stairs } = yard(25, 26, false, 5);
  paint(2, 2, 20, 21);
  paint(6, 1, 15, 2);
  paint(6, 20, 18, 23);
  paint(18, 7, 22, 15);
  paint(2, 18, 20, 21, .75);
  paint(6, 20, 18, 23, .75);
  paint(2, 2, 20, 4, 1);
  paint(6, 1, 15, 2, 1);
  for (const x of [4, 16]) {
    stairs(x - 2, x + 2, 18, .75, -1);
    stairs(x - 2, x + 2, 4, 1, 1);
    const side = x === 4 ? 1 : -1;
    cover('sarcophagus', x + side * 2, roll(13, 14), x + side * 2, 15);
    cover('sarcophagus', x - side, roll(9, 10), x - side, 11);
    cover('pier', x + side * 2, roll(5, 7));
    cover('pier', x - side * 2, roll(16, 18));
  }
  cover('sarcophagus', 9, roll(14, 15), 11, 16);
  cover('pier', 10, 6, 10, 7);
  for (const x of [8, 12]) {
    cover('pier', x, roll(10, 11));
    cover('sarcophagus', x, roll(3, 4));
  }
  cover('grave', 20, roll(9, 12));
  return {
    map: map(10, 19), forward: [p(10, 2)], back: [p(17, 19)],
    throne: p(10, 9), loot: p(21, 10), watch: p(16, 12),
    posts: [p(10, 5), p(11, 17), p(15, 8)], traps: [p(8, 14), p(12, 7)],
  };
};

/** 폐성채 중앙의 열린 돌진로와 달리 무너진 양쪽 성벽에서는 위에서 아래로 전투에 합류한다. */
const ramparts: SitePlan = roll => {
  const { paint, map, point: p, cover, stairs } = yard(27, 25, false);
  paint(2, 2, 21, 21);
  paint(6, 1, 13, 2);
  paint(7, 20, 16, 23);
  paint(18, 4, 24, 16);
  for (const x of [5, 15]) {
    const end = roll(7, 9);
    const left = x === 5 ? 2 : 13;
    const right = x === 5 ? 7 : 18;
    paint(left, end, right, 14, 1);
    stairs(left, right, 14, 1, 1);
    stairs(left, right, end, 1, -1);
    // 9행과 12행은 성벽 안쪽으로 내려가는 넓은 돌계단이다.
    for (let i = 0; i <= 4; i++) {
      const column = x === 5 ? 5 + i : 15 - i;
      paint(column, 9, column, 9, 1 - i / 4);
      paint(column, 12, column, 12, 1 - i / 4);
    }
    cover('rock', x, roll(10, 11));
    cover('rock', x, roll(14, 16));
    cover('pier', x + (x === 5 ? 2 : -2), roll(5, 7));
  }
  cover('rock', 8, roll(14, 15), 8, 16);
  cover('rock', 12, roll(16, 17));
  cover('rock', 19, roll(6, 8), 20, 10);
  cover('pier', roll(17, 20), 4);
  cover('rock', 22, roll(12, 14));
  return {
    map: map(10, 19), forward: [p(10, 2)], back: [p(17, 19)],
    throne: p(10, 9), loot: p(22, 7), watch: p(14, 10),
    posts: [p(13, 9), p(11, 14), p(4, 9)], traps: [p(10, 7)],
  };
};

/** 영지의 첫 도착 방향과 단서에 의한 입구 변경은 지형 배치 후에 공통으로 적용한다. */
export function marchPlan(node: string, rules: number): SitePlan | undefined {
  if (rules >= 71) {
    if (node === 'silver') return silverMine;
    if (node === 'crypt') return royalCrypt;
    if (node === 'ruins') return ramparts;
  }
  if (rules >= 70 && node === 'forest') return westWood;
  if (rules >= 72) return northernMarch.get(node);
}
