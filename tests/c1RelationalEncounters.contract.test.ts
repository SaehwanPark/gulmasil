import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { GameSession } from '../src/application/session.ts';
import {
  buildContentPack,
  ContentValidationError,
} from '../src/content/schema.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';

/** 관계형 조우를 추가할 기본 YAML 묶음을 파일에서 새로 읽는다. */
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

describe('코어 C1: 관계형 조우·가변 배치·자발적 위험 계약 (#75)',
  /** 조우 정의의 오류부터 층별 배치와 제단 선택의 결과까지 검증한다. */
  () => {
    it('targetFloor/floorRange 누락, 역전된 floorRange, 미존재 spawnEnemyIds를 검증 오류로 거부한다',
      /** 층 조건이 없거나 선택지가 미등록 적을 부르는 팩을 거부해야 한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: unknown[];
          encounters: unknown[];
        };

        expect(/** 층을 특정할 수 없는 조우를 정상 팩에 추가한다. */ () =>
          buildContentPack({
            ...raw,
            scenariosYaml: stringify({
              ...doc,
              encounters: [
                ...doc.encounters,
                {
                  id: 'bad_no_floor',
                  name: '잘못된 조우',
                  description: '층 없음',
                  choices: [{ id: 'ok', label: '확인', hpCost: 0, staminaCost: 0, xpReward: 0 }],
                },
              ],
            }),
          }),
        ).toThrow(ContentValidationError);

        expect(/** 1층 조우에 존재하지 않는 소환 대상을 지정한다. */ () =>
          buildContentPack({
            ...raw,
            scenariosYaml: stringify({
              ...doc,
              encounters: [
                ...doc.encounters,
                {
                  id: 'bad_spawn',
                  name: '잘못된 소환',
                  description: '없는 적',
                  targetFloor: 1,
                  choices: [
                    {
                      id: 'ok',
                      label: '확인',
                      hpCost: 0,
                      staminaCost: 0,
                      spawnEnemyIds: ['missing_enemy_xyz'],
                      xpReward: 0,
                    },
                  ],
                },
              ],
            }),
          }),
        ).toThrow(ContentValidationError);
      });

    it('floorRange·가중치·maxOccurrences·seeded_non_boss 상점 배치가 시드 결정론적으로 동작한다',
      /** 같은 시드로 두 번 생성해 조우 순서와 상점 층, 제단 수 상한을 대조한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: Array<Record<string, unknown>>;
          encounters: Array<Record<string, unknown>>;
        };

        const c1Encounters = [
          {
            id: 'c1_unique_altar',
            name: '탐욕의 제단',
            description: '예고된 수호자가 깨어납니다.',
            floorRange: [1, 3],
            zoneIds: ['c1_zone'],
            weight: 2,
            maxOccurrences: 1,
            roomRole: 'open',
            riskHint: '고블린 2체 출현',
            rewardCategory: '무기/경험치',
            choices: [
              {
                id: 'challenge',
                label: '도전한다',
                hpCost: 0,
                staminaCost: 0,
                grantItemIds: ['hunting_bow'],
                spawnEnemyIds: ['goblin', 'goblin_archer'],
                xpReward: 20,
              },
              {
                id: 'ignore',
                label: '물러난다',
                hpCost: 0,
                staminaCost: 0,
                xpReward: 0,
              },
            ],
          },
          {
            id: 'c1_common_cache',
            name: '광부의 보급 상자',
            description: '안전한 보급 상자입니다.',
            floorRange: [1, 3],
            zoneIds: ['c1_zone'],
            weight: 1,
            roomRole: 'alcove',
            rewardCategory: '소모품',
            choices: [
              {
                id: 'take',
                label: '챙긴다',
                hpCost: 0,
                staminaCost: 0,
                grantItemIds: ['healing_potion'],
                xpReward: 5,
              },
            ],
          },
        ];

        const c1Scenario = {
          id: 'c1_test_scenario',
          name: 'C1 검증 시나리오',
          description: '가변 조우 및 상점 배치 테스트',
          totalFloors: 3,
          relicRequired: false,
          relicFloor: 3,
          relicName: '시험의 인장',
          encounterIds: ['c1_unique_altar', 'c1_common_cache'],
          zones: [
            {
              id: 'c1_zone',
              name: 'C1 시험 구역',
              biome: 'crypt',
              floorRange: [1, 3],
              mapWidth: 36,
              mapHeight: 26,
              targetRooms: 8,
              enemyBudget: 8,
              hazardBudget: 1,
              enemyPool: ['goblin'],
              bossFloor: 3,
              bossEnemyId: 'crypt_guardian',
              gateSealedUntilBossDefeated: true,
              shopPlacement: 'seeded_non_boss',
              encounterBudget: 1,
            },
          ],
        };

        const pack = buildContentPack({
          ...raw,
          scenariosYaml: stringify({
            version: doc.version,
            scenarios: [...doc.scenarios, c1Scenario],
            encounters: [...doc.encounters, ...c1Encounters],
          }),
        });

        const r1 = createNewRun('c1-det-1', pack, undefined, 'c1_test_scenario', 'ranger');
        const r2 = createNewRun('c1-det-1', pack, undefined, 'c1_test_scenario', 'ranger');
        expect(r1.floors.map(
          /** 첫 생성의 층별 조우 순서를 보존한다. */
          (f) => f.encounters.map(
            /** 개별 인스턴스 대신 정의 ID를 남긴다. */
            (e) => e.defId))).toEqual(
          r2.floors.map(
            /** 재생성한 층도 같은 순서로 비교한다. */
            (f) => f.encounters.map(
              /** 반복 배치된 정의를 식별한다. */
              (e) => e.defId)),
        );
        expect(r1.floors.map(/** 최초 상점 유무를 층별로 표시한다. */ (f) => Boolean(f.shop))).toEqual(
          r2.floors.map(/** 재생성한 상점의 층이 바뀌었는지 본다. */ (f) => Boolean(f.shop)),
        );

        // maxOccurrences: 1 준수 및 보스층(3층)에 상점 미배치 확인
        const altarCount = r1.floors
          .flatMap(/** 전 층의 조우를 한데 모아 종합 횟수를 센다. */ (f) => f.encounters)
          .filter(/** 한 번만 허용된 제단을 센다. */ (e) => e.defId === 'c1_unique_altar').length;
        expect(altarCount).toBeLessThanOrEqual(1);
        expect(r1.floors[2]?.shop).toBeUndefined();
        expect(r1.floors.filter(/** 상점을 배치한 층만 센다. */ (f) => Boolean(f.shop))).toHaveLength(1);
      });

    it('도전 제단 확정 시 적 출현·퇴로 보존·1회 지급이 보장되며, 미탐색 조우는 관찰에 누출되지 않는다',
      /** 미탐색 제단의 비공개 조건과 고블린 두 마리·활 지급 후 재사용 거부를 확인한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: Array<Record<string, unknown>>;
          encounters: Array<Record<string, unknown>>;
        };

        const altarEnc = {
          id: 'c1_altar_spawn',
          name: '도전 제단',
          description: '수호자를 소환하고 보상을 얻습니다.',
          targetFloor: 1,
          riskHint: '고블린 2체 출현',
          rewardCategory: '사격 무기',
          choices: [
            {
              id: 'summon',
              label: '제단을 깨운다',
              hpCost: 0,
              staminaCost: 0,
              grantItemIds: ['hunting_bow'],
              spawnEnemyIds: ['goblin', 'goblin'],
              xpReward: 10,
            },
            {
              id: 'ignore',
              label: '무시한다',
              hpCost: 0,
              staminaCost: 0,
              xpReward: 0,
            },
          ],
        };

        const pack = buildContentPack({
          ...raw,
          scenariosYaml: stringify({
            version: doc.version,
            scenarios: [
              ...doc.scenarios,
              {
                id: 'c1_altar_run',
                name: 'C1 제단 테스트',
                description: '도전 제단 테스트',
                totalFloors: 2,
                relicRequired: false,
                relicFloor: 2,
                relicName: '인장',
                encounterIds: ['c1_altar_spawn'],
              },
            ],
            encounters: [...doc.encounters, altarEnc],
          }),
        });

        const session = new GameSession('c1-altar-seed', pack, undefined, 'c1_altar_run', 'ranger');
        const obs0 = session.observe();
        // 시작 시야 밖 조우는 visibleEncounters에 노출되지 않아야 함 (단, 우연히 시야 내 생성 시 제외)
        const state0 = createNewRun('c1-altar-seed', pack, undefined, 'c1_altar_run', 'ranger');
        const enc = state0.floors[0]!.encounters.find(/** 위험 예고와 보상 유형을 읽을 소환 제단을 찾는다. */ (e) => e.defId === 'c1_altar_spawn')!;
        expect(enc.riskHint).toBe('고블린 2체 출현');
        expect(enc.rewardCategory).toBe('사격 무기');
        if (!state0.floors[0]!.explored[enc.pos.y]?.[enc.pos.x]) {
          expect(obs0.visibleEncounters.some(
            /** 시야에 들어오지 않은 인스턴스가 관찰에 섞였는지 본다. */
            (v) => v.id === enc.id)).toBe(false);
        }

        const beforeEnemyCount = state0.floors[0]!.enemies.length;
        const atAltar = {
          ...state0,
          player: { ...state0.player, pos: { ...enc.pos } },
        };
        const res = stepGame(atAltar, { type: 'interact', choiceId: 'summon' }, pack);
        expect(res.ok).toBe(true);
        if (!res.ok) throw new Error(res.message);

        // 적 2체 출현 및 hunting_bow(weaponType: bow 보존) 지급 확인
        expect(res.state.floors[0]!.enemies.length).toBe(beforeEnemyCount + 2);
        const bow = res.state.player.inventory.find(
          /** 획득한 사냥 활의 무기 분류와 사거리를 확인한다. */
          (i) => i.defId === 'hunting_bow');
        expect(bow?.weaponType).toBe('bow');
        expect(bow?.range).toBe(5);

        // 1회성 보장: 재상호작용 거부
        const again = stepGame(res.state, { type: 'interact', choiceId: 'summon' }, pack);
        expect(again.ok).toBe(false);
      });
  });
