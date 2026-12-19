import { yard, type SitePlan } from './site.ts';

/** 물가 중앙에는 낮은 바위섬 두 개를 남긴다. 둑으로 돌면 궁수에게 접근하거나 사원으로 빠질 수 있다. */
const lake: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(47, 49, Boolean(roll(0, 1)), 7);
  paint(10, 13, 35, 34);
  paint(13, 8, 32, 17);
  paint(16, 3, 30, 9, .75);
  stairs(16, 30, 9, .75, 1);
  paint(12, 36, 33, 44, .75);
  stairs(12, 33, 36, .75, -1);
  const edge = roll(14, 16);
  paint(8, 17, edge, 28, 1);
  stairs(8, edge, 17, 1, -1);
  stairs(8, edge, 28, 1, 1);
  paint(30, 17, 36, 31, 1.25);
  stairs(30, 36, 31, 1.25, 1);
  stairs(30, 36, 17, 1.25, -1);
  for (const x of [16, 26]) {
    cover('rock', x, roll(31, 33), x + 1, 34);
    cover('cap', x + 1, roll(11, 14));
  }
  const island = roll(24, 27);
  paint(20, island, 23, island + 1, .25);
  cover('rock', 20, island, 20, island + 1);
  cover('cap', 21, island);
  paint(24, 17, 27, 19, .25);
  cover('rock', 25, 17, 26, roll(18, 19));
  cover('cap', 11, roll(25, 27));
  cover('rock', 31, roll(21, 23), 32, 24);
  cover('cap', 18, roll(37, 39));
  cover('pier', 26, 7);
  return {
    map: map(23, 41), forward: [p(10, roll(19, 23)), p(roll(19, 25), 5)], back: [],
    shop: p(17, 40), loot: p(18, 20), equipment: p(33, 19), throne: p(23, 8), watch: p(32, 28),
    guard: [{ kind: 'cave_archer', pos: p(32, 28), existing: true },
      { kind: 'spider', pos: p(13, 24), existing: true }, { kind: 'slime', pos: p(24, 31), existing: true }],
    posts: [p(11, 29), p(14, 22), p(26, 33), p(29, 29), p(23, 24), p(28, 17), p(13, 15),
      p(34, 19), p(20, 15), p(25, 11), p(19, 8)],
    traps: [p(27, 26), p(15, 15), p(32, 17)],
  };
};

/** 시가지의 시장 좌우로 오르내리는 점포 계단과, 광장 모퉁이를 감싸는 금고 길이다. */
const city: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(47, 49, Boolean(roll(0, 1)), 6);
  paint(11, 33, 35, 43);
  paint(15, 22, 30, 35);
  paint(10, 17, 36, 24);
  paint(14, 6, 32, 19);
  paint(8, 12, 14, 14);
  paint(32, 12, 36, 19);
  const avenue = roll(23, 26);
  for (const x of [9, 32]) {
    paint(x, 17, x + 5, 32, 1);
    stairs(x, x + 5, 32, 1, 1);
    stairs(x, x + 5, 17, 1, -1);
    cover('stall', x, avenue, x + 1, avenue + 2);
    cover('pier', x + 4, roll(19, 22));
  }
  // 시장 한복판에서 높은 길의 추격자를 보고 입구 계단까지 되돌아가지 않도록 한다.
  for (let i = 1; i <= 4; i++) {
    paint(14 + i, 19, 14 + i, 21, 1 - i / 4);
    paint(32 - i, 19, 32 - i, 21, 1 - i / 4);
    paint(14 + i, 26, 14 + i, 27, 1 - i / 4);
    paint(32 - i, 26, 32 - i, 27, 1 - i / 4);
  }
  for (const x of [16, 27]) {
    const y = roll(28, 31);
    cover('stall', x, y, x + 2, y + 1);
    cover('pier', x, roll(21, 23));
    cover('rock', x + 1, roll(9, 11), x + 2, 12);
  }
  cover('stall', 21, 36, 24, 37);
  cover('pier', 20, roll(14, 18));
  cover('stall', 24, roll(15, 16), 26, 17);
  cover('crown', 8, 15);
  cover('pier', 27, 8);
  return {
    map: map(23, 41), forward: [p(10, 14), p(roll(19, 25), 8)], back: [],
    shop: p(18, 39), forge: p(28, 39), loot: p(21, 22), equipment: p(35, 25),
    throne: p(23, 8), watch: p(34, 30),
    guard: [{ kind: 'skeleton_mage', pos: p(34, 30), existing: true },
      { kind: 'orc', pos: p(13, 30), existing: true }, { kind: 'shield_bearer', pos: p(23, 27), existing: true }],
    posts: [p(11, 29), p(22, 33), p(27, 27), p(34, 24), p(22, 20), p(18, 25),
      p(14, 16), p(28, 14), p(16, 9), p(23, 11), p(26, 9)],
    traps: [p(30, 24), p(11, 17), p(24, 11)],
  };
};

/** 사격장 중앙은 방패병이 지킨다. 양옆 병기고에서 사선 바깥의 계단을 타고 사수 뒤로 돈다. */
const barracks: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(45, 49, Boolean(roll(0, 1)), 5);
  paint(11, 30, 33, 43);
  paint(15, 10, 29, 31);
  paint(12, 3, 32, 13);
  paint(9, 14, 13, 33);
  paint(31, 14, 35, 33);
  paint(11, 23, 33, 26);
  const rail = roll(15, 18);
  paint(15, 11, 29, rail, 1.25);
  stairs(19, 25, rail, 1.25, 1);
  stairs(15, 29, 11, 1.25, -1);
  for (const x of [9, 31]) {
    paint(x, 11, x + 4, 19, 1);
    stairs(x, x + 4, 19, 1, 1);
    stairs(x, x + 4, 11, 1, -1);
    cover('pier', x + 1, roll(24, 28));
    cover('stall', x + 2, roll(17, 18));
  }
  paint(13, 12, 14, 14, 1);
  paint(30, 12, 31, 14, 1);
  for (const x of [17, 26]) {
    cover('stall', x, roll(32, 34), x + 1, 35);
    cover('pier', x, roll(24, 27));
    cover('pier', x, roll(12, 14));
  }
  const rack = roll(26, 29);
  cover('stall', 21, rack, 23, rack);
  return {
    map: map(roll(20, 24), 41), forward: [p(22, 5)], back: [], shop: p(14, 39),
    loot: p(33, 20), equipment: p(10, 21), throne: p(22, 9), watch: p(20, rail),
    guard: [{ kind: 'goblin_archer', pos: p(20, rail), existing: true },
      { kind: 'goblin_archer', pos: p(25, rail - 1), existing: true },
      { kind: 'shield_bearer', pos: p(22, 23), existing: true }, { kind: 'orc', pos: p(33, 28), existing: true }],
    posts: [p(11, 26), p(19, 31), p(27, 30), p(14, 24), p(29, 24), p(11, 18),
      p(33, 15), p(20, 18), p(24, 19), p(16, 10), p(28, 9), p(21, 7)],
    traps: [p(17, 22), p(27, 12), p(33, 21)],
  };
};

/** 제단에서 내려오면 물살 사이가 곧바로 귀환로다. 양쪽 둑은 포자와 적을 피해 돌아가는 길이다. */
const temple: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(37, 37, Boolean(roll(0, 1)), 5);
  paint(8, 11, 28, 25);
  paint(11, 24, 25, 32);
  paint(10, 4, 26, 12, .75);
  stairs(15, 21, 12, .75, 1);
  for (const x of [8, 24]) {
    const edge = roll(20, 23);
    paint(x, 9, x + 4, edge, 1);
    stairs(x, x + 4, edge, 1, 1);
    stairs(x, x + 4, 9, 1, -1);
    cover('cap', x + 1, roll(17, 19));
    cover('pier', x + 2, 12);
  }
  for (const x of [14, 22]) {
    cover('pier', x, roll(7, 10));
    cover('rock', x, roll(18, 20), x + 1, 21);
  }
  cover('cap', 17, roll(23, 25));
  cover('pier', 20, 26);
  const field = map(18, 30);
  return {
    map: field, forward: [], back: [field.startPos], throne: p(18, 6), loot: p(18, 9),
    equipment: p(11, 16), watch: p(26, 15),
    guard: [{ kind: 'poison_mushroom', pos: p(26, 15), existing: true },
      { kind: 'spider', pos: p(10, 22), existing: true }],
    posts: [p(10, 16), p(24, 20), p(17, 19), p(22, 14), p(13, 13),
      p(20, 10), p(15, 6), p(24, 8), p(26, 22)],
    traps: [p(19, 19), p(10, 13), p(21, 7)],
  };
};

/** 금고의 문을 통과하거나 계단 위에서 벽 뒤로 내려간다. 빈 진열대 뒤에서 마법사와 근위병을 나눠 상대한다. */
const secretVault: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(39, 37, Boolean(roll(0, 1)), 6);
  paint(10, 21, 28, 32);
  paint(15, 12, 23, 23);
  paint(9, 4, 29, 15);
  for (const x of [7, 26]) {
    const edge = roll(19, 21);
    paint(x, 12, x + 5, edge, 1);
    stairs(x, x + 5, edge, 1, 1);
    stairs(x, x + 5, 12, 1, -1);
    cover('crown', x + 2, roll(15, 17));
    cover('stall', x + 3, roll(10, 11));
  }
  for (const x of [15, 22]) {
    const y = roll(23, 25);
    cover('stall', x, y, x + 1, y + 1);
    cover('pier', x, roll(13, 14), x + 1, 15);
    cover('crown', x, roll(6, 9));
  }
  cover('crown', 19, 19);
  cover('stall', 18, 5, 20, 5);
  const field = map(19, 30);
  return {
    map: field, forward: [], back: [field.startPos], throne: p(19, 6), loot: p(19, 9),
    equipment: p(29, 17), watch: p(10, 19),
    guard: [{ kind: 'skeleton_mage', pos: p(10, 19), existing: true },
      { kind: 'obsidian_knight', pos: p(20, 17), existing: true }],
    posts: [p(11, 13), p(28, 18), p(18, 14), p(24, 11), p(13, 10), p(27, 11),
      p(16, 7), p(21, 8), p(13, 20), p(27, 23)],
    traps: [p(21, 16), p(10, 14), p(26, 11)],
  };
};

export const kingdomCrossing = new Map<string, SitePlan>([
  ['fk_lake', lake], ['fk_city', city], ['fk_barracks', barracks],
  ['fk_sunken_temple', temple], ['fk_secret_vault', secretVault],
]);
