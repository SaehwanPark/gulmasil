import type { ContentPack } from '../content/schema.ts';
import {
  createBaseItemInstance,
  getItemBuyPrice,
  rollEquipmentInstance,
} from './loot.ts';
import { createFloorForge } from './forge.ts';
import type { RngState } from './rng.ts';
import { createRng, nextInt, pick } from './rng.ts';
import type {
  Actor,
  Coord,
  DungeonMap,
  EliteTrait,
  FloorEncounter,
  FloorForge,
  FloorShop,
  GroundItem,
  ShopStockEntry,
  TileKind,
} from './types.ts';

const ELITE_TRAITS: readonly EliteTrait[] = [
  'berserk',
  'regenerating',
  'venomous',
  'warded',
];

const ELITE_LABELS: Record<EliteTrait, string> = {
  berserk: '광폭',
  regenerating: '재생',
  venomous: '맹독',
  warded: '수호',
};
import { DIRECTION_DELTAS, DIRECTIONS, sameCoord } from './types.ts';

interface Room {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly center: Coord;
}

/** 방 경계 사이에 최소 padding칸을 둘 수 없으면 충돌로 본다. */
function roomsOverlap(a: Room, b: Room, padding: number): boolean {
  return (
    a.x - padding < b.x + b.w &&
    a.x + a.w + padding > b.x &&
    a.y - padding < b.y + b.h &&
    a.y + a.h + padding > b.y
  );
}

/** 새 층의 타일 배열에 직사각형 방의 바닥을 직접 판다. */
function carveRoom(tiles: TileKind[][], room: Room): void {
  for (let y = room.y; y < room.y + room.h; y += 1) {
    const row = tiles[y];
    if (!row) continue;
    for (let x = room.x; x < room.x + room.w; x += 1) {
      row[x] = 'floor';
    }
  }
}

/** 양 끝 열을 포함해 같은 행에 가로 통로를 판다. */
function carveHorizontal(
  tiles: TileKind[][],
  x1: number,
  x2: number,
  y: number,
): void {
  const start = Math.min(x1, x2);
  const end = Math.max(x1, x2);
  const row = tiles[y];
  if (!row) return;
  for (let x = start; x <= end; x += 1) {
    row[x] = 'floor';
  }
}

/** 양 끝 행을 포함해 같은 열에 세로 통로를 판다. */
function carveVertical(
  tiles: TileKind[][],
  y1: number,
  y2: number,
  x: number,
): void {
  const start = Math.min(y1, y2);
  const end = Math.max(y1, y2);
  for (let y = start; y <= end; y += 1) {
    const row = tiles[y];
    if (row) {
      row[x] = 'floor';
    }
  }
}

/** 벽을 제외한 이웃을 너비 우선으로 방문해 시작점에서의 최소 이동 횟수를 기록한다. */
function computeReachableDistances(
  tiles: readonly (readonly TileKind[])[],
  start: Coord,
): Map<string, { pos: Coord; dist: number }> {
  const height = tiles.length;
  const width = tiles[0]?.length ?? 0;
  const visited = new Map<string, { pos: Coord; dist: number }>();
  const queue: Array<{ pos: Coord; dist: number }> = [{ pos: start, dist: 0 }];
  visited.set(`${start.x},${start.y}`, { pos: start, dist: 0 });

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;

    for (const dir of DIRECTIONS) {
      const delta = DIRECTION_DELTAS[dir];
      const nx = current.pos.x + delta.x;
      const ny = current.pos.y + delta.y;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const tile = tiles[ny]?.[nx];
      if (!tile || tile === 'wall') continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const entry = { pos: { x: nx, y: ny }, dist: current.dist + 1 };
      visited.set(key, entry);
      queue.push(entry);
    }
  }

  return visited;
}

export interface GeneratedFloor {
  readonly map: DungeonMap;
  readonly enemies: readonly Actor[];
  readonly groundItems: readonly GroundItem[];
  readonly encounters: readonly FloorEncounter[];
  readonly shop?: FloorShop | undefined;
  readonly forge?: FloorForge | undefined;
  readonly relicPos?: Coord | undefined;
  readonly bossActorId?: string | undefined;
  readonly nextRng: RngState;
}

export interface FloorGenProfile {
  readonly equipmentStage?: number | undefined;
  readonly targetRooms?: number | undefined;
  readonly roomSizeRange?: readonly [number, number] | undefined;
  readonly enemyBudget?: number | undefined;
  readonly hazardBudget?: number | undefined;
  readonly eliteGuard?: boolean | undefined;
  readonly enemyPool?: readonly string[] | undefined;
  readonly placeShop?: boolean | undefined;
  readonly placeForge?: boolean | undefined;
  readonly forgeId?: string | undefined;
  readonly classId?: string | undefined;
  readonly zoneId?: string | undefined;
  readonly encounterBudget?: number | undefined;
  readonly encounterCounts?: ReadonlyMap<string, number> | undefined;
  readonly isGraphNode?: boolean | undefined;
  readonly isExitNode?: boolean | undefined;
}

export class MapGenerationError extends Error {
  /** 생성을 재현할 시드와 깊이, 마지막 검증 실패 원인을 오류에 남긴다. */
  constructor(seed: string, depth: number, reason: string) {
    super(`맵 생성 실패 (seed=${seed}, depth=${depth}): ${reason}`);
    this.name = 'MapGenerationError';
  }
}

const HAZARD_TILES: readonly TileKind[] = [
  'fire_trap',
  'poison_cloud',
  'spike_trap',
];

/**
 * 검증된 콘텐츠에서 한 층을 생성한다. 검증에 실패한 후보가 소비한 난수를 되돌리지 않는다.
 * @throws MapGenerationError 여덟 번의 시도에서 모두 도달성 또는 배치 검증에 실패한 경우.
 */
export function generateFloor(
  initialRng: RngState,
  content: ContentPack,
  depth = 1,
  totalFloors = 3,
  placeRelic = false,
  encounterIds: readonly string[] = [],
  bossEnemyId?: string,
  width = 32,
  height = 22,
  profile?: FloorGenProfile,
): GeneratedFloor {
  const maxAttempts = 8;
  let attemptRng = initialRng;
  let lastReason = '알 수 없는 생성 오류';

  for (let genAttempt = 0; genAttempt < maxAttempts; genAttempt += 1) {
    const candidate = generateFloorAttempt(
      attemptRng,
      content,
      depth,
      totalFloors,
      placeRelic,
      encounterIds,
      bossEnemyId,
      width,
      height,
      profile,
    );
    const validationError = validateGeneratedFloor(
      candidate,
      placeRelic,
      bossEnemyId,
      Boolean(profile?.isGraphNode),
      Boolean(profile?.placeForge),
    );
    if (!validationError) {
      return candidate;
    }
    lastReason = validationError;
    attemptRng = candidate.nextRng;
  }

  throw new MapGenerationError(initialRng.seed, depth, lastReason);
}

/** 시작점에서 목표와 필수 배치에 도달할 수 있는지 검사해 첫 실패 사유 또는 null을 돌려준다. */
function validateGeneratedFloor(
  floor: GeneratedFloor,
  placeRelic: boolean,
  bossEnemyId?: string,
  isGraphNode = false,
  placeForge = false,
): string | null {
  const reachable = computeReachableDistances(
    floor.map.tiles,
    floor.map.startPos,
  );
  const exitTarget = floor.map.stairsDownPos ?? floor.map.exitPos;
  if (isGraphNode) {
    if (floor.map.exitPos && !reachable.has(`${floor.map.exitPos.x},${floor.map.exitPos.y}`)) {
      return '시작 지점에서 탈출 계단까지 도달할 수 없습니다.';
    }
    if (reachable.size < 4) {
      return '그래프 노드에 유효한 이동 가능 공간이 부족합니다.';
    }
  } else if (!exitTarget || !reachable.has(`${exitTarget.x},${exitTarget.y}`)) {
    return '시작 지점에서 다음 층/탈출 계단까지 도달할 수 없습니다.';
  }
  if (
    placeRelic &&
    (!floor.relicPos ||
      !reachable.has(`${floor.relicPos.x},${floor.relicPos.y}`))
  ) {
    return '필수 유물 위치에 도달할 수 없습니다.';
  }
  for (const enc of floor.encounters) {
    if (!reachable.has(`${enc.pos.x},${enc.pos.y}`)) {
      return `조우(${enc.defId}) 위치에 도달할 수 없습니다.`;
    }
  }
  if (floor.shop && !reachable.has(`${floor.shop.pos.x},${floor.shop.pos.y}`)) {
    return '상점 위치에 도달할 수 없습니다.';
  }
  const forge = floor.forge;
  if (placeForge && !forge) return '요청된 대장간을 배치할 수 없습니다.';
  if (forge) {
    const forgeKey = `${forge.pos.x},${forge.pos.y}`;
    if (!reachable.has(forgeKey)) return '대장간 위치에 도달할 수 없습니다.';
    if (
      floor.enemies.some(/** 대장간에 적이 겹치면 층을 다시 생성한다. */ (enemy) => sameCoord(enemy.pos, forge.pos)) ||
      floor.encounters.some(
        /** 대장간과 조우를 같은 칸에서 발동시키지 않는다. */
        (encounter) => sameCoord(encounter.pos, forge.pos)) ||
      (floor.shop && sameCoord(floor.shop.pos, forge.pos)) ||
      floor.map.tiles[forge.pos.y]?.[forge.pos.x] !== 'floor'
    ) {
      return '대장간 위치가 다른 장소와 겹칩니다.';
    }
  }
  if (bossEnemyId && !floor.bossActorId) {
    return `보스(${bossEnemyId})를 배치할 수 없습니다.`;
  }
  return null;
}

/** 한 후보 층을 만들고 재시도에 이어 쓸 난수 상태를 함께 돌려준다. 도달성은 호출자가 검증한다. */
function generateFloorAttempt(
  initialRng: RngState,
  content: ContentPack,
  depth = 1,
  totalFloors = 3,
  placeRelic = false,
  encounterIds: readonly string[] = [],
  bossEnemyId?: string,
  width = 32,
  height = 22,
  profile?: FloorGenProfile,
): GeneratedFloor {
  let rng = initialRng;
  const tiles: TileKind[][] = Array.from({ length: height }, /** 다른 행의 굴착 영향을 받지 않도록 행마다 새 배열을 만든다. */ () =>
    Array.from({ length: width }, /** 굴착 전에는 모든 칸이 벽이다. */ () => 'wall' as TileKind),
  );

  const rooms: Room[] = [];
  const targetRooms = profile?.targetRooms ?? 7;
  const maxAttempts = Math.max(45, targetRooms * 7);
  const minRoomSize = profile?.roomSizeRange?.[0] ?? 4;
  const maxRoomW = profile?.roomSizeRange?.[1] ?? 7;
  const maxRoomH = profile?.roomSizeRange?.[1] ?? 6;

  for (
    let attempt = 0;
    attempt < maxAttempts && rooms.length < targetRooms;
    attempt += 1
  ) {
    const wRes = nextInt(rng, minRoomSize, maxRoomW);
    rng = wRes.next;
    const hRes = nextInt(rng, minRoomSize, maxRoomH);
    rng = hRes.next;
    const xRes = nextInt(rng, 1, Math.max(1, width - wRes.value - 2));
    rng = xRes.next;
    const yRes = nextInt(rng, 1, Math.max(1, height - hRes.value - 2));
    rng = yRes.next;

    const candidate: Room = {
      x: xRes.value,
      y: yRes.value,
      w: wRes.value,
      h: hRes.value,
      center: {
        x: Math.floor(xRes.value + wRes.value / 2),
        y: Math.floor(yRes.value + hRes.value / 2),
      },
    };

    if (rooms.some(/** 기존 방과 한 칸 간격이 안 나오는 후보를 버린다. */ (r) => roomsOverlap(r, candidate, 1))) {
      continue;
    }

    carveRoom(tiles, candidate);
    const prev = rooms[rooms.length - 1];
    if (prev) {
      const horizFirst = nextInt(rng, 0, 1);
      rng = horizFirst.next;
      if (horizFirst.value === 0) {
        carveHorizontal(tiles, prev.center.x, candidate.center.x, prev.center.y);
        carveVertical(tiles, prev.center.y, candidate.center.y, candidate.center.x);
      } else {
        carveVertical(tiles, prev.center.y, candidate.center.y, prev.center.x);
        carveHorizontal(tiles, prev.center.x, candidate.center.x, candidate.center.y);
      }
    }
    rooms.push(candidate);
  }

  if (rooms.length === 0) {
    const fallbackRoom: Room = {
      x: 2,
      y: 2,
      w: 8,
      h: 6,
      center: { x: 6, y: 5 },
    };
    carveRoom(tiles, fallbackRoom);
    rooms.push(fallbackRoom);
  }

  const startRoom = rooms[0]!;
  const startPos = startRoom.center;
  const serviceRoomIndex =
    profile?.placeShop || profile?.placeForge
      ? Math.min(2, rooms.length - 1)
      : -1;
  const serviceRoom = serviceRoomIndex >= 0 ? rooms[serviceRoomIndex] : undefined;

  let stairsUpPos: Coord | undefined;
  if (!profile?.isGraphNode && depth > 1) {
    stairsUpPos = startPos;
    const startRow = tiles[startPos.y];
    if (startRow) {
      startRow[startPos.x] = 'stairs_up';
    }
  }

  const reachable = computeReachableDistances(tiles, startPos);
  let targetPos: Coord = startPos;
  let maxDist = -1;
  for (const entry of reachable.values()) {
    if (entry.dist > maxDist) {
      maxDist = entry.dist;
      targetPos = entry.pos;
    }
  }

  let stairsDownPos: Coord | undefined;
  let exitPos: Coord | undefined;
  const targetRow = tiles[targetPos.y];
  if (profile?.isGraphNode) {
    if (profile.isExitNode) {
      exitPos = targetPos;
      if (targetRow) {
        targetRow[targetPos.x] = 'stairs_exit';
      }
    }
  } else if (depth < totalFloors) {
    stairsDownPos = targetPos;
    if (targetRow) {
      targetRow[targetPos.x] = 'stairs_down';
    }
  } else {
    exitPos = targetPos;
    if (targetRow) {
      targetRow[targetPos.x] = 'stairs_exit';
    }
  }

  // 적 스폰 (ContentPack의 enemies 풀에서 깊이에 맞는 적 무리 배치)
  const poolSet = profile?.enemyPool ? new Set(profile.enemyPool) : null;
  const eligibleEnemies = [...content.enemies.values()].filter(
    /** 지정 목록이 있으면 깊이 제한 대신 목록으로 출현 자격을 정한다. */
    (e) =>
      !e.adventureForm && (poolSet ? poolSet.has(e.id) : e.minDepth <= depth),
  );
  const enemies: Actor[] = [];
  const maxEnemies = profile?.enemyBudget ?? Math.min(3 + depth, 6);
  const isPackMode = Boolean(profile?.enemyBudget && profile.enemyBudget >= 12);
  const minPack = depth >= 9 ? 4 : depth >= 5 ? 3 : 2;
  const maxPack = depth >= 9 ? 8 : depth >= 5 ? 6 : 4;
  const maxElitesOnFloor = depth >= 9 ? 2 : depth >= 2 ? 1 : 0;
  let elitesPlaced = 0;

  // 방별 무리 배치 (시작 방 0 제외, 상점/빈 방 여지 보존)
  for (
    let i = 1;
    i < rooms.length && enemies.length < maxEnemies && eligibleEnemies.length > 0;
    i += 1
  ) {
    const room = rooms[i];
    if (!room) continue;
    // 상점과 대장간을 위한 서비스 방은 전투에서 비워둔다.
    if (i === serviceRoomIndex) continue;

    const roomTiles: Coord[] = [];
    for (let y = room.y + 1; y < room.y + room.h - 1; y += 1) {
      for (let x = room.x + 1; x < room.x + room.w - 1; x += 1) {
        const pos = { x, y };
        if (
          tiles[y]?.[x] === 'floor' &&
          !sameCoord(pos, startPos) &&
          !sameCoord(pos, targetPos) &&
          !enemies.some(/** 앞서 배치한 적의 칸을 무리의 후보에서 제외한다. */ (e) => sameCoord(e.pos, pos))
        ) {
          roomTiles.push(pos);
        }
      }
    }
    if (roomTiles.length === 0) continue;

    let desiredCount = 1;
    if (isPackMode) {
      // 일부 방을 빈 방/휴식 공간으로 남겨 탐색 리듬 유지
      if (i > 1 && i % 4 === 0) continue;
      const rolledPack = nextInt(rng, minPack, maxPack);
      rng = rolledPack.next;
      desiredCount = rolledPack.value;
    }
    const packCount = Math.min(
      desiredCount,
      maxEnemies - enemies.length,
      roomTiles.length,
    );
    let rangedInPack = 0;
    let eliteInPack = false;

    for (let p = 0; p < packCount; p += 1) {
      const tilePick = pick(rng, roomTiles);
      rng = tilePick.next;
      const spawnPos = tilePick.value;
      const removeIdx = roomTiles.findIndex(
        /** 뽑힌 칸을 다음 개체가 다시 쓰지 못하도록 제거할 위치를 찾는다. */
        (t) => sameCoord(t, spawnPos));
      if (removeIdx !== -1) roomTiles.splice(removeIdx, 1);

      const nonRangedPool = eligibleEnemies.filter(
        /** 무리의 원거리 적이 둘이면 우선할 근접 후보를 모은다. */
        (e) => e.rangedRange === 0);
      const pickPool =
        rangedInPack >= 2 && nonRangedPool.length > 0
          ? nonRangedPool
          : eligibleEnemies;
      const pickedEnemy = pick(rng, pickPool);
      rng = pickedEnemy.next;
      const def = pickedEnemy.value;
      if (def.rangedRange > 0) rangedInPack += 1;

      const index = enemies.length + 1;
      let eliteTrait: EliteTrait | undefined;
      if (
        depth >= 2 &&
        !def.isBoss &&
        profile &&
        !eliteInPack &&
        elitesPlaced < maxElitesOnFloor
      ) {
        const eliteRoll = nextInt(rng, 1, 100);
        rng = eliteRoll.next;
        if (profile.eliteGuard && index === 1 || eliteRoll.value <= 25 || (i >= rooms.length - 2 && elitesPlaced === 0)) {
          const traitPick = pick(rng, ELITE_TRAITS);
          rng = traitPick.next;
          eliteTrait = traitPick.value;
          eliteInPack = true;
          elitesPlaced += 1;
        }
      }
      const maxHp =
        eliteTrait === 'berserk'
          ? Math.round(def.maxHp * 1.3)
          : eliteTrait
            ? Math.round(def.maxHp * 1.15)
            : def.maxHp;
      const attack = def.attack + (eliteTrait === 'berserk' ? 2 : 0);
      const defense = def.defense + (eliteTrait === 'warded' ? 2 : 0);
      const displayName = eliteTrait
        ? `[정예:${ELITE_LABELS[eliteTrait]}] ${def.name} #${index}`
        : `${def.name} #${index}`;
      const baseXp = isPackMode
        ? Math.max(4, Math.round(def.xpValue * 0.55))
        : def.xpValue;
      enemies.push({
        id: `f${depth}-${def.id}-${index}`,
        kind: def.id,
        name: displayName,
        pos: spawnPos,
        hp: maxHp,
        maxHp,
        stamina: 10,
        maxStamina: 10,
        mana: 10,
        maxMana: 10,
        attack,
        defense,
        fovRadius: def.fovRadius,
        level: depth,
        xp: 0,
        nextLevelXp: 0,
        xpValue: baseXp + (eliteTrait ? 15 : 0),
        tier: eliteTrait ? 'elite' : 'minion',
        eliteTrait,
        rangedRange: def.rangedRange,
        rangedDamage: def.rangedDamage,
        inflictStatusId: def.inflictStatusId,
        inflictDuration: def.inflictDuration,
        skills: [],
        cooldowns: {},
        statuses: [],
        inventory: [],
        equippedWeapon: null,
        equippedArmor: null,
      });
    }
  }

  // 위험 지형(함정/독가스) 배치 (방 모서리 부근)
  const maxHazards = profile?.hazardBudget ?? 3;
  for (let i = 1; i < rooms.length && i <= maxHazards; i += 1) {
    const room = rooms[i];
    if (!room) continue;
    if (i === serviceRoomIndex) continue;
    const hx = room.x + room.w - 2;
    const hy = room.y + 1;
    const pos = { x: hx, y: hy };
    if (
      sameCoord(pos, startPos) ||
      sameCoord(pos, targetPos) ||
      enemies.some(/** 기존 적과 겹치는 함정은 추첨을 건너뛴다. */ (e) => sameCoord(e.pos, pos))
    ) {
      continue;
    }
    const hazardPick = pick(rng, HAZARD_TILES);
    rng = hazardPick.next;
    const row = tiles[hy];
    if (row && row[hx] === 'floor') {
      row[hx] = hazardPick.value;
    }
  }

  // 아이템 스폰 — 클래식 및 구 규칙 난수열 보존을 위해 카타나는 검사 런(또는 명시적 허용)에만 포함한다.
  const allowKatana = profile?.classId === 'swordsman';
  const equipmentStage = profile?.equipmentStage ?? depth;
  const eligibleItems = [...content.items.values()].filter(
    /** 이번 장비 단계에서 해금된 비고유 아이템만 바닥에 놓는다. */
    (item) => !item.isUnique && item.minDepth <= equipmentStage && (allowKatana || item.weaponType !== 'katana'),
  );
  const groundItems: GroundItem[] = [];
  const maxItems = 3;

  for (
    let i = 1;
    i < rooms.length && groundItems.length < maxItems && eligibleItems.length > 0;
    i += 1
  ) {
    const room = rooms[i];
    if (!room) continue;
    const pos: Coord = { x: room.x + 1, y: room.y + 1 };
    if (
      sameCoord(pos, startPos) ||
      sameCoord(pos, targetPos) ||
      enemies.some(/** 방 모서리에 적이 있으면 해당 아이템 배치를 건너뛴다. */ (e) => sameCoord(e.pos, pos))
    ) {
      continue;
    }
    const itemPick = pick(rng, eligibleItems);
    rng = itemPick.next;
    const def = itemPick.value;
    const rolled = rollEquipmentInstance(
      rng,
      content,
      def,
      equipmentStage,
      `f${depth}-item-${groundItems.length + 1}`,
    );
    rng = rolled.nextRng;
    groundItems.push({
      item: rolled.item,
      pos,
    });
  }

  // 유물 배치 (시나리오 유물 층일 때 도달 가능한 방 내부에 배치)
  let relicPos: Coord | undefined;
  if (placeRelic) {
    const candidateRoom = rooms[Math.max(0, rooms.length - 2)] ?? startRoom;
    const candidatePos: Coord = {
      x: candidateRoom.x + 1,
      y: candidateRoom.y + candidateRoom.h - 2,
    };
    const fallbackPos: Coord =
      sameCoord(candidatePos, startPos) || sameCoord(candidatePos, targetPos)
        ? { x: startPos.x + 1, y: startPos.y }
        : candidatePos;
    const row = tiles[fallbackPos.y];
    if (row && row[fallbackPos.x] === 'wall') {
      row[fallbackPos.x] = 'floor';
    }
    relicPos = fallbackPos;
  }

  // 시나리오 보스 배치 (지정된 보스 ID가 있을 경우 유물/목표 근처 방의 빈 타일에 배치)
  let bossActorId: string | undefined;
  if (bossEnemyId) {
    const bossDef = content.enemies.get(bossEnemyId);
    if (bossDef) {
      const bossRoom =
        rooms.length >= 3
          ? rooms[rooms.length - 2]!
          : (rooms[rooms.length - 1] ?? startRoom);
      const candidates: Coord[] = [
        bossRoom.center,
        { x: bossRoom.x + 1, y: bossRoom.y + 1 },
        { x: bossRoom.x + bossRoom.w - 2, y: bossRoom.y + bossRoom.h - 2 },
      ];
      const bossPos = candidates.find(
        /** 보스 방의 지정 순서로 입구와 적을 피한 첫 바닥을 고른다. */
        (c) =>
          tiles[c.y]?.[c.x] === 'floor' &&
          !sameCoord(c, startPos) &&
          !enemies.some(/** 일반 적이 차지한 보스 후보 칸을 거른다. */ (e) => sameCoord(e.pos, c)),
      );
      if (bossPos) {
        bossActorId = `f${depth}-boss-${bossDef.id}`;
        enemies.push({
          id: bossActorId,
          kind: bossDef.id,
          name: `[보스] ${bossDef.name}`,
          pos: bossPos,
          hp: bossDef.maxHp,
          maxHp: bossDef.maxHp,
          stamina: 15,
          maxStamina: 15,
          mana: 15,
          maxMana: 15,
          attack: bossDef.attack,
          defense: bossDef.defense,
          fovRadius: bossDef.fovRadius,
          level: depth + 1,
          xp: 0,
          nextLevelXp: 0,
          xpValue: bossDef.xpValue,
          tier: 'boss',
          isBoss: true,
          bossPhase: 1,
          rangedRange: bossDef.rangedRange,
          rangedDamage: bossDef.rangedDamage,
          inflictStatusId: bossDef.inflictStatusId,
          inflictDuration: bossDef.inflictDuration,
          skills: [],
          cooldowns: {},
          statuses: [],
          inventory: [],
          equippedWeapon: null,
          equippedArmor: null,
        });
      }
    }
  }

  // 선택적 조우 배치 (고정 targetFloor 호환 + 구간/가중치/최대 횟수/역할 기반 가변 배치)
  const encounters: FloorEncounter[] = [];
  const eligibleEncDefs = encounterIds
    .map(/** 시나리오 지정 순서로 조우 정의를 조회한다. */ (id) => content.encounters.get(id))
    .filter(/** 층·지역·누적 출현 한도에 맞는 유효한 조우만 남긴다. */ (e): e is NonNullable<typeof e> => {
      if (!e) return false;
      const matchesFloor =
        e.targetFloor !== undefined
          ? e.targetFloor === depth
          : e.floorRange !== undefined &&
            depth >= e.floorRange[0] &&
            depth <= e.floorRange[1];
      if (!matchesFloor) return false;
      if (e.zoneIds && profile?.zoneId && !e.zoneIds.includes(profile.zoneId)) {
        return false;
      }
      if (
        e.maxOccurrences !== undefined &&
        (profile?.encounterCounts?.get(e.id) ?? 0) >= e.maxOccurrences
      ) {
        return false;
      }
      return true;
    });

  let selectedEncDefs = eligibleEncDefs;
  if (profile?.encounterBudget !== undefined) {
    const fixedDefs = eligibleEncDefs.filter(/** 현재 층에 고정된 조우부터 예산을 배정한다. */ (e) => e.targetFloor === depth);
    const poolDefs = eligibleEncDefs.filter(/** 고정 조우를 제외한 후보만 가중 추첨에 넣는다. */ (e) => e.targetFloor !== depth);
    const chosen: typeof eligibleEncDefs = [...fixedDefs.slice(0, profile.encounterBudget)];
    const remainingPool = [...poolDefs];
    while (chosen.length < profile.encounterBudget && remainingPool.length > 0) {
      const totalWeight = remainingPool.reduce(
        /** 매 추첨 직전 남은 조우의 가중치를 다시 합산한다. */
        (sum, d) => sum + d.weight, 0);
      const roll = nextInt(rng, 0, Math.max(0, Math.round(totalWeight * 1000) - 1));
      rng = roll.next;
      let acc = 0;
      let pickedIdx = remainingPool.length - 1;
      for (let i = 0; i < remainingPool.length; i += 1) {
        acc += Math.round(remainingPool[i]!.weight * 1000);
        if (roll.value < acc) {
          pickedIdx = i;
          break;
        }
      }
      chosen.push(remainingPool.splice(pickedIdx, 1)[0]!);
    }
    selectedEncDefs = chosen;
  }

  /** 시작점과 목표, 유물, 다른 조우 및 서비스 방 내부를 피해 바닥을 고른다. */
  const isFreeEncounterTile = (c: Coord): boolean => {
    const row = tiles[c.y];
    if (!row || row[c.x] !== 'floor') return false;
    if (sameCoord(c, startPos) || sameCoord(c, targetPos)) return false;
    if (relicPos && sameCoord(c, relicPos)) return false;
    if (encounters.some(/** 같은 칸에 조우가 중복되지 않게 한다. */ (e) => sameCoord(e.pos, c))) return false;
    if (
      serviceRoom &&
      c.x > serviceRoom.x &&
      c.x < serviceRoom.x + serviceRoom.w - 1 &&
      c.y > serviceRoom.y &&
      c.y < serviceRoom.y + serviceRoom.h - 1
    ) {
      return false;
    }
    return true;
  };

  for (let idx = 0; idx < selectedEncDefs.length; idx += 1) {
    const def = selectedEncDefs[idx]!;
    const nonStartRooms = rooms.filter(/** 시작 방 밖에서 조우를 배치할 후보를 모은다. */ (r) => r !== startRoom);
    const candidateRooms =
      def.roomRole === 'open'
        ? [...(nonStartRooms.length > 0 ? nonStartRooms : rooms)].sort(
            /** 개방형 조우는 면적이 큰 방부터 시도한다. */
            (a, b) => b.w * b.h - a.w * a.h,
          )
        : def.roomRole === 'alcove' || def.roomRole === 'side'
          ? [...(nonStartRooms.length > 0 ? nonStartRooms : rooms)].reverse()
          : [rooms[(idx + 1) % rooms.length] ?? startRoom, ...rooms];

    let placedPos: Coord | null = null;
    for (const room of candidateRooms) {
      const preferred: Coord = { x: room.x + 2, y: room.y + 1 };
      if (isFreeEncounterTile(preferred)) {
        placedPos = preferred;
        break;
      }
      for (let ry = room.y + 1; ry < room.y + room.h - 1 && !placedPos; ry += 1) {
        for (let rx = room.x + 1; rx < room.x + room.w - 1; rx += 1) {
          const candidate: Coord = { x: rx, y: ry };
          if (isFreeEncounterTile(candidate)) {
            placedPos = candidate;
            break;
          }
        }
      }
      if (placedPos) break;
    }

    if (placedPos) {
      encounters.push({
        id: `f${depth}-enc-${def.id}`,
        defId: def.id,
        name: def.name,
        description: def.description,
        pos: placedPos,
        resolved: false,
        riskHint: def.riskHint,
        rewardCategory: def.rewardCategory,
      });
    }
  }

  // 던전 내 안전 상점 배치 (요청 시)
  let shop: FloorShop | undefined;
  if (profile?.placeShop) {
    const shopRoom = serviceRoom ?? startRoom;
    const candidates: Coord[] = [
      { x: shopRoom.x + 1, y: shopRoom.y + 1 },
      { x: shopRoom.x + shopRoom.w - 2, y: shopRoom.y + 1 },
      { x: shopRoom.x + 1, y: shopRoom.y + shopRoom.h - 2 },
      shopRoom.center,
    ];
    const shopPos = candidates.find(
      /** 정해진 상점 후보 중 진행 지점과 조우를 침범하지 않는 첫 바닥을 고른다. */
      (c) =>
        tiles[c.y]?.[c.x] === 'floor' &&
        !sameCoord(c, startPos) &&
        !sameCoord(c, targetPos) &&
        !(relicPos && sameCoord(c, relicPos)) &&
        !encounters.some(/** 조우 위에서 거래가 열리지 않게 한다. */ (e) => sameCoord(e.pos, c)),
    );
    if (shopPos) {
      const stock: ShopStockEntry[] = [];
      const healDef = content.items.get('healing_potion');
      if (healDef) {
        const item = createBaseItemInstance(healDef, `f${depth}-shop-heal`);
        stock.push({ item, price: getItemBuyPrice(item), sold: false });
      }
      const utilityDef =
        content.items.get(depth >= 2 ? 'antidote_herb' : 'mana_potion') ??
        content.items.get('mana_potion');
      if (utilityDef) {
        const item = createBaseItemInstance(utilityDef, `f${depth}-shop-util`);
        stock.push({ item, price: getItemBuyPrice(item), sold: false });
      }
      const nonUniqueGear = [...content.items.values()].filter(
        /** 장비 단계에 맞는 일반 무기와 방어구만 상점 재고로 허용한다. */
        (i) =>
          (i.kind === 'weapon' || i.kind === 'armor') &&
          !i.isUnique &&
          i.minDepth <= equipmentStage,
      );
      const meleePool = nonUniqueGear.filter(
        /** 근접 무기군에는 단검과 분류 없는 무기도 포함한다. */
        (i) => i.kind === 'weapon' && (i.weaponType === 'melee' || i.weaponType === 'dagger' || !i.weaponType),
      );
      const bowPool = nonUniqueGear.filter(
        /** 활 재고를 다른 무기와 독립적으로 추첨한다. */
        (i) => i.kind === 'weapon' && i.weaponType === 'bow');
      const staffPool = nonUniqueGear.filter(
        /** 지팡이 재고에 사용할 무기만 모은다. */
        (i) => i.kind === 'weapon' && i.weaponType === 'staff');
      const armorPool = nonUniqueGear.filter(/** 방어구를 별도 상품군으로 분리한다. */ (i) => i.kind === 'armor');
      const katanaPool = allowKatana
        ? nonUniqueGear.filter(/** 검사 런에서만 카타나 재고를 별도 상품군으로 추가한다. */ (i) => i.kind === 'weapon' && i.weaponType === 'katana')
        : [];
      const shopPools = [meleePool, bowPool, staffPool, armorPool, katanaPool].filter(
        /** 비어 있는 상품군은 난수를 쓰지 않고 건너뛴다. */
        (pool) => pool.length > 0,
      );
      let gearIdx = 0;
      for (const pool of shopPools) {
        const gPick = pick(rng, pool);
        rng = gPick.next;
        const rolled = rollEquipmentInstance(
          rng,
          content,
          gPick.value,
          equipmentStage,
          `f${depth}-shop-gear-${gearIdx}`,
        );
        rng = rolled.nextRng;
        stock.push({
          item: rolled.item,
          price: getItemBuyPrice(rolled.item),
          sold: false,
        });
        gearIdx += 1;
      }
      shop = {
        id: `f${depth}-shop`,
        name: '떠돌이 상인',
        pos: shopPos,
        stock,
      };
    }
  }

  let forge: FloorForge | undefined;
  if (profile?.placeForge && serviceRoom) {
    const forgeId = profile.forgeId ?? `f${depth}`;
    const candidates: Coord[] = [
      { x: serviceRoom.x + 1, y: serviceRoom.y + 1 },
      { x: serviceRoom.x + serviceRoom.w - 2, y: serviceRoom.y + 1 },
      { x: serviceRoom.x + 1, y: serviceRoom.y + serviceRoom.h - 2 },
      serviceRoom.center,
    ].filter(
      /** 진행에 필요한 칸과 상점 등을 제외해 대장간의 독립 추첨 후보를 정한다. */
      (c) =>
        tiles[c.y]?.[c.x] === 'floor' &&
        !sameCoord(c, startPos) &&
        !sameCoord(c, targetPos) &&
        !(relicPos && sameCoord(c, relicPos)) &&
        (!shop || !sameCoord(c, shop.pos)) &&
        !enemies.some(/** 적이 선 칸에는 대장간을 놓지 않는다. */ (enemy) => sameCoord(enemy.pos, c)) &&
        !encounters.some(/** 미리 배치한 조우와 대장간의 상호작용을 분리한다. */ (encounter) => sameCoord(encounter.pos, c)),
    );
    if (candidates.length > 0) {
      const pos = pick(
        createRng(`${initialRng.seed}::${initialRng.state}::forge-pos::${forgeId}`),
        candidates,
      ).value;
      forge = createFloorForge(
        `${initialRng.seed}::${initialRng.state}`,
        forgeId,
        pos,
        equipmentStage,
        profile.classId ?? 'warrior',
        content,
      );
    }
  }

  return {
    map: {
      width,
      height,
      tiles,
      startPos,
      stairsUpPos,
      stairsDownPos,
      exitPos,
    },
    enemies,
    groundItems,
    encounters,
    shop,
    forge,
    relicPos,
    bossActorId,
    nextRng: rng,
  };
}
