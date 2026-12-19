import { yard, type SitePlan } from './site.ts';

/** 앞마당에 보이는 무기고에서 금고 계단을 오르거나, 벽 너머 정예를 두고 반대편 수레길로 간다. */
export const gildedGate: SitePlan = roll => {
  const { paint, point: p, stairs, cover, map } = yard(31, 40, Boolean(roll(0, 1)), 5);
  paint(4, 21, 26, 36);
  paint(11, 36, 19, 38);
  paint(3, 2, 27, 17);
  paint(5, 17, 9, 21);
  paint(13, 15, 17, 22);
  paint(21, 15, 27, 25, 1);
  stairs(21, 26, 25, 1, 1);
  stairs(21, 27, 15, 1, -1);
  cover('crown', 19, 19, 20, 30);
  cover('crown', 25, 27);
  cover('crown', 22, 21);
  cover('ore', 24, 16, 25, 18);
  cover('stall', 9, roll(22, 24), 10, 28);
  cover('ore', 6, 25, 7, roll(26, 28));
  const cart = roll(13, 15);
  cover('stall', cart, 22, cart + 1, 23);
  cover('pier', 11, 14, 12, 17);
  cover('pier', 18, 14, 19, 17);
  for (const x of [9, 20]) cover('pier', x, 4, x + 1, roll(8, 11));
  const chest = roll(13, 16);
  cover('ore', chest, 8, chest + 1, 9);
  cover('crown', 5, roll(7, 10));
  cover('crown', 25, roll(6, 9));
  const field = map(15, 36);
  return {
    map: field, back: [field.startPos], forward: [p(roll(13, 17), 3)], throne: p(15, 6),
    treasury: { guard: p(23, 29), shelf: p(24, 23) }, encounter: p(21, 32),
    loot: p(5, 16), watch: p(15, 28), traps: [p(6, 12)],
    guard: [
      { kind: 'ga_gold_raider', pos: p(15, 28), existing: true },
      { kind: 'ga_vault_sentry', pos: p(24, 19), existing: true },
      { kind: 'obsidian_knight', pos: p(6, 13), existing: true },
    ],
    posts: [p(6, 23), p(15, 17), p(24, 14), p(5, 5), p(12, 11), p(26, 4), p(16, 6), p(7, 17)],
  };
};

/** 황금 거인의 기둥 뒤에서 옆 금고로 진입한다. 중앙 진입로는 거인의 돌진 반경보다 넓다. */
export const giantCourt: SitePlan = roll => {
  const { paint, point: p, stairs, cover, map } = yard(33, 38, Boolean(roll(0, 1)), 6);
  paint(4, 19, 28, 34);
  paint(3, 2, 29, 16);
  paint(6, 15, 10, 21);
  paint(13, 15, 19, 20);
  paint(22, 13, 28, 23, 1.25);
  stairs(22, 28, 23, 1.25, 1);
  stairs(22, 28, 13, 1.25, -1);
  for (const x of [10, 20]) cover('pier', x, 17, x + 1, roll(26, 29));
  for (const x of [7, 24]) cover('crown', x, 23);
  cover('ore', 24, 15, 26, 16);
  cover('crown', 27, 19);
  cover('ore', 5, 18, 7, 19);
  const plinth = roll(14, 16);
  cover('crown', plinth, 23, plinth + 1, 24);
  cover('pier', 15, 14, 17, 15);
  paint(11, 2, 21, 9, .75);
  stairs(11, 21, 9, .75, 1);
  for (const x of [9, 22]) {
    cover('pier', x, 4, x + 1, roll(10, 13));
    cover('crown', x, 14);
  }
  for (const x of [12, 19]) cover('crown', x, 3, x + 1, roll(4, 6));
  const field = map(16, roll(32, 34));
  return {
    map: field, back: [field.startPos], forward: [p(16, 3)], throne: p(16, 7), fixedBoss: true,
    treasury: { guard: p(25, 22), shelf: p(26, 18) },
    watch: p(16, 26), loot: p(4, 7), traps: [p(6, 16)],
    guard: [
      { kind: 'ga_vault_sentry', pos: p(16, 26), existing: true },
      { kind: 'abyss_fiend', pos: p(27, 12), existing: true },
      { kind: 'obsidian_knight', pos: p(7, 21), existing: true },
    ],
    posts: [p(5, 26), p(7, 12), p(4, 5), p(17, 19), p(23, 9), p(26, 4), p(26, 27), p(23, 15)],
  };
};
