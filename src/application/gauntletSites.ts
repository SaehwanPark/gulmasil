import { yard, type SitePlan } from './site.ts';

/** 중앙 직선은 궁수의 첫 화살과 경주한다. 석주 바깥에서는 사선이 끊기고 계단 위에서 다시 합류한다. */
const sprint: SitePlan = roll => {
  const { paint, point: p, cover, map, stairs } = yard(19, 17, Boolean(roll(0, 1)), 5);
  paint(3, 2, 15, 15);
  paint(2, 5, 16, 12);
  for (const x of [7, 11]) {
    cover('pier', x, roll(7, 9), x, 12);
    cover('grave', x, 4, x, roll(4, 5));
  }
  paint(3, 7, 6, 10, .5);
  stairs(3, 6, 10, .5, 1);
  stairs(3, 6, 7, .5, -1);
  cover('sarcophagus', 3, 8, roll(3, 4), 9);
  cover('sarcophagus', 14, roll(7, 9), 15, 10);
  cover('grave', roll(3, 5), 3);
  cover('grave', roll(13, 15), 3);
  return {
    map: map(9, 14), forward: [p(9, 2)], back: [], throne: p(9, 4),
    watch: p(9, 7), encounter: p(6, 6), loot: p(12, 6),
    guard: [{ kind: 'goblin_archer', pos: p(9, 7) }],
    posts: [p(4, 5), p(14, 4), p(3, 11), p(16, 6)], traps: [p(4, 6), p(12, 9), p(16, 11)],
  };
};

/** 북쪽 인장과 출구를 같은 축에 놓는다. 도랑에 내려서도 양옆의 짧은 비탈로 되돌아갈 수 있다. */
const seal: SitePlan = roll => {
  const { paint, point: p, cover, map, ramp } = yard(19, 18, Boolean(roll(0, 1)), 5);
  paint(2, 2, 16, 12, .75);
  paint(4, 11, 14, 16, .75);
  paint(4, 10, 14, 10);
  for (const x of [4, 12]) {
    ramp(x, x + 2, 9, .75, 0);
    ramp(x, x + 2, 11, 0, .75);
  }
  cover('stall', 4, 14, roll(4, 5), 15);
  cover('pier', 7, 5, 7, roll(6, 8));
  cover('pier', 11, 5, 11, roll(6, 8));
  cover('ore', 3, roll(3, 4), 4, 5);
  cover('ore', 14, 4, 15, roll(5, 6));
  cover('pier', roll(6, 7), 3);
  cover('pier', roll(11, 12), 3);
  return {
    map: map(9, 15), forward: [p(9, 2)], back: [], throne: p(9, 6),
    watch: p(13, 7), encounter: p(8, 4), loot: p(10, 4), shop: p(6, 14),
    posts: [p(4, 7), p(14, 7), p(4, 2), p(15, 2), p(16, 8)], traps: [p(3, 7), p(16, 6), p(5, 6)],
  };
};

export const gauntletSites: readonly SitePlan[] = [sprint, seal];
