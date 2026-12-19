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

/** 정령이 지키는 넓은 비탈에서 양옆으로 움직인다. 낮은 양쪽 길은 불길을 따라 두 번째 마당으로 이어진다. */
export const flameBank: SitePlan = roll => {
  const { point: p, paint, map, cover, ramp } = yard(29, 38, Boolean(roll(0, 1)));
  paint(4, 20, 24, 33);
  paint(9, 33, 19, 35);
  paint(3, 2, 25, 16);
  paint(5, 15, 9, 21);
  paint(19, 15, 23, 21);
  paint(10, 19, 18, 27, 1);
  ramp(10, 18, 28, 1, .5);
  ramp(10, 18, 29, .5, 0);
  ramp(10, 18, 18, .5, 1);
  ramp(10, 18, 17, 0, .5);
  const ledge = roll(21, 23);
  for (const x of [9, 18]) cover('rock', x, ledge, x + 1, 25);
  cover('rock', 13, 20, 15, 21);
  paint(6, 23, 6, 26, 'fire_trap');
  paint(22, 19, 22, 22, 'fire_trap');
  const arch = roll(7, 9);
  cover('pier', arch, 12, arch + 1, 17);
  cover('pier', 18, 12, 19, 17);
  const kiln = roll(11, 15);
  cover('rock', kiln, 10, kiln + 2, 11);
  for (const x of [7, 20]) cover('rock', x, 4, x + 1, roll(8, 10));
  paint(13, 7, 15, 7, 'fire_trap');
  const field = map(14, 33);
  return {
    map: field, back: [field.startPos], forward: [p(roll(10, 18), 3)], throne: p(14, 5),
    watch: p(14, 25), encounter: p(5, 29), loot: p(24, 7),
    guard: [
      { kind: 'fire_elemental', pos: p(14, 25) },
      { kind: 'cultist', pos: p(5, 16), existing: true },
      { kind: 'skeleton_mage', pos: p(22, 12), existing: true },
    ],
    traps: [p(21, 26), p(5, 10), p(9, 11), p(17, 9)],
    posts: [p(23, 18), p(4, 10), p(13, 13), p(4, 4), p(24, 5), p(12, 4), p(24, 9)],
  };
};

/** 대공 앞 경사에서는 반경 두 칸을 벗어나도록 양옆을 비운다. 측실의 기둥 사이로도 낮은 우회로가 이어진다. */
export const flameShrine: SitePlan = roll => {
  const { point: p, paint, map, cover, ramp } = yard(29, 36, Boolean(roll(0, 1)), 5);
  paint(4, 18, 24, 32);
  paint(3, 2, 25, 14);
  paint(5, 14, 8, 19);
  paint(12, 14, 16, 18);
  paint(20, 14, 23, 19);
  // 정면 비탈에서 날아오는 공격은 같은 높이에서도 보인다. 돌출된 옆방은 기둥 뒤를 돌 때만 드러난다.
  paint(11, 19, 17, 24, 1);
  ramp(11, 17, 25, 1, .5);
  ramp(11, 17, 26, .5, 0);
  ramp(11, 17, 18, .5, 1);
  ramp(12, 16, 17, 0, .5);
  // 양옆 측실과 중앙 사면은 입구 가까이, 대공의 단상 아래에서 두 번 합류한다.
  for (const x of [9, 18]) {
    cover('rock', x, 17, x + 1, roll(25, 27));
  }
  cover('rock', 6, 21, 8, 22);
  cover('rock', 20, 21, 22, 22);
  paint(11, 20, 12, 20, 'fire_trap');
  paint(21, 16, 22, 16, 'fire_trap');
  paint(5, 17, 5, 19, 'fire_trap');
  cover('pier', 13, 14, 15, 15);
  paint(7, 2, 21, 9, 1.5);
  ramp(7, 21, 10, 1.5, 1);
  ramp(7, 21, 11, 1, .5);
  ramp(7, 21, 12, .5, 0);
  for (const x of [6, 21]) cover('rock', x, 7, x + 1, roll(8, 10));
  for (const x of [9, 18]) cover('pier', x, 3, x + 1, roll(4, 6));
  const door = roll(8, 10);
  cover('rock', door, 13, 10, 14);
  cover('rock', 18, 13, 19, 14);
  const guard = roll(18, 20);
  cover('pier', 6, guard, 7, guard);
  cover('pier', 22, 24, 23, 25);
  const field = map(14, roll(30, 32));
  return {
    map: field, back: [field.startPos], forward: [p(14, 3)], throne: p(14, 6), fixedBoss: true,
    watch: p(14, 23), loot: p(24, 5), traps: [p(23, 27), p(9, 18), p(4, 10), p(24, 11)],
    guard: [
      { kind: 'fire_elemental', pos: p(14, 23), existing: true },
      { kind: 'skeleton_mage', pos: p(22, 19), existing: true },
      { kind: 'cultist', pos: p(4, 9), existing: true },
    ],
    posts: [p(4, 4), p(24, 6), p(24, 12), p(6, 17), p(14, 17), p(24, 25), p(5, 24), p(21, 3)],
  };
};
