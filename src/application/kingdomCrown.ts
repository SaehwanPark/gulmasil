import { yard, type SitePlan } from './site.ts';

/** 합류 지점의 상점과 대장간을 지나 정문을 오르거나 양쪽 성벽에서 수호기사 뒤로 내려선다. */
const gate: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(47, 49, Boolean(roll(0, 1)), 7);
  paint(13, 31, 33, 43);
  paint(14, 18, 32, 31);
  paint(13, 7, 33, 18);
  paint(15, 3, 31, 9);
  paint(14, 16, 32, 25, .75);
  stairs(19, 27, 25, .75, 1);
  stairs(17, 29, 16, .75, -1);
  for (const x of [10, 31]) {
    const end = roll(30, 31);
    paint(x, 15, x + 5, end, 1);
    stairs(x, x + 5, end, 1, 1);
    stairs(x, x + 5, 15, 1, -1);
    cover('pier', x + 1, roll(17, 19));
    cover('crown', x + 3, roll(23, 26));
    cover('stall', x + 2, 36, x + 4, 36);
  }
  // 성벽 양쪽과 정문의 옆구리를 계단으로 연결해 눈앞의 적에게 갈 때 성벽 끝까지 돌지 않게 한다.
  for (let i = 1; i <= 4; i++) {
    paint(15 + i, 27, 15 + i, 29, 1 - i / 4);
    paint(31 - i, 27, 31 - i, 29, 1 - i / 4);
  }
  for (const x of [17, 27]) {
    cover('pier', x, 22, x + 2, 24);
    cover('pier', x, roll(30, 32), x + 1, 33);
    cover('crown', x + 1, roll(9, 11));
  }
  cover('crown', 23, roll(34, 36));
  const gap = roll(3, 5);
  return {
    map: map(23, 41), forward: [p(23 - gap, 5), p(23 + gap, 5)], back: [],
    shop: p(16, 39), forge: p(30, 39), throne: p(23, 12), watch: p(12, 22),
    equipment: p(33, 21), loot: p(17, 18),
    guard: [{ kind: 'skeleton_mage', pos: p(12, 22), existing: true },
      { kind: 'obsidian_knight', pos: p(23, 26), existing: true }],
    posts: [p(13, 29), p(29, 28), p(21, 31), p(17, 22), p(25, 23), p(34, 23),
      p(12, 15), p(21, 18), p(34, 14), p(14, 10), p(27, 8)],
    traps: [p(22, 22), p(32, 16), p(13, 28)],
  };
};

/** 주교의 소환을 피해 기둥 사이를 전진한다. 화로 사이의 넓은 길과 양옆 높은 회랑에서 제단에 접근할 수 있다. */
const cathedral: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(49, 54, Boolean(roll(0, 1)), 8);
  paint(14, 34, 34, 48);
  paint(17, 12, 31, 36);
  paint(11, 8, 37, 16);
  paint(17, 3, 31, 12);
  paint(10, 27, 38, 30);
  paint(10, 34, 38, 37);
  paint(16, 5, 32, 14, 1);
  paint(17, 3, 31, 5, 1);
  stairs(19, 29, 14, 1, 1);
  for (const x of [10, 33]) {
    const lip = roll(32, 35);
    paint(x, 14, x + 5, lip, 1.25);
    stairs(x, x + 5, lip, 1.25, 1);
    stairs(x, x + 5, 14, 1.25, -1);
    cover('pier', x + 2, roll(20, 22));
    cover('crown', x + 4, roll(28, 30));
  }
  for (const x of [18, 29]) {
    for (const y of [21, 30, 38]) {
      const row = roll(y - 1, y);
      cover('pier', x, row, x + 1, row + 1);
    }
    cover('crown', x, roll(10, 12));
  }
  // 양쪽 회랑과 제단은 가장자리 높이가 한 단 차이다. 불길은 중앙 통로에만 놓는다.
  paint(15, 13, 15, 14, 1.25);
  paint(33, 13, 33, 14, 1.25);
  for (const x of [21, 26]) {
    paint(x, 21, x + 1, 24, 'fire_trap');
    paint(x, 31, x + 1, 32, 'fire_trap');
    cover('pier', x, roll(11, 12));
  }
  cover('crown', 24, roll(34, 36));
  return {
    map: map(roll(22, 26), 46), forward: [p(24, 5)], back: [],
    throne: p(24, 10), watch: p(13, 27), loot: p(35, 32), equipment: p(11, 20),
    guard: [{ kind: 'skeleton_mage', pos: p(13, 27), existing: true },
      { kind: 'cultist', pos: p(35, 26), existing: true }, { kind: 'fire_elemental', pos: p(24, 23), existing: true }],
    posts: [p(15, 35), p(24, 37), p(32, 34), p(19, 30), p(25, 28), p(14, 22),
      p(35, 21), p(21, 19), p(28, 18), p(13, 13), p(35, 10), p(20, 9), p(29, 8)],
    traps: [p(28, 24), p(11, 31), p(36, 17)],
  };
};

/** 정원은 시야가 열린 잔디밭과 등성이로 나뉜다. 포자 화단 사이의 바위로 들어가 사선을 한 번씩 끊을 수 있다. */
const gardens: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(51, 53, Boolean(roll(0, 1)));
  paint(16, 34, 34, 48);
  paint(11, 12, 39, 36);
  paint(14, 8, 35, 14);
  paint(18, 3, 32, 10);
  paint(19, 20, 31, 31, .5);
  stairs(21, 29, 31, .5, 1);
  stairs(21, 29, 20, .5, -1);
  for (const x of [11, 34]) {
    const high = roll(15, 19);
    const low = roll(29, 31);
    paint(x, high, x + 5, low, 1);
    stairs(x, x + 5, high, 1, -1);
    stairs(x, x + 5, low, 1, 1);
    cover('cap', x + 2, roll(21, 24));
    cover('rock', x + 3, 27, x + 4, 28);
  }
  for (const x of [20, 29]) {
    const bed = roll(25, 27);
    paint(x, bed, x + 1, bed + 2, 'poison_cloud');
    cover('cap', x, roll(20, 22));
    cover('rock', x - 1, roll(36, 38), x + 1, 39);
    cover('cap', x, roll(10, 13));
  }
  cover('cap', 25, roll(29, 31));
  cover('rock', 24, 15, 25, 16);
  paint(17, 15, 18, 19, 'poison_cloud');
  paint(32, 15, 33, 19, 'poison_cloud');
  const start = roll(23, 27);
  return {
    map: map(start, 46), forward: [p(roll(21, 29), 5)], back: [],
    throne: p(25, 11), watch: p(12, 28), loot: p(37, 20), equipment: p(14, 17),
    guard: [{ kind: 'cave_archer', pos: p(12, 28), existing: true },
      { kind: 'poison_mushroom', pos: p(36, 30), existing: true },
      { kind: 'spore_beast', pos: p(26, 24), existing: true }],
    posts: [p(17, 32), p(24, 37), p(33, 35), p(21, 31), p(16, 25), p(35, 25),
      p(21, 20), p(32, 20), p(12, 15), p(36, 14), p(19, 11), p(27, 11), p(24, 7)],
    traps: [p(12, 22), p(18, 26), p(28, 14)],
  };
};

/** 바깥 성문을 뚫고 높은 옥좌까지 오른다. 옆 성벽에서 안쪽 계단으로 뛰어내리거나 측면 다리로 걸어 들어간다. */
const citadel: SitePlan = roll => {
  const { paint, map, point: p, stairs, cover } = yard(49, 55, Boolean(roll(0, 1)), 8);
  paint(12, 38, 36, 50);
  paint(16, 22, 32, 39);
  paint(11, 18, 37, 27);
  paint(13, 6, 35, 20, 1.5);
  paint(17, 3, 31, 6, 1.5);
  stairs(18, 30, 20, 1.5, 1);
  for (const x of [10, 33]) {
    const lip = roll(33, 36);
    paint(x, 16, x + 5, lip, 1.75);
    stairs(x, x + 5, 16, 1.75, -1);
    stairs(x, x + 5, lip, 1.75, 1);
    cover('pier', x + 1, roll(24, 26));
    cover('crown', x + 4, roll(30, 32));
    cover('pier', x + 3, 17);
  }
  // 성벽 계단의 낮은 끝과 옥좌 뒤를 연결한다. 성벽에 올라온 적에게 궁수와 마법사가 거리를 좁힐 길도 남긴다.
  for (let i = 1; i <= 6; i++) {
    paint(18 - i, 10, 18 - i, 11, 1.5 - i / 4);
    paint(30 + i, 10, 30 + i, 11, 1.5 - i / 4);
  }
  for (const x of [17, 28]) {
    cover('pier', x, roll(33, 35), x + 3, 36);
    cover('crown', x + 1, roll(26, 28));
    cover('pier', x, roll(15, 17), x + 2, 18);
    cover('crown', x + 1, 8);
  }
  for (const x of [21, 27]) {
    cover('crown', x, roll(40, 42));
    cover('pier', x, roll(12, 14));
  }
  return {
    map: map(roll(22, 26), 48), forward: [p(24, 5)], back: [],
    throne: p(24, 10), watch: p(34, 24), equipment: p(11, 30), loot: p(32, 16),
    guard: [{ kind: 'skeleton_mage', pos: p(35, 24), existing: true },
      { kind: 'obsidian_knight', pos: p(23, 34), existing: true },
      { kind: 'abyss_fiend', pos: p(14, 25), existing: true }],
    posts: [p(15, 37), p(33, 36), p(22, 39), p(28, 37), p(18, 29), p(25, 30),
      p(14, 21), p(34, 18), p(20, 23), p(28, 22), p(19, 16), p(26, 14), p(31, 10),
      p(16, 9), p(20, 7), p(28, 8)],
    traps: [p(16, 25), p(34, 30), p(27, 11)],
  };
};

export const kingdomCrown = new Map<string, SitePlan>([
  ['fk_royal_gate', gate], ['fk_crimson_cathedral', cathedral],
  ['fk_royal_gardens', gardens], ['fk_kings_citadel', citadel],
]);
