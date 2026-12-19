import { yard, type SitePlan } from './site.ts';

/** 묘랑의 양끝과 조각난 중앙 묘비. 해골왕을 상대할 때도 한 걸음 옆으로 물러서서 시선을 끊는다. */
export const boneSanctum: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(27, 35, Boolean(roll(0, 1)), 4.5);
  paint(5, 19, 22, 30);
  paint(9, 30, 17, 33);
  paint(4, 2, 23, 16);
  paint(9, 16, 14, 19);
  paint(18, 16, 21, 19);
  // 서쪽 묘랑으로 오르면 중앙의 해골 무리를 건너뛰고 강령술사에게 바로 붙는다.
  const width = roll(1, 3);
  paint(width, 12, 6, 24, 1);
  stairs(3, 6, 24, 1, 1);
  stairs(4, 6, 12, 1, -1);
  for (const y of [14, 19, 22]) cover('grave', 6, y, 6, y + 1);
  for (const y of [21, 26]) {
    const a = roll(9, 11), b = roll(15, 18);
    cover('grave', a, y, a + 1, y);
    cover('grave', b, y - 1, b, y + 1);
  }
  cover('grave', 12, 17, 13, 18);
  cover('grave', 18, 13, 19, 14);
  // 옥좌와 양쪽 엄폐물은 같은 단상 위에 둔다. 북쪽으로 돌아 빠져나갈 자리도 비운다.
  paint(7, 2, 21, 9, .75);
  stairs(8, 17, 9, .75, 1);
  stairs(20, 21, 9, .75, 1);
  // 전열을 상대하는 동안 옥좌에서 두 번째 소환이 겹치지 않도록 정면 사선을 나눈다.
  cover('grave', 11, 12, 15, 12);
  for (const x of [10, 15]) {
    cover('grave', x, 9, x + 1, 9);
    cover('grave', x, 4, x, roll(4, 6));
  }
  const field = map(13, roll(31, 33));
  return {
    map: field, back: [field.startPos], forward: [p(13, 3)], throne: p(13, 7), fixedBoss: true,
    watch: p(4, 14), loot: p(4, 21), traps: [p(15, 21)],
    guard: [
      { kind: 'necromancer', pos: p(4, 14), existing: true },
      { kind: 'necromancer', pos: p(22, 24), existing: true },
      { kind: 'necromancer', pos: p(4, 5), existing: true },
      { kind: 'skeleton', pos: p(13, 24), existing: true },
      { kind: 'wraith', pos: p(19, 18), existing: true },
    ],
    posts: [p(8, 22), p(13, 22), p(20, 20), p(10, 15), p(16, 15), p(20, 8), p(8, 6)],
  };
};

/** 두 방패병이 정면 수레길을 막는다. 한쪽 성벽은 높고 반대쪽 병기고는 사수의 시야 밖에 있다. */
export const ironBastion: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(27, 38, Boolean(roll(0, 1)));
  paint(5, 23, 21, 35);
  paint(9, 14, 17, 23);
  paint(3, 2, 23, 15);
  paint(2, 15, 7, 26, 1.25);
  stairs(3, 6, 26, 1.25, 1);
  stairs(3, 6, 15, 1.25, -1);
  paint(19, 15, roll(22, 25), 28);
  for (const x of [9, 17]) cover('pier', x, 17, x, 27);
  // 정면에서 방패 사이를 뚫어도 사수가 한 단 높다. 성벽 계단은 사수의 등 뒤로 이어진다.
  paint(10, 15, 16, 18, .75);
  stairs(11, 15, 18, .75, 1);
  stairs(11, 15, 15, .75, -1);
  for (const y of [18, 23]) cover('pier', 7, y, 7, y + 1);
  const rack = roll(19, 21);
  cover('stall', rack, 19, rack, 21);
  for (const x of [8, 17]) {
    cover('pier', x, 10, x + 1, 10);
    cover('pier', x, 5, x, roll(6, 8));
  }
  const crate = roll(10, 12);
  cover('ore', crate, 7, crate + 1, 7);
  const station = roll(16, 19);
  cover('stall', station, 12, station + 1, 12);
  const field = map(13, roll(32, 35));
  return {
    map: field, back: [field.startPos], forward: [p(roll(11, 15), 3)], throne: p(13, 6),
    watch: p(13, 17), loot: p(5, 19), encounter: p(21, 24), traps: [p(12, 22)],
    guard: [
      { kind: 'shield_bearer', pos: p(12, 24) },
      { kind: 'shield_bearer', pos: p(14, 24) },
      { kind: 'goblin_archer', pos: p(13, 17), existing: true },
      { kind: 'orc', pos: p(20, 15), existing: true },
    ],
    posts: [p(11, 16), p(20, 13), p(5, 10), p(13, 11), p(19, 7), p(8, 4), p(15, 5)],
  };
};

/** 군주의 돌진을 피할 수 있는 넓은 주조장. 전열 뒤로 이어진 낮은 샛길과 위쪽 작업대를 둔다. */
export const ironForge: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(29, 35, Boolean(roll(0, 1)), 5);
  paint(5, 18, 23, 32);
  paint(3, 2, 25, 16);
  paint(10, 15, 18, 19);
  paint(3, 13, 7, 24);
  paint(21, 10, 25, 22, 1);
  stairs(21, 23, 22, 1, 1);
  stairs(21, 24, 10, 1, -1);
  for (const x of [9, 19]) cover('pier', x, 14, x, 23);
  const kiln = roll(5, 7);
  cover('ore', kiln, 17, kiln, 19);
  // 중앙 주형이 앞줄과 군주의 돌진을 나눈다. 양쪽 끝의 틈은 두 칸 이상 남긴다.
  cover('ore', 12, 12, 16, 12);
  const bench = roll(3, 6), store = roll(21, 23);
  cover('stall', bench, 5, bench + 1, 5);
  cover('ore', store, 14, store, 15);
  const flank = roll(4, 6);
  cover('pier', flank, 10, flank, 11);
  const rear = roll(16, 18);
  cover('ore', rear, 4, rear + 1, 4);
  for (const x of [8, 20]) {
    cover('pier', x, 5, x, roll(6, 8));
    cover('pier', x, 26, x, 27);
  }
  const field = map(14, roll(30, 32));
  return {
    map: field, back: [field.startPos], forward: [p(14, 3)], throne: p(14, 7), fixedBoss: true,
    watch: p(14, 13), loot: p(24, 14), traps: [p(15, 16)],
    guard: [
      { kind: 'shield_bearer', pos: p(13, 20) },
      { kind: 'shield_bearer', pos: p(15, 20) },
      { kind: 'obsidian_knight', pos: p(4, 15), existing: true },
      { kind: 'orc', pos: p(20, 24), existing: true },
    ],
    posts: [p(5, 22), p(6, 25), p(22, 18), p(4, 9), p(24, 9), p(11, 4), p(21, 4)],
  };
};

/** 외곽과 같은 방향의 높은 동쪽 능선과 낮은 서쪽 골짜기. 두 길에서 군주의 단상으로 올라간다. */
export const stormSpire: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs, ramp } = yard(31, 28, false);
  paint(4, 20, 26, 26, 1);
  paint(2, 2, 28, 7, 1);
  paint(3, 8, 27, 12);
  paint(2, 12, 10, 19);
  stairs(6, 9, 20, 1, -1);
  stairs(5, 8, 7, 1, 1);
  paint(14, 14, 27, 20, 1);
  ramp(14, 24, 13, 0, 1);
  ramp(16, 21, 8, 1, 0);
  // 전열을 정리하고 사수를 향해 내려갈 수 있게 양쪽 길목에 각기 다른 크기의 바위를 둔다.
  const west = roll(3, 5);
  cover('rock', west, 15, west, roll(16, 18));
  cover('rock', 9, 11, 10, 13);
  // 서쪽 계단의 위아래에서 독 화살과 군주의 공격이 동시에 시작되지 않게 나눈다.
  cover('rock', 4, 9, 6, 9);
  cover('rock', 11, 7, 11, 9);
  const ridge = roll(21, 24);
  cover('rock', ridge, 16, ridge, roll(18, 20));
  cover('rock', 11, 20, 11, 22);
  cover('rock', 18, 14, 19, 15);
  cover('rock', 12, 10, 15, 10);
  cover('rock', 21, 10, roll(22, 25), 10);
  for (const x of [10, 19]) cover('pier', x, 4, x, roll(5, 7));
  for (const x of [6, 24]) cover('rock', x, 3, x, roll(4, 5));
  const field = map(14, 24);
  return {
    map: field, back: [field.startPos], forward: [p(13, 23)], throne: p(14, 5), fixedBoss: true,
    watch: p(22, 9), loot: p(25, 14), traps: [p(12, 11)],
    guard: [
      { kind: 'wraith', pos: p(16, 17), flight: 'dive' },
      { kind: 'cave_archer', pos: p(27, 8), existing: true },
      { kind: 'ga_gold_raider', pos: p(25, 16), existing: true },
      { kind: 'cave_archer', pos: p(4, 4), existing: true },
    ],
    posts: [p(3, 19), p(5, 13), p(26, 20), p(5, 5), p(14, 12), p(25, 11), p(23, 4), p(26, 6)],
  };
};
