import { yard, type SitePlan } from './site.ts';

/** 입구 정면의 수비대와 높은 침입로가 진열대 양쪽에서 만난다. 보상을 챙겨 북쪽으로 내려서면 출구 쪽이다. */
function breach(royal: boolean): SitePlan {
  return roll => {
    const { paint, map, point: p, stairs, cover } = yard(43, 54, Boolean(roll(0, 1)), 5.5);
    paint(8, 35, 34, 51);
    paint(18, 22, 27, 38);
    paint(6, 17, 15, 37);
    paint(8, 10, 34, 24);
    paint(13, 3, 29, 15);
    paint(28, 18, 37, 41);
    paint(15, 24, 32, 28);
    const level = royal ? 1.5 : 1;
    const wall = royal ? 'ore' : 'rock';
    paint(10, 21, 15, 37, level);
    paint(10, 21, 23, 27, level);
    stairs(10, 15, 37, level, 1);
    stairs(18, 23, 21, level, -1);
    stairs(20, 23, 27, level, 1);
    cover('pier', 11, roll(28, 32));
    cover(wall, 14, 30, 15, 32);
    cover('pier', 15, 25);
    if (royal) {
      paint(3, 13, 9, 26);
      paint(26, 19, 32, 34, .75);
      stairs(27, 30, 19, .75, -1);
      stairs(27, 30, 34, .75, 1);
      cover('pier', 29, 31);
      cover('ore', 5, 19, 6, 21);
    } else {
      cover('rock', 26, 26, 28, 28);
      cover('rock', 29, 18, 31, 20);
    }
    const door = roll(36, 38);
    // 달리기만 해도 중앙을 지나치지 않도록 두 입구를 한 칸 비껴 놓는다.
    cover(wall, 17, door, 21, door + 3);
    cover(wall, 24, door, 25, door + 3);
    cover('pier', 23, 31);
    for (const x of [15, 26]) {
      cover('pier', x, roll(43, 45));
      cover('pier', x, roll(8, 12));
    }
    for (const y of [22, 30, 37]) {
      const x = roll(31, 34);
      cover(wall, x, y, x + 1, y + 2);
    }
    return {
      map: map(21, 48), forward: [p(roll(16, 26), 5)], back: [], throne: p(21, 8),
      equipment: p(21, 25), loot: p(19, 24), watch: p(22, 22),
      guard: [{ kind: 'ga_vault_sentry', pos: p(22, 35), existing: true },
        { kind: royal ? 'skeleton_mage' : 'cave_archer', pos: p(20, 30), existing: true }],
      posts: [p(9, 35), p(31, 38), p(14, 29), p(7, 20), p(25, 31), p(33, 25), p(14, 16), p(31, 13),
        p(21, 15), p(15, 7), p(24, 7), p(35, 31), p(26, 20)],
      traps: [p(8, 30), p(31, 28), p(11, 13), p(20, 10)],
    };
  };
}

/** 수호자들이 서로 다른 두 회랑을 지킨다. 길을 바꾸는 횡단로와 경비대 뒤편의 내리막을 열어 둔다. */
function wards(royal: boolean): SitePlan {
  return roll => {
    const { paint, map, point: p, stairs, cover } = yard(47, 46, Boolean(roll(0, 1)), 5.25);
    paint(12, 30, 34, 43);
    paint(3, 19, 18, 36);
    paint(5, 6, 15, 21);
    paint(10, 3, 39, 14);
    paint(28, 13, 43, 36);
    paint(15, 18, 31, 24);
    if (royal) {
      paint(17, 10, 27, 33);
      paint(18, 16, 27, 24, 1.5);
      stairs(19, 25, 24, 1.5, 1);
      stairs(19, 25, 16, 1.5, -1);
      cover('ore', 20, 19, 21, 21);
    } else {
      const cut = roll(21, 23);
      paint(cut, 11, cut + 2, 32);
      cover('rock', 16, 20, 18, 22);
    }
    const rim = roll(8, 10);
    paint(rim, 12, 14, 27, 1.25);
    stairs(rim, 14, 27, 1.25, 1);
    stairs(rim, 14, 12, 1.25, -1);
    // 미궁 중앙에서 파수병을 보면 양쪽 끝까지 돌아가지 않고 횡단로에서 곧장 높이를 바꿀 수 있다.
    if (!royal) {
      for (let i = 1; i <= 4; i++) paint(14 + i, 18, 14 + i, 19, 1.25 - i / 4);
    }
    cover('pier', 11, roll(17, 22));
    const edge = roll(30, 32);
    paint(edge, 10, 40, 24, .75);
    stairs(34, 39, 24, .75, 1);
    stairs(edge, 37, 10, .75, -1);
    cover('pier', 34, 18);
    for (const x of [12, 29]) {
      const y = roll(31, 33);
      cover(royal ? 'ore' : 'rock', x, y, x + 3, y + 1);
      cover('pier', x + 2, roll(7, 9));
      cover('pier', x + 3, roll(24, 26));
    }
    cover('rock', 22, 34, 24, 36);
    cover('ore', 37, 20, 39, 21);
    return {
      map: map(roll(20, 25), 41), forward: [p(roll(18, 27), 5)], back: [], throne: p(23, 10),
      equipment: p(38, 15), loot: p(39, 14), watch: p(14, 21),
      posts: [p(11, 35), p(32, 35), p(7, 26), p(14, 15), p(20, 23), p(29, 24), p(41, 29),
        p(35, 14), p(11, 8), p(21, 12), p(28, 6), p(36, 8)],
      traps: [p(6, 23), p(24, 20), p(33, 12), p(17, 8)],
    };
  };
}

/** 짧은 연결층. 진열대는 전실 한쪽에서 보이지만 계단과 반대편에 있다. */
function antechamber(royal: boolean): SitePlan {
  return roll => {
    const { paint, map, point: p, stairs, cover } = yard(42, 36, Boolean(roll(0, 1)), 4.75);
    paint(11, 21, 31, 33);
    paint(3, 7, 16, 27);
    paint(19, 8, 38, 25);
    paint(10, 3, 30, 12);
    paint(12, 14, 26, 18);
    const arm = roll(6, 8);
    paint(arm, 10, 13, 21, 1);
    stairs(arm, 13, 21, 1, 1);
    stairs(arm, 13, 10, 1, -1);
    const ledge = roll(11, 14);
    paint(28, ledge, 36, 21, 1.25);
    stairs(28, 31, 21, 1.25, 1);
    stairs(28, 36, ledge, 1.25, -1);
    if (royal) {
      paint(19, 9, 24, 21, .75);
      stairs(19, 24, 21, .75, 1);
      stairs(19, 24, 9, .75, -1);
      cover('ore', 20, 13, 21, 15);
    } else {
      cover('rock', 15, 15, 18, 17);
      cover('rock', 23, 9, 25, 11);
    }
    for (const x of [10, 32]) {
      const y = roll(14, 18);
      cover(royal ? 'ore' : 'rock', x, y, x + 1, y + 1);
      cover('pier', x, roll(9, 12));
    }
    for (const x of [15, 25]) cover('pier', x, roll(23, 26));
    cover('pier', 17, roll(8, 12));
    return {
      map: map(21, 31), forward: [p(roll(17, 26), 4)], back: [], throne: p(20, 8),
      equipment: p(12, 20), loot: p(11, 20), watch: p(28, 19),
      posts: [p(10, 24), p(26, 23), p(34, 22), p(37, 14), p(27, 10), p(14, 13),
        p(9, 18), p(5, 10), p(22, 15), p(12, 6), p(25, 6)],
      traps: [p(20, 18), p(9, 13), p(32, 19)],
    };
  };
}

/** 금고지기 방은 측면 회랑에서, 왕실 수호자 방은 중앙 경사 계단에서 높이를 얻는다. */
function treasuryGuard(royal: boolean): SitePlan {
  return roll => {
    const { paint, map, point: p, stairs, cover } = yard(45, 55, Boolean(roll(0, 1)), 6.5);
    paint(10, 36, 34, 52);
    paint(4, 25, 18, 40);
    paint(26, 25, 40, 40);
    paint(9, 16, 15, 28);
    paint(29, 16, 35, 28);
    paint(6, 6, 38, 22);
    paint(14, 2, 30, 14);
    paint(18, 29, 26, 32);
    const stone = royal ? 'ore' : 'rock';
    if (royal) {
      const lip = roll(12, 14);
      paint(14, 2, 30, lip, 1.5);
      paint(20, 18, 24, 30);
      stairs(19, 25, lip, 1.5, 1);
      cover('pier', 17, 8);
      cover('pier', 27, 8);
    } else {
      paint(18, 18, 26, 22, .75);
      stairs(19, 25, 18, .75, -1);
      cover('rock', 21, 19, 23, 20);
    }
    for (const x of [6, 32]) {
      const turn = roll(27, 30);
      paint(x, turn, x + 6, 35, 1.25);
      stairs(x, x + 6, 35, 1.25, 1);
      stairs(x, x + 6, turn, 1.25, -1);
      cover('pier', x + 2, roll(31, 33));
      cover('pier', x + 3, roll(11, 14));
    }
    for (const x of [13, 28]) {
      const y = roll(14, 17);
      cover(stone, x, y, x + 2, y + 1);
      cover('pier', x, 29);
      cover('pier', x + 1, roll(40, 44));
    }
    cover(stone, 19, 39, 25, 40);
    return {
      map: map(22, roll(48, 50)), forward: [p(roll(19, 25), 5)], back: [], throne: p(22, 11),
      equipment: p(36, 28), loot: p(37, 29), watch: p(12, 31),
      posts: [p(15, 37), p(30, 38), p(25, 31), p(9, 29), p(36, 31), p(32, 23), p(13, 21),
        p(18, 16), p(25, 14), p(35, 11), p(12, 8), p(21, 6), p(29, 9)],
      traps: [p(14, 31), p(37, 35), p(23, 18), p(26, 8)],
    };
  };
}

export const labyrinth = [breach(false), wards(false), antechamber(false), treasuryGuard(false)] as const;
export const kingsVault = [breach(true), wards(true), antechamber(true), treasuryGuard(true)] as const;
