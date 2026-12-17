import { describe, expect, it } from 'vitest';
import { findKnownPath, GameSession, type PlayerObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  deserializeSave,
  directionBetween,
  effectiveAttack,
  effectiveDefense,
  effectiveStats,
  findPath,
  getCurrentFloorState,
  MAX_INVENTORY_SIZE,
  sameCoord,
  stepGame,
  type Coord,
  type GroundItem,
  type GameState,
} from '../src/engine/index.ts';
import { chooseActionForPolicy } from '../tools/playtest.ts';

const content = getNodeContentPack();

/**
 * 완주 재현용으로 전체 지형에서 현재 층의 목표까지 경로를 찾는다.
 * @throws Error - 필수 이동 경로가 연결되지 않은 경우.
 */
function pathTo(state: GameState, goal: Coord): Coord[] {
  const floor = getCurrentFloorState(state);
  const p = findPath(
    state.player.pos,
    goal,
    floor.map.width,
    floor.map.height,
    /** 적의 동적 점유와 별개로 지형이 허용하는 칸을 찾는다. */
    (c) => {
      const t = floor.map.tiles[c.y]?.[c.x];
      return Boolean(t && t !== 'wall');
    },
  );
  if (!p) throw new Error('Path must exist');
  return p;
}

/** 적과 조우·상점·대장간·유물을 제거해 바닥 물품이 탐색에 미치는 영향만 남긴다. */
function autoExploreFixtureState(
  state: GameState,
  groundItems: readonly GroundItem[] = [],
): GameState {
  return {
    ...state,
    floors: state.floors.map(/** 실험 대상인 현재 층의 탐색 조건만 교체한다. */ (floor, index) =>
      index === state.currentFloor - 1
        ? {
            ...floor,
            groundItems,
            enemies: [],
            encounters: [],
            shop: undefined,
            forge: undefined,
            relicPos: undefined,
          }
        : floor,
    ),
  };
}

describe('Phase 1 던전 루프 계약', /** 여러 층의 진행과 성장·물품, 자동 행동 중단 및 저장 복원을 실제 세션으로 검증한다. */ () => {
  it('3층 던전에서 계단을 통해 1층->2층->3층 이동 및 유물 회수 후 탈출이 가능하다',
    /** 계단과 유물을 차례로 경유해 세 층을 이동하고 탈출 조건을 만족시킨다. */
    () => {
      const session = new GameSession('multifloor-seed', content, 3);
      expect(session.observe().currentFloor).toBe(1);
      expect(session.observe().totalFloors).toBe(3);

      for (let floorIdx = 1; floorIdx <= 3; floorIdx += 1) {
        const st = session.exportState();
        const floor = getCurrentFloorState(st);

        // 3층이면 유물을 먼저 회수한 뒤 탈출 계단으로 이동
        const targets: Coord[] =
          floorIdx === 3 && floor.relicPos
            ? [floor.relicPos, floor.map.exitPos!]
            : [floorIdx < 3 ? floor.map.stairsDownPos! : floor.map.exitPos!];

        for (const goal of targets) {
          let guard = 0;
          while (
            !sameCoord(session.observe().player.pos, goal) &&
            session.observe().status === 'playing' &&
            guard < 250
          ) {
            guard += 1;
            const cur = session.exportState();
            const nextStep = pathTo(cur, goal)[0]!;
            const dir = directionBetween(cur.player.pos, nextStep)!;
            session.act({ type: 'move', dir });
            if (session.observe().player.hp <= 12) {
              const potion = session
                .observe()
                .player.inventory.find(/** 진행 중 체력이 12 이하이면 가방의 첫 소모품을 찾는다. */ (i) => i.kind === 'consumable');
              if (potion) {
                session.act({ type: 'use_item', itemId: potion.id });
              }
            }
          }
          if (
            floorIdx === 3 &&
            floor.relicPos &&
            sameCoord(goal, floor.relicPos) &&
            session.observe().status === 'playing'
          ) {
            session.act({ type: 'pickup' });
          }
        }

        if (session.observe().status !== 'playing') break;

        const res = session.act({ type: 'descend' });
        expect(res.ok).toBe(true);
        if (floorIdx < 3) {
          expect(res.observation.currentFloor).toBe(floorIdx + 1);
          expect(res.observation.onStairs).toBe('up');
        } else {
          expect(res.observation.status).toBe('victory');
        }
      }
    });

  it('아이템 줍기, 장착, 사용, 버리기 및 스탯 반영이 정상 동작한다',
    /** 같은 아이템이 바닥에서 가방과 장비로 옮겨질 때 수치와 소유 상태를 검사한다. */
    () => {
      const base = createNewRun('item-test', content, 1);
      const floor = getCurrentFloorState(base);
      const groundItem = floor.groundItems[0]!;
      // 플레이어를 아이템 위치로 이동한 픽스처
      const stateAtItem: GameState = {
        ...base,
        player: {
          ...base.player,
          pos: groundItem.pos,
          hp: 15,
        },
      };

      const picked = stepGame(stateAtItem, { type: 'pickup' }, content);
      expect(picked.ok).toBe(true);
      if (!picked.ok) return;

      expect(
        picked.state.player.inventory.some(
          /** 주운 물품이 원래 개체 ID로 가방에 들어왔는지 본다. */
          (i) => i.id === groundItem.item.id),
      ).toBe(true);

      // 기본 지급 치유 물약 사용
      const used = stepGame(
        picked.state,
        {
          type: 'use_item',
          itemId: 'starter-potion',
        },
        content,
      );
      expect(used.ok).toBe(true);
      if (!used.ok) return;
      expect(used.state.player.hp).toBeGreaterThan(15);

      // 무기/방어구 장착 테스트
      const swordState: GameState = {
        ...used.state,
        player: {
          ...used.state.player,
          inventory: [
            ...used.state.player.inventory,
            {
              id: 'test-sword',
              defId: 'iron_sword',
              name: '강철 검',
              kind: 'weapon',
              attackBonus: 4,
              description: '+4 ATK',
            },
            {
              id: 'test-armor',
              defId: 'chain_mail',
              name: '사슬 갑옷',
              kind: 'armor',
              defenseBonus: 3,
              description: '+3 DEF',
            },
          ],
        },
      };
      const eqW = stepGame(
        swordState,
        {
          type: 'equip_item',
          itemId: 'test-sword',
        },
        content,
      );
      expect(eqW.ok).toBe(true);
      if (!eqW.ok) return;
      expect(effectiveAttack(eqW.state.player)).toBe(
        eqW.state.player.attack +
          Math.floor(effectiveStats(eqW.state.player).str / 2) +
          4,
      );

      const eqA = stepGame(
        eqW.state,
        {
          type: 'equip_item',
          itemId: 'test-armor',
        },
        content,
      );
      expect(eqA.ok).toBe(true);
      if (!eqA.ok) return;
      expect(effectiveDefense(eqA.state.player, content)).toBe(
        eqA.state.player.defense + 3,
      );
    });

  it('적 처치 시 경험치를 획득하고 기준치 도달 시 레벨업한다',
    /** 처치 경험치가 성장 기준을 넘을 때 레벨과 관련 사건이 함께 바뀌는지 본다. */
    () => {
      const base = createNewRun('xp-test', content, 1);
      const floor = getCurrentFloorState(base);
      const enemy = floor.enemies[0]!;
      const readyToKill: GameState = {
        ...base,
        player: {
          ...base.player,
          pos: { x: enemy.pos.x - 1, y: enemy.pos.y },
          hp: 3,
          stamina: 0,
          mana: 0,
          xp: 25,
          nextLevelXp: 30,
        },
        floors: base.floors.map(/** 첫 층의 적을 처치와 경험치 지급 조건에 맞춰 교체한다. */ (f, idx) =>
          idx === 0
            ? {
                ...f,
                enemies: [{ ...enemy, hp: 1 }],
              }
            : f,
        ),
      };

      const res = stepGame(readyToKill, { type: 'move', dir: 'e' }, content);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.state.player.level).toBe(2);
      expect(res.state.player.maxHp).toBe(base.player.maxHp + 5);
      expect(res.state.player.hp).toBe(res.state.player.maxHp);
      expect(res.state.player.stamina).toBe(res.state.player.maxStamina);
      expect(res.state.player.mana).toBe(res.state.player.maxMana);
      expect(res.events.some(/** 레벨 수치 외에 상승 사건까지 기록됐는지 확인한다. */ (e) => e.type === 'leveled_up')).toBe(true);
    });

  it('다중 레벨업 시에도 모든 기본 자원을 최종 최대치로 회복한다',
    /** 한 번에 여러 레벨을 올린 뒤 자원 회복이 마지막 상한까지 이르는지 검사한다. */
    () => {
      const base = createNewRun('multi-xp-test', content, 1);
      const floor = getCurrentFloorState(base);
      const enemy = floor.enemies[0]!;
      const readyToMultiLevel: GameState = {
        ...base,
        player: {
          ...base.player,
          pos: { x: enemy.pos.x - 1, y: enemy.pos.y },
          hp: 2,
          stamina: 0,
          mana: 0,
          xp: 25,
          nextLevelXp: 30,
        },
        floors: base.floors.map(/** 첫 층에서 한 번의 처치로 여러 단계 성장하도록 적을 조정한다. */ (f, idx) =>
          idx === 0
            ? {
                ...f,
                enemies: [{ ...enemy, hp: 1, xpValue: 185 }],
              }
            : f,
        ),
      };

      const res = stepGame(readyToMultiLevel, { type: 'move', dir: 'e' }, content);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.state.player.level).toBe(4);
      expect(res.state.player.hp).toBe(res.state.player.maxHp);
      expect(res.state.player.stamina).toBe(res.state.player.maxStamina);
      expect(res.state.player.mana).toBe(res.state.player.maxMana);
    });

  it.each(['session', 'headless'] as const)('%s 자동 탐색은 현재 시야의 아이템을 획득한 뒤 이어간다',
    /** 가시 물품의 위치 조건을 달리해 자동 습득 뒤에도 탐색이 진행되는지 확인한다. */
    (entry) => {
      const seed = 'auto-pickup-seed';
      const initialState = createNewRun(seed, content, 1);
      const initialFloor = getCurrentFloorState(initialState);
      const groundItem = initialFloor.groundItems[0];
      if (!groundItem) throw new Error('The fixture floor needs a ground item');
      const safeState = autoExploreFixtureState(initialState);
      const initialSession = new GameSession(seed, content, 1);
      expect(initialSession.loadSave(JSON.stringify(safeState)).ok).toBe(true);
      const initialObservation = initialSession.observe();
      const itemTargets: { readonly pos: Coord; readonly pathLength: number }[] = [];
      for (let y = 0; y < initialObservation.mapHeight; y += 1) {
        for (let x = 0; x < initialObservation.mapWidth; x += 1) {
          const pos = { x, y };
          if (
            sameCoord(pos, initialObservation.player.pos) ||
            !initialObservation.visible[y]?.[x]
          ) {
            continue;
          }
          const path = findKnownPath(initialObservation, pos);
          if (path) itemTargets.push({ pos, pathLength: path.length });
        }
      }
      itemTargets.sort(
        /** 걸을 경로가 짧은 후보부터 정하고 동점이면 행과 열 순서로 고정한다. */
        (a, b) =>
          a.pathLength - b.pathLength ||
          a.pos.y - b.pos.y ||
          a.pos.x - b.pos.x,
      );
      const itemPos = itemTargets[0]?.pos;
      if (!itemPos) throw new Error('A visible reachable item tile is required');

      const autoPickupState = autoExploreFixtureState(initialState, [
        { ...groundItem, pos: itemPos },
      ]);
      const session = new GameSession(seed, content, 1);
      expect(session.loadSave(JSON.stringify(autoPickupState)).ok).toBe(true);
      const pathToItem = findKnownPath(session.observe(), itemPos);
      if (!pathToItem) throw new Error('The visible item tile must be reachable');

      const pickup: unknown = expect.objectContaining({ type: 'item_picked_up', itemId: groundItem.item.id });
      let observation: PlayerObservation;
      if (entry === 'headless') {
        const cursor = session.getEvents(0).nextCursor;
        expect(chooseActionForPolicy(session.observe(), 'exploration_focused', session)).toBe('auto_explore');
        observation = session.observe();
        expect(observation.turn - initialState.turn).toBeGreaterThan(pathToItem.length + 1);
        expect(session.getEvents(cursor).events).toContainEqual(pickup);
      } else {
        const result = session.autoExplore(10);
        observation = result.observation;
        expect(result.stepsTaken).toBeGreaterThan(pathToItem.length + 1);
        expect(result.events).toContainEqual(pickup);
      }
      expect(
        observation.player.inventory.some(
          /** 해당 바닥 물품이 가방으로 이동했는지 ID로 추적한다. */
          (item) => item.id === groundItem.item.id,
        ),
      ).toBe(true);
    });

  it('자동 탐색은 현재 시야 밖에 기억된 아이템으로 방향을 바꾸지 않는다',
    /** 시야 밖에 물품이 기억된 세션과 물품이 없는 세션의 탐색 결과를 비교한다. */
    () => {
      const seed = 'auto-remembered-item-seed';
      const initialState = createNewRun(seed, content, 1);
      const groundItem = getCurrentFloorState(initialState).groundItems[0];
      if (!groundItem) throw new Error('The fixture floor needs a ground item');
      const safeState = autoExploreFixtureState(initialState);
      const safeFloor = getCurrentFloorState(safeState);
      const explored = safeFloor.explored.map(
        /** 특정 칸 하나만 미탐색으로 남길 수 있도록 새 탐색 행을 만든다. */
        (row) => row.map(
          /** 검사할 탐색 경계를 정하기 전에 각 칸을 탐색 완료로 둔다. */
          () => true));
      let frontierPos: Coord | undefined;
      for (let y = 1; y < safeFloor.map.height - 1 && !frontierPos; y += 1) {
        for (let x = 1; x < safeFloor.map.width - 1 && !frontierPos; x += 1) {
          if (initialState.visible[y]?.[x]) continue;
          let hasOtherWalkableNeighbor = false;
          for (let dy = -1; dy <= 1 && !hasOtherWalkableNeighbor; dy += 1) {
            for (let dx = -1; dx <= 1 && !hasOtherWalkableNeighbor; dx += 1) {
              if (dx === 0 && dy === 0) continue;
              const neighbor = { x: x + dx, y: y + dy };
              if (sameCoord(neighbor, initialState.player.pos)) continue;
              const tile = safeFloor.map.tiles[neighbor.y]?.[neighbor.x];
              hasOtherWalkableNeighbor = Boolean(
                tile &&
                  tile !== 'wall' &&
                  tile !== 'fire_trap' &&
                  tile !== 'poison_cloud' &&
                  tile !== 'spike_trap',
              );
            }
          }
          if (hasOtherWalkableNeighbor) frontierPos = { x, y };
        }
      }
      if (!frontierPos) throw new Error('A safe unexplored frontier is required');
      const frontierRow = explored[frontierPos.y];
      if (!frontierRow) throw new Error('The frontier must be within the map');
      frontierRow[frontierPos.x] = false;
      const rememberedBaseState: GameState = {
        ...safeState,
        floors: safeState.floors.map(/** 대조군의 현재 층에만 의도한 탐색 경계를 적용한다. */ (floor, index) =>
          index === initialState.currentFloor - 1 ? { ...floor, explored } : floor,
        ),
      };
      const baselineSession = new GameSession(seed, content, 1);
      expect(
        baselineSession.loadSave(JSON.stringify(rememberedBaseState)).ok,
      ).toBe(true);
      const initialObservation = baselineSession.observe();
      const baselineStep = baselineSession.stepAutoAction(
        baselineSession.createAutoCursor({ kind: 'auto_explore', maxSteps: 10 }),
      );
      expect(baselineStep.done).toBe(false);
      if (baselineStep.done) return;

      const rememberedTargets: { readonly pos: Coord; readonly pathLength: number }[] = [];
      for (let y = 0; y < initialObservation.mapHeight; y += 1) {
        for (let x = 0; x < initialObservation.mapWidth; x += 1) {
          const pos = { x, y };
          if (
            sameCoord(pos, initialObservation.player.pos) ||
            initialObservation.visible[y]?.[x] ||
            initialObservation.tiles[y]?.[x] === 'unknown'
          ) {
            continue;
          }
          const path = findKnownPath(initialObservation, pos);
          const firstStep = path?.[0];
          if (
            path &&
            path.length > 0 &&
            firstStep &&
            !sameCoord(firstStep, baselineStep.observation.player.pos)
          ) {
            rememberedTargets.push({ pos, pathLength: path.length });
          }
        }
      }
      rememberedTargets.sort(
        /** 경로 길이와 좌표로 시야 밖 물품을 놓을 후보를 결정한다. */
        (a, b) =>
          a.pathLength - b.pathLength ||
          a.pos.y - b.pos.y ||
          a.pos.x - b.pos.x,
      );
      const rememberedPos = rememberedTargets[0]?.pos;
      if (!rememberedPos) throw new Error('A reachable remembered tile is required');

      const rememberedState: GameState = {
        ...rememberedBaseState,
        floors: rememberedBaseState.floors.map(
          /** 기존 탐색 상태를 그대로 두고 현재 층에 기억될 물품 한 개를 넣는다. */
          (floor, index) =>
            index === initialState.currentFloor - 1
              ? { ...floor, groundItems: [{ ...groundItem, pos: rememberedPos }] }
              : floor,
        ),
      };
      const session = new GameSession(seed, content, 1);
      expect(session.loadSave(JSON.stringify(rememberedState)).ok).toBe(true);
      const rememberedObservation = session.observe();
      expect(
        rememberedObservation.visibleGroundItems.some(/** 실행 전 해당 좌표에 물품이 기억된 조건을 확인한다. */ (item) =>
          sameCoord(item.pos, rememberedPos),
        ),
      ).toBe(true);
      expect(rememberedObservation.visible[rememberedPos.y]?.[rememberedPos.x]).toBe(
        false,
      );

      const result = session.stepAutoAction(
        session.createAutoCursor({ kind: 'auto_explore', maxSteps: 10 }),
      );
      expect(result.observation.player.pos).toEqual(
        baselineStep.observation.player.pos,
      );
      expect(result.events).not.toContainEqual(
        expect.objectContaining({ type: 'item_picked_up' }),
      );
    });

  it('가방이 가득 차면 아이템을 제외하고 탐색을 이어간다',
    /** 소지 한도에 이르면 자동 탐색이 물품 때문에 멈추지 않고 계속되는지 확인한다. */
    () => {
      const seed = 'auto-pickup-full-inventory-seed';
      const initialState = createNewRun(seed, content, 1);
      const groundItem = getCurrentFloorState(initialState).groundItems[0];
      if (!groundItem) throw new Error('The fixture floor needs a ground item');
      const inventory = Array.from(
        { length: MAX_INVENTORY_SIZE },
        /** 서로 다른 개체 ID로 가방을 한도까지 채운다. */
        (_, index) => ({ ...groundItem.item, id: `full-inventory-${index}` }),
      );
      const fullInventoryState = autoExploreFixtureState(
        {
          ...initialState,
          player: { ...initialState.player, inventory },
        },
        [{ ...groundItem, pos: initialState.player.pos }],
      );
      const session = new GameSession(seed, content, 1);
      expect(session.loadSave(JSON.stringify(fullInventoryState)).ok).toBe(true);

      const result = session.autoExplore(1);
      expect(result.stepsTaken).toBe(1);
      expect(result.stoppedReason).toBe('step_limit');
      expect(result.observation.turn).toBe(initialState.turn + 1);
      expect(result.events).not.toContainEqual(
        expect.objectContaining({ type: 'item_picked_up' }),
      );
      expect(
        getCurrentFloorState(session.exportState()).groundItems.some(
          /** 가방이 꽉 차서 줍지 못한 물품이 바닥에 그대로 남았는지 본다. */
          (item) => item.item.id === groundItem.item.id,
        ),
      ).toBe(true);
    });

  it('안전 자동 탐색은 위협 발견 시 중단하고, 안전 휴식은 회복 완료 시 중단한다',
    /** 탐색은 위협 발견에서, 휴식은 자원 회복 완료에서 멈추는지 구분한다. */
    () => {
      const session = new GameSession('auto-explore-seed', content, 2);
      const exploreRes = session.autoExplore(80);
      expect(exploreRes.stepsTaken).toBeGreaterThanOrEqual(0);
      expect([
        'new_threat_spotted',
        'encounter_spotted',
        'fully_explored',
        'took_damage',
      ]).toContain(exploreRes.stoppedReason);

      // 위협이 없는 상태에서 휴식 테스트
      const safeSession = new GameSession('rest-seed', content, 1);
      const st = safeSession.exportState();
      const injuredNoEnemies: GameState = {
        ...st,
        player: { ...st.player, hp: 20, maxHp: 28 },
        floors: st.floors.map(/** 휴식 완료만 확인하도록 첫 층의 위협을 제거한다. */ (f, i) => (i === 0 ? { ...f, enemies: [] } : f)),
      };
      const restSession = new GameSession('rest-seed', content, 1);
      restSession.loadSave(JSON.stringify(injuredNoEnemies));
      const restRes = restSession.rest(20);
      expect(restRes.stoppedReason).toBe('healed_full');
      expect(restRes.observation.player.hp).toBe(28);
    });

  it('실제 피해 후 회복으로 HP 순변화가 0 이상이어도 자동 이동이 중단되고, 위협 시 원거리 자동 이동은 시작되지 않는다',
    /** 자동 이동 시작 전의 가시 위협과 도중 회복으로 상쇄된 피해가 모두 진행을 막는지 검증한다. */
    () => {
      const base = createNewRun('safety-test', content, 1);
      const floor = getCurrentFloorState(base);
      // 방 안에서 이동 가능한 인접 2칸 찾기 (x, y) -> (x+1, y)
      let startPos: Coord | null = null;
      for (let y = 1; y < floor.map.height - 1 && !startPos; y += 1) {
        for (let x = 1; x < floor.map.width - 3 && !startPos; x += 1) {
          const t0 = floor.map.tiles[y]?.[x];
          const t1 = floor.map.tiles[y]?.[x + 1];
          const t2 = floor.map.tiles[y]?.[x + 2];
          if (t0 === 'floor' && t1 === 'floor' && t2 === 'floor') {
            startPos = { x, y };
          }
        }
      }
      expect(startPos).not.toBeNull();
      if (!startPos) return;

      // 1) 이미 보이는 적이 있으면 원거리(거리 > 1) stepTowards는 시작하지 않는다
      const enemy = floor.enemies[0]!;
      const enemyVisibleState: GameState = {
        ...base,
        player: { ...base.player, pos: startPos },
        floors: base.floors.map(/** 첫 층에 실제 위협을 배치해 시작 단계의 거부를 유도한다. */ (f, idx) =>
          idx === 0
            ? {
                ...f,
                enemies: [{ ...enemy, pos: { x: startPos!.x + 1, y: startPos!.y }, hp: 10 }],
              }
            : f,
        ),
      };
      const threatSession = new GameSession('safety-test', content, 1);
      threatSession.loadSave(JSON.stringify(enemyVisibleState));
      // loadSave 이후 현재 위치 기준 FOV를 갱신하기 위해 1턴 대기 (적은 인접하지 않게 거리 2에 두거나 대기)
      // 더 단순하게: 플레이어가 1턴 이동하여 FOV를 갱신하게 하는 대신 wait 1회 후 적이 시야 내에 있는지 확인
      threatSession.act({ type: 'wait' });
      const rangedStop = threatSession.stepTowards({
        x: startPos.x + 2,
        y: startPos.y,
      });
      expect(rangedStop.stepsTaken).toBe(0);
      expect(rangedStop.stoppedReason).toBe('new_threat_spotted');

      // 명시적인 인접(거리 1) stepTowards는 허용된다
      const adjAllowed = threatSession.stepTowards({
        x: startPos.x + 1,
        y: startPos.y,
      });
      expect(adjAllowed.stepsTaken).toBe(1);

      // 2) 알려진 함정은 자동 경로가 우회하고, 피해 발생 시 took_damage로 중단한다
      const trapOffsetState: GameState = {
        ...base,
        player: {
          ...base.player,
          pos: startPos,
          hp: 10,
        },
        floors: base.floors.map(/** 별도 장면의 첫 층에만 이동 도중 피해를 줄 지형을 심는다. */ (f, idx) =>
          idx === 0
            ? {
                ...f,
                map: {
                  ...f.map,
                  tiles: f.map.tiles.map(/** 시작 위치와 같은 행에서만 목적지를 수정한다. */ (row, ry) =>
                    ry === startPos!.y
                      ? row.map(/** 첫 이동으로 밟는 동쪽 한 칸에 가시 함정을 놓는다. */ (cell, rx) =>
                          rx === startPos!.x + 1 ? 'spike_trap' : cell,
                        )
                      : row,
                  ),
                },
                enemies: [],
              }
            : f,
        ),
      };
      const trapSession = new GameSession('safety-test', content, 1);
      trapSession.loadSave(JSON.stringify(trapOffsetState));
      trapSession.act({ type: 'wait' });
      const trapRes = trapSession.stepTowards({
        x: startPos.x + 2,
        y: startPos.y,
      });
      expect(trapRes.stoppedReason).toBe('arrived');
      expect(trapRes.observation.player.hp).toBe(10);

      // 3) 실제 피해 발생 시 (예: 독 상태이상 피해) 자동 행동이 took_damage로 중단한다
      const poisonedState: GameState = {
        ...trapOffsetState,
        player: {
          ...trapOffsetState.player,
          hp: 8,
          statuses: [{ statusId: 'poisoned', remainingTurns: 2 }],
        },
      };
      const poisonSession = new GameSession('poison-safety-test', content, 1);
      poisonSession.loadSave(JSON.stringify(poisonedState));
      const restRes = poisonSession.rest(5);
      expect(restRes.stepsTaken).toBe(1);
      expect(restRes.stoppedReason).toBe('took_damage');
    });

  it('didPlayerTakeDamage는 0 피해는 무시하고 회복으로 상쇄된 실제 피해는 감지한다',
    /** 피해 사건의 양수 여부를 기준으로 0 피해와 회복에 가려진 실제 피해를 구분한다. */
    async () => {
      const { didPlayerTakeDamage } = await import('../src/application/session.ts');
      expect(
        didPlayerTakeDamage([
          {
            type: 'attacked',
            attackerId: 'orc-1',
            attackerName: '오크',
            targetId: 'player',
            targetName: '전사',
            damage: 0,
            targetHpAfter: 20,
          },
        ]),
      ).toBe(false);
      expect(
        didPlayerTakeDamage([
          {
            type: 'terrain_triggered',
            actorId: 'player',
            actorName: '전사',
            terrain: 'spike_trap',
            damage: 4,
          },
          {
            type: 'leveled_up',
            newLevel: 2,
            maxHpBonus: 5,
            attackBonus: 1,
          },
        ]),
      ).toBe(true);
      expect(
        didPlayerTakeDamage([
          {
            type: 'status_ticked',
            targetId: 'player',
            targetName: '전사',
            statusId: 'poisoned',
            damage: 2,
          },
        ]),
      ).toBe(true);
    });

  it('저장 및 복원 라운드트립 후 동일한 액션 실행 시 결정적 결과가 일치한다',
    /** 저장본을 새 세션에서 이어서 같은 명령을 주고 원래 세션의 결과와 비교한다. */
    () => {
      const s1 = new GameSession('save-roundtrip', content, 3);
      s1.act({ type: 'wait' });
      s1.act({ type: 'move', dir: 'e' });

      const saved = s1.exportSave();
      const s2 = new GameSession('other-seed', content, 3);
      const loaded = s2.loadSave(saved);
      expect(loaded.ok).toBe(true);

      const r1 = s1.act({ type: 'wait' });
      const r2 = s2.act({ type: 'wait' });
      expect(r1).toEqual(r2);
      expect(s1.exportState()).toEqual(s2.exportState());

      // 호환되지 않는 스키마 버전 거부
      const badLoad = deserializeSave(JSON.stringify({ ...s1.exportState(), schemaVersion: 999 }));
      expect(badLoad.ok).toBe(false);
    });

  it.each([
    ['필드가 없는 이벤트', { eventLog: [{ type: 'moved', actorId: 'player' }] }],
    ['알 수 없는 이벤트', { eventLog: [{ type: 'missing_event' }] }],
    ['높이가 다른 가시 그리드', { visible: [] }],
  ])('손상된 저장을 거부하고 현재 런을 보존한다 (%s)',
    /** 형식이 깨진 저장을 불러온 뒤 현재 세션이 바뀌지 않았는지 확인한다. */
    (_label, change) => {
      const session = new GameSession('invalid-save-boundary', content, 1);
      const savedState = session.exportState();
      expect(session.loadSave(JSON.stringify({ ...savedState, ...change })).ok).toBe(false);
      expect(session.exportState()).toEqual(savedState);
    });

  it('지도 및 탐색 행의 너비를 저장 층 치수로 검증한다',
    /** 행 수는 맞고 폭만 잘못된 지도와 탐색 정보를 각각 거부하는지 본다. */
    () => {
      const base = createNewRun('invalid-grid-width', content, 1);
      const floor = getCurrentFloorState(base);
      for (const floors of [
        [{ ...floor, map: { ...floor.map, tiles: floor.map.tiles.map(
          /** 지도 행은 유지하되 각 행의 타일을 모두 제거한다. */
          () => []) } }],
        [{ ...floor, explored: floor.explored.map(/** 지도는 그대로 두고 탐색 행의 폭만 0으로 만든다. */ () => []) }],
      ]) {
        expect(deserializeSave(JSON.stringify({ ...base, floors })).ok).toBe(false);
      }
    });

  it('stepAutoAction과 배치 autoExplore의 결정성·이벤트·종료 사유가 일치한다',
    /** 자동 탐색을 한 단계씩 실행한 기록과 일괄 실행의 사건·중단 원인·상태를 비교한다. */
    () => {
      const s1 = new GameSession('auto-step-parity', content, 2);
      const batch = s1.autoExplore(20);

      const s2 = new GameSession('auto-step-parity', content, 2);
      let cursor = s2.createAutoCursor({ kind: 'auto_explore', maxSteps: 20 });
      const collected = [];
      let finalStopped: string | null = null;
      let finalSteps = 0;
      while (true) {
        const step = s2.stepAutoAction(cursor);
        collected.push(...step.events);
        if (step.done) {
          finalStopped = step.stoppedReason;
          finalSteps = step.stepsTaken;
          break;
        }
        cursor = step.cursor;
      }

      expect(finalStopped).toBe(batch.stoppedReason);
      expect(finalSteps).toBe(batch.stepsTaken);
      expect(collected).toEqual(batch.events);
      expect(s2.exportState()).toEqual(s1.exportState());
    });
});
