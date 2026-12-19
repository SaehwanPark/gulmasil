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
