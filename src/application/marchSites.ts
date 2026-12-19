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

/** 영지의 첫 도착 방향과 단서에 의한 입구 변경은 지형 배치 후에 공통으로 적용한다. */
export function marchPlan(node: string, rules: number): SitePlan | undefined {
  if (rules >= 70 && node === 'forest') return westWood;
}
