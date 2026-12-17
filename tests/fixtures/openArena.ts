import { getCurrentFloorState, type Actor, type GameState } from '../../src/engine/index.ts';

/** 지정한 칸에 기술·장비 없는 1레벨 고블린을 만들고 초기 체력과 최대 체력을 맞춘다. */
export function makeEnemy(id: string, x: number, y: number, hp = 15): Actor {
  return {
    id,
    kind: 'goblin',
    name: `고블린-${id}`,
    pos: { x, y },
    hp,
    maxHp: hp,
    stamina: 8,
    maxStamina: 8,
    mana: 0,
    maxMana: 0,
    attack: 3,
    defense: 0,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 30,
    xpValue: 10,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
  };
}

/** 첫 층에서 시작한 게임을 11×9 단층 시험장으로 바꾼다. 모든 칸이 보이며 필요하면 시야를 다시 계산한다. */
export function makeOpenArena(
  base: GameState,
  playerPos: { x: number; y: number },
  enemies: Actor[],
  wallPos?: { x: number; y: number },
): GameState {
  const floor = getCurrentFloorState(base);
  const tiles = Array.from({ length: 9 }, /** 시험장 아홉 행을 차례로 구성한다. */ (_, y) =>
    Array.from({ length: 11 }, /** 외곽과 선택 장애물은 벽으로, 내부는 바닥으로 둔다. */ (_, x) => {
      if (x === 0 || y === 0 || x === 10 || y === 8) return 'wall' as const;
      if (wallPos && x === wallPos.x && y === wallPos.y) return 'wall' as const;
      return 'floor' as const;
    }),
  );
  return {
    ...base,
    player: { ...base.player, pos: playerPos },
    floors: [
      {
        ...floor,
        map: { width: 11, height: 9, tiles, startPos: playerPos },
        enemies,
        groundItems: [],
        encounters: [],
        explored: Array.from({ length: 9 },
          /** 탐색 기억을 각 행마다 별도로 만든다. */
          () => Array.from({ length: 11 },
            /** 장애물을 포함한 모든 칸을 탐색한 상태로 둔다. */
            () => true)),
      },
    ],
    visible: Array.from({ length: 9 },
      /** 탐색 기억과 독립된 시야 격자를 만든다. */
      () => Array.from({ length: 11 },
        /** 시야 재계산 전에는 각 칸을 보이는 상태로 둔다. */
        () => true)),
  };
}
