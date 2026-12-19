import { yard, type SitePlan } from './site.ts';

/** 바깥 성문 뒤 광장에서 마지막 거래와 제작을 마친다. 상점과 대장간 양쪽에서 곧바로 중앙이나 성벽으로 출발한다. */
export const demonGate: SitePlan = roll => {
  const { paint, point: p, cover, map, stairs, ramp } = yard(35, 42, Boolean(roll(0, 1)));
  paint(7, 30, 27, 39);
  paint(4, 21, 30, 32);
  paint(3, 3, 31, 17);
  paint(13, 16, 21, 21);
  paint(4, 12, 9, 25, 1.25);
  stairs(4, 9, 25, 1.25, 1);
  stairs(4, 9, 12, 1.25, -1);
  paint(25, 14, 30, 23);
  cover('stall', 11, 37, 13, 38);
  cover('ore', 21, 37, 23, 38);
  for (const x of [11, 22]) {
    cover('pier', x, roll(23, 26), x + 1, 30);
    cover('crown', x, 31, x + 1, 31);
  }
  // 중앙 석문 아래의 비탈은 좌우로 비키면서 통과할 수 있다.
  paint(13, 16, 21, 20, 1);
  ramp(13, 21, 21, 1, .5);
  ramp(13, 21, 22, .5, 0);
  ramp(13, 21, 15, .5, 1);
  ramp(13, 21, 14, 0, .5);
  const gate = roll(16, 18);
  cover('pier', gate, 17, gate, 19);
  cover('rock', 7, 17, 7, 19);
  cover('ore', 26, 18, 27, 20);
  cover('pier', 10, roll(6, 8), 12, 17);
  cover('pier', 22, 8, 24, roll(12, 14));
  const shield = roll(15, 18);
  cover('crown', shield, 10, shield + 2, 11);
  cover('rock', 6, 5, 8, roll(6, 8));
  cover('ore', 27, 6, 29, 8);
  const field = map(17, 36);
  return {
    map: field, back: [field.startPos], forward: [p(roll(14, 20), 4)], throne: p(17, 7),
    shop: p(14, 36), forge: p(20, 36), watch: p(17, 24), loot: p(5, 17), encounter: p(28, 26),
    traps: [p(28, 22), p(7, 11), p(14, 12), p(21, 8)],
    guard: [
      { kind: 'obsidian_knight', pos: p(17, 24), existing: true },
      { kind: 'abyss_fiend', pos: p(28, 15), existing: true },
      { kind: 'skeleton_mage', pos: p(8, 14), existing: true },
    ],
    posts: [p(6, 22), p(28, 24), p(19, 17), p(6, 14), p(14, 11), p(26, 10), p(4, 5), p(19, 6), p(30, 5)],
  };
};

/** 첫 갈림길에 강화 제단을 두되 중앙 돌파로에서는 밟지 않는다. 마지막 단상의 양 끝에 폭발을 피할 자리를 남긴다. */
export const demonThrone: SitePlan = roll => {
  const { paint, point: p, cover, map, stairs, ramp } = yard(37, 43, Boolean(roll(0, 1)), 6);
  paint(7, 29, 29, 40);
  paint(4, 20, 32, 31);
  paint(4, 3, 32, 15);
  paint(5, 14, 10, 21);
  paint(15, 14, 21, 20);
  paint(26, 12, 32, 22, 1);
  stairs(26, 32, 22, 1, 1);
  stairs(26, 32, 12, 1, -1);
  for (const x of [12, 23]) {
    cover('pier', x, 20, x + 1, roll(26, 29));
    cover('crown', x, 30, x + 1, 30);
  }
  cover('crown', 11, 35);
  cover('crown', 25, 35);
  const blade = roll(16, 19);
  cover('rock', blade, 24, blade + 1, 25);
  cover('rock', 7, 17, 8, 19);
  cover('rock', 29, 16, 30, 18);
  cover('pier', 17, 15, 19, 17);
  // 마왕은 긴 계단 양옆의 기둥 뒤에서 보이지 않는다. 정면에서는 턱 없이 올라갈 수 있다.
  paint(11, 3, 25, 10, 1.5);
  ramp(11, 25, 11, 1.5, 1);
  ramp(11, 25, 12, 1, .5);
  ramp(11, 25, 13, .5, 0);
  for (const x of [10, 25]) cover('pier', x, 6, x + 1, roll(11, 14));
  for (const x of [13, 22]) cover('crown', x, 4, x + 1, roll(6, 8));
  const field = map(18, 37);
  return {
    map: field, back: [field.startPos], forward: [p(18, 4)], throne: p(18, 8), fixedBoss: true,
    watch: p(19, 27), encounter: p(14, 35), loot: p(31, 14), traps: [p(6, 22), p(30, 25), p(9, 6), p(26, 8)],
    guard: [
      { kind: 'obsidian_knight', pos: p(19, 27), existing: true },
      { kind: 'fire_elemental', pos: p(15, 19), existing: true },
      { kind: 'abyss_fiend', pos: p(29, 12), existing: true },
    ],
    posts: [p(7, 26), p(27, 25), p(8, 14), p(7, 5), p(29, 19), p(31, 5), p(20, 21), p(6, 19)],
  };
};
