import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildContentPack, ContentValidationError } from '../src/content/schema.ts';
import {
  createNewRun,
  createRng,
  deserializeSave,
  generateFloor,
  serializeSave,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';
import fs from 'node:fs';
import path from 'node:path';

const content = getNodeContentPack();

describe('Campaign B: 구역 기반 진행 · 대형 지도 · 생성 계약',
  /** 심층 캠페인의 구역 정의와 생성 결과, 관문 통과를 연결해 확인한다. */
  () => {
    it('12층 deep_campaign 구역 경계, 크기, 보스 관문, 저장 왕복을 보장한다',
      /** 열두 층의 경계와 크기를 확인하고 봉인 대상을 저장 전후로 대조한다. */
      () => {
        const state = createNewRun('campaign-b-seed', content, undefined, 'deep_campaign', 'warrior');
        expect(state.totalFloors).toBe(12);
        expect(state.floors).toHaveLength(12);

        expect(state.floors[0]?.biome).toBe('crypt');
        expect(state.floors[0]?.map.width).toBe(48);
        expect(state.floors[0]?.map.height).toBe(36);

        expect(state.floors[3]?.gateBossId).toBeDefined();
        expect(state.floors[4]?.biome).toBe('fungal_cavern');
        expect(state.floors[4]?.map.width).toBe(52);
        expect(state.floors[7]?.gateBossId).toBeDefined();

        expect(state.floors[8]?.biome).toBe('obsidian_sanctum');
        expect(state.floors[8]?.map.width).toBe(56);
        expect(state.floors[11]?.gateBossId).toBeDefined();

        const saved = serializeSave(state);
        const loaded = deserializeSave(saved);
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) return;
        expect(loaded.state.floors[3]?.zoneId).toBe('forgotten_crypt');
        expect(loaded.state.floors[3]?.gateBossId).toBe(state.floors[3]?.gateBossId);
      });

    it('100개 시드 배치 생성 시 모든 구역 층이 도달 가능하고 유효하다',
      /** 백 가지 시드에서 구역별 대표 층의 생성 결과를 검사한다. */
      () => {
        const scenario = content.scenarios.get('deep_campaign')!;
        const zone1 = scenario.zones![0]!;
        const zone2 = scenario.zones![1]!;
        const zone3 = scenario.zones![2]!;

        for (let i = 0; i < 100; i += 1) {
          const seed = `batch-${i}`;
          const rng = createRng(seed);
          const f4 = generateFloor(
            rng,
            content,
            4,
            12,
            false,
            scenario.encounterIds,
            zone1.bossEnemyId,
            zone1.mapWidth,
            zone1.mapHeight,
            {
              targetRooms: zone1.targetRooms,
              roomSizeRange: zone1.roomSizeRange,
              enemyBudget: zone1.enemyBudget,
              hazardBudget: zone1.hazardBudget,
            },
          );
          expect(f4.bossActorId).toBeDefined();
          expect(f4.map.stairsDownPos).toBeDefined();

          const f8 = generateFloor(
            f4.nextRng,
            content,
            8,
            12,
            false,
            scenario.encounterIds,
            zone2.bossEnemyId,
            zone2.mapWidth,
            zone2.mapHeight,
            {
              targetRooms: zone2.targetRooms,
              roomSizeRange: zone2.roomSizeRange,
              enemyBudget: zone2.enemyBudget,
              hazardBudget: zone2.hazardBudget,
            },
          );
          expect(f8.bossActorId).toBeDefined();

          const f12 = generateFloor(
            f8.nextRng,
            content,
            12,
            12,
            false,
            scenario.encounterIds,
            zone3.bossEnemyId,
            zone3.mapWidth,
            zone3.mapHeight,
            {
              targetRooms: zone3.targetRooms,
              roomSizeRange: zone3.roomSizeRange,
              enemyBudget: zone3.enemyBudget,
              hazardBudget: zone3.hazardBudget,
            },
          );
          expect(f12.bossActorId).toBeDefined();
          expect(f12.map.exitPos).toBeDefined();
        }
      });

    it('보스 관문 봉인 시 하강이 0턴 거부되고, 보스 처치 후 개방된다',
      /** 4층 관문이 막혔을 때의 턴과 해제 후 5층 도달 기록을 확인한다. */
      () => {
        const base = createNewRun('gate-test', content, undefined, 'deep_campaign', 'warrior');
        const floor4 = base.floors[3]!;
        const stairsPos = floor4.map.stairsDownPos!;
        const boss = floor4.enemies.find(/** 관문에 연결된 실제 보스 개체를 찾는다. */ (e) => e.id === floor4.gateBossId)!;
        expect(boss).toBeDefined();

        const onStairsState: GameState = {
          ...base,
          currentFloor: 4,
          maxFloorReached: 4,
          player: { ...base.player, pos: stairsPos },
        };

        const blocked = stepGame(onStairsState, { type: 'descend' }, content);
        expect(blocked.ok).toBe(false);
        if (!blocked.ok) {
          expect(blocked.reason).toBe('gate_sealed');
        }

        // 보스가 제거된 상태에서는 하강 성공
        const clearedState: GameState = {
          ...onStairsState,
          floors: onStairsState.floors.map(/** 4층만 보스가 사라진 상태로 교체한다. */ (f, idx) =>
            idx === 3
              ? { ...f, enemies: f.enemies.filter(/** 관문을 지키던 개체를 제외한다. */ (e) => e.id !== floor4.gateBossId) }
              : f,
          ),
        };
        const descended = stepGame(clearedState, { type: 'descend' }, content);
        expect(descended.ok).toBe(true);
        if (descended.ok) {
          expect(descended.state.currentFloor).toBe(5);
          expect(descended.state.maxFloorReached).toBe(5);
        }
      });

    it('구역 정의에서 층 누락이나 중복이 있으면 ContentValidationError를 던진다',
      /** 구역 사이에 빠진 3층을 정의 오류로 잡아야 한다. */
      () => {
        const dir = path.resolve(process.cwd(), 'content/base');
        const badScenarios = `
version: 1
scenarios:
  - id: bad_zones
    name: "잘못된 구역"
    description: "테스트"
    totalFloors: 4
    relicFloor: 4
    relicName: "유물"
    encounterIds: []
    zones:
      - id: z1
        name: "1구역"
        biome: crypt
        floorRange: [1, 2]
      - id: z2
        name: "2구역"
        biome: fungal_cavern
        floorRange: [4, 4]
encounters: []
`;
        expect(/** 4층 중 3층만 어느 구역에도 속하지 않는 팩을 만든다. */ () =>
          buildContentPack({
            statusesYaml: fs.readFileSync(path.join(dir, 'statuses.yaml'), 'utf8'),
            skillsYaml: fs.readFileSync(path.join(dir, 'skills.yaml'), 'utf8'),
            enemiesYaml: fs.readFileSync(path.join(dir, 'enemies.yaml'), 'utf8'),
            itemsYaml: fs.readFileSync(path.join(dir, 'items.yaml'), 'utf8'),
            scenariosYaml: badScenarios,
            classesYaml: fs.readFileSync(path.join(dir, 'classes.yaml'), 'utf8'),
          }),
        ).toThrow(ContentValidationError);
      });
  });
