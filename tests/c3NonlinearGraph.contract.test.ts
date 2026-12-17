import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { GameSession } from '../src/application/session.ts';
import { buildContentPack, ContentValidationError } from '../src/content/schema.ts';
import { buildRunRecord } from '../src/engine/records.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';

/** 공간 그래프를 바꿔 조립할 원본 팩의 YAML을 읽는다. */
function loadBaseRaw() {
  const here = dirname(fileURLToPath(import.meta.url));
  const baseDir = resolve(here, '../content/base');
  return {
    statusesYaml: readFileSync(resolve(baseDir, 'statuses.yaml'), 'utf8'),
    skillsYaml: readFileSync(resolve(baseDir, 'skills.yaml'), 'utf8'),
    enemiesYaml: readFileSync(resolve(baseDir, 'enemies.yaml'), 'utf8'),
    itemsYaml: readFileSync(resolve(baseDir, 'items.yaml'), 'utf8'),
    scenariosYaml: readFileSync(resolve(baseDir, 'scenarios.yaml'), 'utf8'),
    classesYaml: readFileSync(resolve(baseDir, 'classes.yaml'), 'utf8'),
  };
}

describe('코어 C3: 비선형 공간 연결·진행 조건·저장 및 기록 계약 (#77)',
  /** 출구 도달 조건과 성채의 진행 단계, 선형 저장 호환을 묶어 확인한다. */
  () => {
    it('출구 노드에 도달할 수 없는 그래프(인장 부족 관문)를 검증 오류로 거부한다',
      /** 획득할 수 있는 인장 수보다 많은 인장을 요구하는 길을 거부한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: unknown[];
          encounters: unknown[];
        };
        expect(/** 출구를 열 방법이 없는 그래프를 콘텐츠 검증에 넘긴다. */ () =>
          buildContentPack({
            ...raw,
            scenariosYaml: stringify({
              ...doc,
              scenarios: [
                ...doc.scenarios,
                {
                  id: 'bad_graph',
                  name: '도달 불가 그래프',
                  description: '인장 2개 필요하지만 1개만 존재',
                  totalFloors: 3,
                  relicRequired: false,
                  relicFloor: 3,
                  relicName: '인장',
                  encounterIds: [],
                  graph: {
                    startNodeId: 'hub',
                    nodes: [
                      { id: 'hub', name: '거점', isHub: true, depthLevel: 1 },
                      {
                        id: 'c1',
                        name: '성채 1',
                        depthLevel: 1,
                        bossEnemyId: 'crypt_guardian',
                        grantsSealId: 'seal_1',
                      },
                      { id: 'exit', name: '출구', depthLevel: 2, isExit: true },
                    ],
                    edges: [
                      { id: 'e1', fromNodeId: 'hub', toNodeId: 'c1', label: '성채 1' },
                      {
                        id: 'e2',
                        fromNodeId: 'hub',
                        toNodeId: 'exit',
                        label: '출구',
                        requiredSealCount: 2,
                      },
                    ],
                  },
                },
              ],
            }),
          }),
        ).toThrow(ContentValidationError);
      });

    it('7중 4인장 그래프·성채 진입 단계 확정·일방향 확인·재방문 상태 보존 및 저장/복원이 동작한다',
      /** 봉인과 일방 통행을 구분하고 성채 두 곳의 장비 단계와 승리 기록을 대조한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: Array<Record<string, unknown>>;
          encounters: unknown[];
        };

        const citadelNodes = Array.from({ length: 7 }, /** 진입 순서와 독립적인 성채 일곱 곳을 정의한다. */ (_, i) => ({
          id: `citadel_${i + 1}`,
          name: `성채 ${i + 1}`,
          biome: 'crypt',
          depthLevel: 2,
          mapWidth: 28,
          mapHeight: 20,
          targetRooms: 6,
          enemyBudget: 4,
          enemyPool: ['goblin'],
          bossEnemyId: 'crypt_guardian',
          gateSealedUntilBossDefeated: true,
          grantsSealId: `seal_${i + 1}`,
          citadelId: `citadel_${i + 1}`,
          themeHint: `테마 ${i + 1}`,
          riskHint: '군주 수호',
          rewardHint: `인장 ${i + 1}`,
        }));

        const citadelEdges = citadelNodes.map(/** 거점에서 각 성채로 갈 포탈을 하나씩 만든다. */ (n, i) => ({
          id: `to_c${i + 1}`,
          fromNodeId: 'hub',
          toNodeId: n.id,
          label: `${n.name} 진입`,
          bidirectional: true,
        }));

        const sevenTestScenario = {
          id: 'c3_seven_test',
          name: 'C3 7성채 검증',
          description: '7중 4인장 그래프 테스트',
          totalFloors: 10,
          relicRequired: false,
          relicFloor: 10,
          relicName: '마왕의 왕관',
          requiredSealsForVictory: 4,
          encounterIds: [],
          graph: {
            startNodeId: 'hub',
            nodes: [
              {
                id: 'hub',
                name: '결사대 거점',
                biome: 'crypt',
                depthLevel: 1,
                mapWidth: 28,
                mapHeight: 20,
                targetRooms: 5,
                isHub: true,
                placeShop: true,
              },
              ...citadelNodes,
              {
                id: 'oneway_vault',
                name: '일방향 전초지',
                biome: 'crypt',
                depthLevel: 2,
                mapWidth: 24,
                mapHeight: 18,
                targetRooms: 4,
                enemyBudget: 2,
                enemyPool: ['goblin'],
              },
              {
                id: 'demon_throne',
                name: '마왕의 성',
                biome: 'obsidian_sanctum',
                depthLevel: 5,
                mapWidth: 28,
                mapHeight: 20,
                targetRooms: 6,
                enemyBudget: 4,
                enemyPool: ['goblin'],
                isExit: true,
              },
            ],
            edges: [
              ...citadelEdges,
              {
                id: 'to_oneway',
                fromNodeId: 'hub',
                toNodeId: 'oneway_vault',
                label: '돌아올 수 없는 전초지',
                bidirectional: false,
                oneWayWarning: '돌아갈 수 없습니다.',
              },
              {
                id: 'to_demon',
                fromNodeId: 'hub',
                toNodeId: 'demon_throne',
                label: '마왕의 성 (인장 4개 필요)',
                bidirectional: true,
                requiredSealCount: 4,
              },
            ],
          },
        };

        const pack = buildContentPack({
          ...raw,
          scenariosYaml: stringify({
            version: doc.version,
            scenarios: [...doc.scenarios, sevenTestScenario],
            encounters: doc.encounters,
          }),
        });

        const session = new GameSession('c3-seed-1', pack, undefined, 'c3_seven_test', 'warrior');
        const obs0 = session.observe();
        expect(obs0.isHub).toBe(true);
        expect(obs0.currentNodeId).toBe('hub');
        expect(obs0.visiblePortals.length).toBe(9);

        // 1. 인장 4개 미만이면 마왕의 성 관문 거부
        const demonPortal = obs0.visiblePortals.find(/** 인장 없이 시도할 왕좌행 관문을 고른다. */ (p) => p.targetNodeId === 'demon_throne')!;
        const blockedGate = session.act({ type: 'travel_portal', portalId: demonPortal.id });
        expect(blockedGate.ok).toBe(false);
        if (!blockedGate.ok) {
          expect(blockedGate.reason).toBe('gate_sealed');
        }

        // 2. 일방향 포탈은 confirmOneWay 없이 거부됨
        const oneWayPortal = obs0.visiblePortals.find(/** 확인 생략 시 차단할 금고행 포탈을 찾는다. */ (p) => p.targetNodeId === 'oneway_vault')!;
        const needConfirm = session.act({ type: 'travel_portal', portalId: oneWayPortal.id });
        expect(needConfirm.ok).toBe(false);
        if (!needConfirm.ok) {
          expect(needConfirm.reason).toBe('confirmation_required');
        }

        // 3. 성채 1 진입 -> citadelStages['citadel_1'] === 1 확정
        const c1Portal = obs0.visiblePortals.find(/** 세션에서 실제 이동을 요청할 첫 성채를 고른다. */ (p) => p.targetNodeId === 'citadel_1')!;
        const enterC1 = session.act({ type: 'travel_portal', portalId: c1Portal.id });
        expect(enterC1.ok).toBe(true);
        if (!enterC1.ok) throw new Error(enterC1.message);
        expect(enterC1.observation.currentNodeId).toBe('citadel_1');

        // 거점 귀환 후 인장 1개 획득 시 성채 2 진입 -> 단계 2 확정, 성채 1 재진입 시 단계 1 유지
        const state1 = createNewRun('c3-seed-2', pack, undefined, 'c3_seven_test', 'warrior');
        const pC1 = state1.floors[0]!.portals!.find(/** 단계 확정 전 상태에서 첫 성채행 포탈을 찾는다. */ (p) => p.targetNodeId === 'citadel_1')!;
        const sC1 = stepGame(state1, { type: 'travel_portal', portalId: pC1.id }, pack);
        expect(sC1.ok).toBe(true);
        if (!sC1.ok) throw new Error(sC1.message);
        expect(sC1.state.citadelStages?.citadel_1).toBe(1);
        expect(sC1.state.floors[1]!.depth).toBe(2);
        expect(sC1.state.floors[1]!.equipmentStage).toBe(1);
        for (const groundItem of sC1.state.floors[1]!.groundItems) {
          const item = pack.items.get(groundItem.item.defId)!;
          expect(item.isUnique).not.toBe(true);
          expect(item.minDepth).toBeLessThanOrEqual(1);
        }

        const citadelFloor = sC1.state.floors[1]!;
        const adjacent = [
          { x: sC1.state.player.pos.x, y: sC1.state.player.pos.y - 1 },
          { x: sC1.state.player.pos.x + 1, y: sC1.state.player.pos.y },
          { x: sC1.state.player.pos.x, y: sC1.state.player.pos.y + 1 },
          { x: sC1.state.player.pos.x - 1, y: sC1.state.player.pos.y },
        ].find(/** 예전 저장의 정예 적을 놓을 인접 칸을 찾는다. */ (pos) => citadelFloor.map.tiles[pos.y]?.[pos.x] === 'floor');
        expect(adjacent).toBeDefined();
        if (!adjacent) return;
        const legacyElite = {
          ...citadelFloor.enemies[0]!,
          id: 'legacy-citadel-elite',
          pos: adjacent,
          hp: 1,
          maxHp: 1,
          level: 1,
          isBoss: false,
          tier: 'elite' as const,
          eliteTrait: 'berserk' as const,
        };
        const oldSaveState = {
          ...sC1.state,
          floors: sC1.state.floors.map(/** 첫 성채의 장비 단계를 지우고 정예 적을 배치한다. */ (floor, index) =>
            index === 1
              ? { ...floor, equipmentStage: undefined, enemies: [legacyElite] }
              : floor,
          ),
        };
        const restoredOldSave = deserializeSave(serializeSave(oldSaveState));
        expect(restoredOldSave.ok).toBe(true);
        if (!restoredOldSave.ok) throw new Error(restoredOldSave.message);
        expect(restoredOldSave.state.floors[1]!.equipmentStage).toBeUndefined();
        const legacyDrop = stepGame(
          restoredOldSave.state,
          { type: 'use_skill', skillId: 'cleave_strike', target: adjacent },
          pack,
        );
        expect(legacyDrop.ok).toBe(true);
        if (!legacyDrop.ok) throw new Error(legacyDrop.message);
        const droppedItem = legacyDrop.state.floors[1]!.groundItems.find(
          /** 복원 후 정예 적이 떨어뜨린 아이템을 찾는다. */
          (groundItem) => groundItem.item.id === 'elite-drop-legacy-citadel-elite',
        )?.item;
        expect(droppedItem).toBeDefined();
        expect(pack.items.get(droppedItem!.defId)?.minDepth).toBeLessThanOrEqual(1);

        // 성채 1에 인장 1개 보유 상태로 성채 2 진입 시뮬레이션
        const backPortal = sC1.state.floors[1]!.portals!.find(/** 인장 획득 뒤 돌아갈 거점행 포탈을 고른다. */ (p) => p.targetNodeId === 'hub')!;
        const withSeal1 = {
          ...sC1.state,
          collectedSeals: ['seal_1'],
          player: { ...sC1.state.player, pos: { ...backPortal.pos } },
          floors: sC1.state.floors.map(/** 첫 성채만 관문이 열린 상태로 둔다. */ (f, idx) =>
            idx === 1 ? { ...f, gateBossId: undefined } : f,
          ),
        };
        const backHub = stepGame(withSeal1, { type: 'travel_portal', portalId: backPortal.id }, pack);
        expect(backHub.ok).toBe(true);
        if (!backHub.ok) throw new Error(backHub.message);
        expect(backHub.state.currentFloor).toBe(1);

        const pC2 = backHub.state.floors[0]!.portals!.find(/** 두 번째 장비 단계를 확인할 성채로 향한다. */ (p) => p.targetNodeId === 'citadel_2')!;
        const sC2 = stepGame(backHub.state, { type: 'travel_portal', portalId: pC2.id }, pack);
        expect(sC2.ok).toBe(true);
        if (!sC2.ok) throw new Error(sC2.message);
        expect(sC2.state.citadelStages?.citadel_2).toBe(2);
        expect(sC2.state.citadelStages?.citadel_1).toBe(1);
        expect(sC2.state.floors[2]!.depth).toBe(2);
        expect(sC2.state.floors[2]!.equipmentStage).toBe(2);

        // 저장/복원 정합성 확인
        const saved = serializeSave(sC2.state);
        const loaded = deserializeSave(saved);
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) throw new Error(loaded.message);
        expect(loaded.state.citadelStages).toEqual({ citadel_1: 1, citadel_2: 2 });
        expect(loaded.state.collectedSeals).toEqual(['seal_1']);
        expect(loaded.state.floors[1]!.equipmentStage).toBe(1);
        expect(loaded.state.floors[2]!.equipmentStage).toBe(2);

        // 기록(RunRecord) 생성 확인
        const victoryState = {
          ...loaded.state,
          status: 'victory' as const,
          collectedSeals: ['seal_1', 'seal_2', 'seal_3', 'seal_4'],
        };
        const rec = buildRunRecord(victoryState, pack, '2026-12-09T00:00:00Z');
        expect(rec?.collectedSealsCount).toBe(4);
        expect(rec?.conquestTier).toBe('normal');
      });

    it('기존 v6 선형 저장 데이터(C3 필드 없음)가 하위 호환으로 복원된다',
      /** 인장·성채 단계·방문 기록을 생략해도 선형 저장을 불러올 수 있어야 한다. */
      () => {
        const raw = loadBaseRaw();
        const pack = buildContentPack(raw);
        const linear = createNewRun('c3-legacy-v6', pack, undefined, 'crypt_relic', 'warrior');
        const parsed = JSON.parse(serializeSave(linear)) as Record<string, unknown>;
        delete parsed.collectedSeals;
        delete parsed.citadelStages;
        delete parsed.visitedNodeIds;
        const loaded = deserializeSave(JSON.stringify(parsed));
        expect(loaded.ok).toBe(true);
      });
  });
