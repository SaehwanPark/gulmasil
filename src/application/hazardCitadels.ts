import { yard, type SitePlan } from './site.ts';

/** 독구름 사이의 낮은 여울과 양쪽 둑. 처음에는 어느 쪽으로 비켜도 맑은 땅이 이어진다. */
export const viperMarsh: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(27, 38, Boolean(roll(0, 1)));
  paint(4, 19, 22, 33);
  paint(9, 33, 17, 36);
  paint(4, 2, 22, 16);
  paint(9, 16, 17, 19);
  // 왼쪽 둑의 높은 가장자리는 입구 쪽과 북쪽 모두 계단으로 되돌아올 수 있다.
  paint(2, 11, 6, 24, 1);
  stairs(3, 6, 24, 1, 1);
  stairs(4, 6, 11, 1, -1);
  paint(20, 14, roll(22, 24), 21);
  for (const y of [13, 19]) cover('cap', 6, y, 6, y + 2);
  paint(11, 29, 15, 30, 'poison_cloud');
  const bend = roll(12, 15);
  paint(8, 23, bend, 23, 'poison_cloud');
  paint(15, 17, 17, 17, 'poison_cloud');
  const bank = roll(18, 20);
  cover('cap', bank, 24, bank + 1, 26);
  cover('cap', 10, 18, 11, 19);
  cover('cap', 13, 25, 14, 26);
  const reef = roll(15, 18);
  cover('cap', reef, 11, reef + 1, 13);
  cover('cap', 9, 10, 10, 12);
  paint(12, 8, 14, 8, 'poison_cloud');
  for (const x of [8, 17]) cover('rock', x, 4, x, roll(5, 7));
  const field = map(13, 35);
  return {
    map: field, back: [field.startPos], forward: [p(roll(10, 16), 3)], throne: p(13, 5),
    watch: p(17, 21), loot: p(3, 18), encounter: p(21, 15), traps: [p(20, 19), p(14, 16), p(20, 7), p(8, 6)],
    guard: [
      { kind: 'poison_mushroom', pos: p(17, 21), existing: true },
      { kind: 'spider', pos: p(8, 24), existing: true },
      { kind: 'slime', pos: p(12, 16), existing: true },
    ],
    posts: [p(9, 20), p(4, 14), p(19, 14), p(9, 8), p(18, 7), p(12, 6)],
  };
};

/** 둥지는 독이 감싼 중앙 길과 반대편까지 이어지는 두 통로로 열린다. 여왕 앞에는 반경 두 칸 밖으로 나갈 공간을 둔다. */
export const viperNest: SitePlan = roll => {
  const { point: p, paint, map, cover, stairs } = yard(29, 35, Boolean(roll(0, 1)), 4.5);
  paint(5, 18, 23, 32);
  paint(3, 2, 25, 15);
  paint(4, 14, 9, 22);
  paint(12, 14, 16, 18);
  paint(20, 14, 24, 23, .75);
  stairs(20, 23, 23, .75, 1);
  stairs(20, 24, 14, .75, -1);
  // 양쪽 버섯 안쪽은 직선으로 통과할 수 있지만 구름이 길을 번갈아 가로막는다.
  const upper = roll(14, 16);
  paint(11, 26, upper, 27, 'poison_cloud');
  paint(15, 21, 18, 22, 'poison_cloud');
  paint(12, 16, 14, 16, 'poison_cloud');
  for (const x of [9, 19]) cover('cap', x, 23, x, roll(24, 26));
  cover('cap', 13, 19, 14, 20);
  cover('cap', 6, 15, 7, 17);
  const side = roll(8, 10);
  cover('rock', side, 10, side + 1, 11);
  cover('rock', 17, 10, 18, 11);
  // 독을 피한 서쪽과 동쪽 진입로가 북쪽 단상의 넓은 계단으로 이어진다.
  paint(7, 2, 21, 7, .5);
  stairs(7, 21, 7, .5, 1);
  paint(13, 11, 15, 11, 'poison_cloud');
  for (const x of [7, 21]) cover('cap', x, 4, x, roll(5, 6));
  const arch = roll(10, 12);
  cover('rock', arch, 14, arch + 1, 14);
  cover('cap', roll(5, 7), 27);
  cover('cap', 22, roll(27, 29));
  const field = map(14, roll(30, 32));
  return {
    map: field, back: [field.startPos], forward: [p(14, 3)], throne: p(14, 6), fixedBoss: true,
    watch: p(23, 18), loot: p(4, 12), traps: [p(5, 9), p(23, 11), p(6, 22), p(19, 5)],
    guard: [
      { kind: 'cave_archer', pos: p(23, 18), existing: true },
      { kind: 'cave_archer', pos: p(4, 7), existing: true },
      { kind: 'spore_beast', pos: p(8, 20), existing: true },
      { kind: 'spider', pos: p(17, 23), existing: true },
    ],
    posts: [p(5, 23), p(10, 20), p(23, 14), p(6, 12), p(19, 14), p(24, 6), p(10, 4)],
  };
};
