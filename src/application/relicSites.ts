import { yard, type SitePlan } from './site.ts';

/** 첫 석관 너머의 궁수에게 둘 중 한쪽으로 접근한다. 옆 제단과 보급품은 북쪽 경사로 바로 앞에서 합류한다. */
const vestibule: SitePlan = roll => {
  const { paint, point: p, cover, map, ramp } = yard(19, 20, Boolean(roll(0, 1)), 5);
  paint(4, 11, 14, 18);
  paint(2, 3, 16, 14);
  paint(6, 2, 12, 6, .5);
  ramp(6, 12, 7, .5, 0);
  cover('sarcophagus', 9, 12, 9, 13);
  cover('pier', 5, roll(9, 11), 5, 12);
  cover('pier', 13, 9, 13, roll(11, 13));
  cover('grave', 3, roll(5, 7), 4, 7);
  cover('grave', 14, 5, 15, roll(5, 7));
  cover('pier', roll(6, 7), 3);
  cover('pier', roll(11, 12), 3);
  return {
    map: map(9, 17), forward: [p(9, 3)], back: [], throne: p(9, 5),
    watch: p(9, 9), encounter: p(6, 8), loot: p(12, 8),
    guard: [{ kind: 'goblin_archer', pos: p(9, 9), existing: true }],
    posts: [p(3, 10), p(14, 8), p(11, 4), p(5, 5)], traps: [p(3, 9), p(15, 10), p(6, 6)],
  };
};

/** 가운데 금빛 턱으로 뛰어오르거나 양쪽 돌계단을 사용한다. 두 길 모두 연금술사의 방과 만난다. */
const gallery: SitePlan = roll => {
  const { paint, point: p, cover, map, stairs } = yard(21, 21, Boolean(roll(0, 1)), 5);
  paint(3, 10, 17, 19);
  paint(2, 3, 18, 10, .75);
  stairs(4, 6, 10, .75, 1);
  stairs(14, 16, 10, .75, 1);
  cover('pier', 7, 9, 7, roll(11, 13));
  cover('pier', 13, 9, 13, roll(11, 13));
  cover('stall', 3, 16, roll(4, 6), 17);
  cover('grave', 15, 16, 17, 16);
  cover('sarcophagus', roll(5, 7), 6, 8, 6);
  cover('sarcophagus', 12, 6, roll(13, 15), 6);
  cover('pier', 3, 4, 3, roll(5, 7));
  cover('pier', 17, 4, 17, roll(5, 7));
  return {
    map: map(10, 18), forward: [p(10, 4)], back: [], throne: p(10, 5),
    watch: p(14, 8), encounter: p(9, 8), loot: p(12, 8), shop: p(7, 17),
    posts: [p(4, 9), p(6, 4), p(16, 9), p(14, 4), p(10, 6)],
    traps: [p(4, 8), p(16, 6), p(5, 4)],
  };
};

/** 수호자 뒤의 성배를 들고 남쪽 입구로 귀환한다. 단상의 기둥을 돌면 내려가는 길에 적을 따돌릴 수 있다. */
const chalice: SitePlan = roll => {
  const { paint, point: p, cover, map, ramp } = yard(23, 22, Boolean(roll(0, 1)), 6);
  paint(4, 11, 18, 19);
  paint(2, 3, 20, 14);
  paint(7, 3, 15, 8, 1);
  ramp(7, 15, 9, 1, .5);
  ramp(7, 15, 10, .5, 0);
  // 석관에 닿을 때까지 정면 사선을 끊고, 양쪽 비탈에서 수호자에게 거리를 좁힌다.
  cover('sarcophagus', 10, 9, 12, 10);
  cover('pier', 7, 5, 8, roll(6, 8));
  cover('pier', 14, 5, 15, roll(6, 8));
  cover('sarcophagus', 5, roll(8, 10), 5, 12);
  cover('sarcophagus', 17, 8, 17, roll(10, 12));
  cover('grave', 7, 13, roll(8, 9), 14);
  cover('grave', roll(13, 14), 13, 15, 14);
  cover('pier', 3, 4, 3, roll(5, 7));
  cover('pier', 19, 4, 19, roll(5, 7));
  return {
    map: map(11, 18), forward: [p(13, 18)], back: [], throne: p(11, 6), fixedBoss: true,
    watch: p(17, 6), encounter: p(6, 9), loot: p(16, 9),
    guard: [
      { kind: 'skeleton_mage', pos: p(3, 8), existing: true },
      { kind: 'skeleton_mage', pos: p(19, 8), existing: true },
      { kind: 'necromancer', pos: p(5, 4), existing: true },
    ],
    posts: [p(4, 10), p(18, 9), p(6, 4), p(16, 4), p(3, 13), p(19, 13), p(8, 11)],
    traps: [p(3, 10), p(19, 9), p(7, 4)],
  };
};

export const relicSites: readonly SitePlan[] = [vestibule, gallery, chalice];
