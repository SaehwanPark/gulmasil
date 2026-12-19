import { loadBaseRaw } from '../../src/content/nodeRaw.ts';
import { readScenarios } from './baseDocuments.ts';
import { stringify } from 'yaml';
import { buildContentPack, type ContentPack } from '../../src/content/schema.ts';

export const GOLDEN_ABYSS_B0_SCENARIO_ID = 'golden_abyss_b0';

let cachedB0Pack: ContentPack | null = null;

/**
 * B0(#78) 검증용: 현재 코어만으로 황금의 심연 첫 대표 구역(황금 광산 4층)을
 * 독립 검증하기 위한 테스트 전용 ContentPack fixture.
 */
export function getGoldenAbyssB0ContentPack(): ContentPack {
  if (cachedB0Pack) return cachedB0Pack;

  const raw = loadBaseRaw();
  const baseScenariosDoc = readScenarios(raw.scenariosYaml);

  const b0Encounters = [
    {
      id: 'b0_lucky_vault',
      name: '행운의 금고',
      description: '광산 입구 옆 무너진 갱도에서 온전한 보물 상자를 발견했습니다. 대가 없이 장비를 챙길 수 있습니다.',
      targetFloor: 1,
      choices: [
        {
          id: 'claim_vault',
          label: '금고를 연다 (강철 검 + 치유 물약 획득, 0 비용)',
          hpCost: 0,
          staminaCost: 0,
          grantItemIds: ['iron_sword', 'healing_potion'],
          xpReward: 15,
        },
        {
          id: 'ignore',
          label: '지나간다',
          hpCost: 0,
          staminaCost: 0,
          xpReward: 0,
        },
      ],
    },
    {
      id: 'b0_greed_cache',
      name: '탐욕의 봉인 궤짝',
      description: '독가스가 스며 나오는 금빛 궤짝입니다. 위험을 감수하고 열거나 안전하게 지나칠 수 있습니다.',
      targetFloor: 3,
      choices: [
        {
          id: 'break_greed_seal',
          label: '위험을 감수하고 연다 (중독 3턴, 강철 창 + 상급 치유 물약 획득)',
          hpCost: 0,
          staminaCost: 0,
          inflictStatusId: 'poisoned',
          inflictStatusDuration: 3,
          grantItemIds: ['steel_spear', 'greater_healing_potion'],
          xpReward: 30,
        },
        {
          id: 'ignore',
          label: '위험을 피하고 지나간다',
          hpCost: 0,
          staminaCost: 0,
          xpReward: 0,
        },
      ],
    },
  ];

  const b0Scenario = {
    id: GOLDEN_ABYSS_B0_SCENARIO_ID,
    name: '황금의 심연 (B0: 황금 광산)',
    description: '현재 코어만으로 검증하는 황금 광산 4층 대표 구역 fixture.',
    totalFloors: 4,
    relicRequired: false,
    relicFloor: 4,
    relicName: '황금 심연의 열쇠',
    encounterIds: ['b0_lucky_vault', 'captive_alchemist', 'b0_greed_cache'],
    zones: [
      {
        id: 'b0_golden_mine',
        name: '황금 광산 (B0)',
        biome: 'crypt',
        floorRange: [1, 4],
        mapWidth: 42,
        mapHeight: 32,
        targetRooms: 9,
        roomSizeRange: [4, 7],
        enemyBudget: 14,
        hazardBudget: 2,
        enemyPool: ['goblin', 'goblin_archer', 'skeleton', 'shield_bearer'],
        bossFloor: 4,
        bossEnemyId: 'crypt_guardian',
        gateSealedUntilBossDefeated: true,
      },
    ],
  };

  const mergedScenariosYaml = stringify({
    version: baseScenariosDoc.version,
    scenarios: [...baseScenariosDoc.scenarios, b0Scenario],
    encounters: [...baseScenariosDoc.encounters, ...b0Encounters],
  });

  cachedB0Pack = buildContentPack({
    ...raw,
    scenariosYaml: mergedScenariosYaml,
  });

  return cachedB0Pack;
}
