import { yard, type SitePlan } from './site.ts';

/** 입구의 망령을 따돌리거나 처치한 뒤 긴 석관 뒤에서 보급품을 챙긴다. 높은 회랑은 첫 소환을 우회한다. */
export const spiritCamp: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(29, 38, Boolean(roll(0, 1)), 4.5);
  paint(4, 19, 24, 33);
  paint(10, 33, 18, 35);
  paint(4, 2, 24, 16);
  paint(10, 16, 17, 19);
  paint(20, 14, 24, 21);
  paint(2, 12, 7, 22, 1);
  stairs(3, 7, 22, 1, 1);
  stairs(4, 7, 12, 1, -1);
  // 야영지는 계단 앞에서 양쪽이 트인다. 입구 쪽으로 빠지면 중앙 복도와의 사선이 닫힌다.
  cover('sarcophagus', 10, 23, 11, 28);
  cover('sarcophagus', 8, 23, 9, 24);
  cover('grave', 5, 28, 6, 28);
  const crypt = roll(18, 20);
  cover('sarcophagus', crypt, 26, crypt + 1, 28);
  for (const y of [14, 19]) cover('grave', 5, y, 6, y);
  cover('pier', 18, 17, 19, 22);
  cover('pier', 12, 18, 12, 21);
  const pier = roll(20, 22);
  cover('grave', pier, 12, pier, 14);
  cover('sarcophagus', 10, 11, 12, 12);
  cover('sarcophagus', 15, 13, 17, 14);
  for (const x of [8, 18]) cover('pier', x, 4, x + 1, roll(6, 9));
  cover('grave', roll(12, 15), 8);
  const field = map(14, 33);
  return {
    map: field, back: [field.startPos], forward: [p(roll(10, 17), 3)], throne: p(14, 5),
    watch: p(14, 25), encounter: p(8, 26), loot: p(3, 16), traps: [p(22, 11)],
    guard: [
      { kind: 'wraith', pos: p(14, 25) },
      { kind: 'necromancer', pos: p(14, 18), existing: true },
      { kind: 'skeleton_mage', pos: p(23, 17), existing: true },
    ],
    posts: [p(23, 20), p(6, 12), p(16, 16), p(22, 9), p(6, 5), p(14, 6), p(11, 10)],
  };
};

/** 망령왕의 두 측랑에 숨을 수 있는 ㄱ자 석관을 둔다. 적이 기둥을 돌면 다시 시야에 든다. */
export const spiritHall: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(29, 36, Boolean(roll(0, 1)), 5);
  paint(3, 19, 25, 31);
  paint(10, 31, 18, 33);
  paint(3, 2, 25, 15);
  paint(5, 15, 9, 19);
  paint(12, 15, 16, 19);
  paint(20, 13, 24, 21, .75);
  stairs(20, 24, 21, .75, 1);
  stairs(20, 24, 13, .75, -1);
  for (const x of [9, 18]) {
    cover('sarcophagus', x, 21, x + 1, roll(24, 27));
    cover('pier', x, 13, x + 1, 15);
  }
  const crypt = roll(13, 15);
  cover('grave', crypt, 23, crypt + 1, 23);
  cover('pier', 6, 17, 7, 18);
  cover('grave', 22, roll(16, 19));
  cover('sarcophagus', 13, 14, 15, 15);
  paint(8, 2, 20, 8, .5);
  stairs(8, 20, 8, .5, 1);
  for (const x of [10, 17]) {
    cover('sarcophagus', x, 6, x + 1, 10);
    cover('pier', x, 3, x + 1, 3);
  }
  cover('sarcophagus', roll(7, 9), 10, 9, 11);
  cover('sarcophagus', 19, 10, roll(19, 21), 11);
  const field = map(14, roll(30, 33));
  return {
    map: field, back: [field.startPos], forward: [p(14, 3)], throne: p(14, 6), fixedBoss: true,
    watch: p(14, 20), loot: p(24, 4), traps: [p(5, 9)],
    guard: [
      { kind: 'wraith', pos: p(7, 25), existing: true },
      { kind: 'necromancer', pos: p(14, 20), existing: true },
      { kind: 'skeleton_mage', pos: p(21, 15), existing: true },
    ],
    posts: [p(4, 22), p(23, 24), p(6, 14), p(15, 17), p(24, 10), p(5, 5), p(22, 4)],
  };
};
