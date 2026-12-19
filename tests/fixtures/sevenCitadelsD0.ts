import { loadBaseRaw } from '../../src/content/nodeRaw.ts';
import { readScenarios } from './baseDocuments.ts';
import { stringify } from 'yaml';
import { buildContentPack, type ContentPack } from '../../src/content/schema.ts';

export const SEVEN_CITADELS_D0_SCENARIO_ID = 'seven_citadels_d0';

let cachedD0Pack: ContentPack | null = null;

/**
 * D0(#82) 검증용: 거점·대표 성채 2곳(뼈/강철)·인장 2개 관문·진입 단계 확정 축소 fixture.
 * 제품 계약인 4/7 인장 기준은 D1(seven_citadels)에서 유지합니다.
 */
export function getSevenCitadelsD0ContentPack(): ContentPack {
  if (cachedD0Pack) return cachedD0Pack;

  const raw = loadBaseRaw();
  const baseScenariosDoc = readScenarios(raw.scenariosYaml);

  const d0Scenario = {
    id: SEVEN_CITADELS_D0_SCENARIO_ID,
    name: '일곱 성채 (D0: 거점·대표 2성채)',
    description: '거점·뼈/강철 성채 순서 선택·인장 관문 검증용 축소 fixture.',
    totalFloors: 4,
    relicRequired: false,
    relicFloor: 4,
    relicName: '마왕의 인장',
    requiredSealsForVictory: 2,
    encounterIds: [],
    graph: {
      startNodeId: 'd0_hub',
      nodes: [
        {
          id: 'd0_hub',
          name: '결사대 거점 (D0)',
          biome: 'crypt',
          depthLevel: 1,
          mapWidth: 28,
          mapHeight: 20,
          targetRooms: 5,
          isHub: true,
          placeShop: true,
          themeHint: '안전 정비 거점',
          riskHint: '안전',
          rewardHint: '상점·성채 선택',
        },
        {
          id: 'd0_bone',
          name: '뼈의 성채 (D0)',
          biome: 'crypt',
          depthLevel: 2,
          mapWidth: 34,
          mapHeight: 24,
          targetRooms: 7,
          enemyBudget: 6,
          enemyPool: ['skeleton', 'necromancer'],
          bossEnemyId: 'crypt_guardian',
          gateSealedUntilBossDefeated: false,
          grantsSealId: 'd0_seal_bone',
          citadelId: 'd0_bone',
          themeHint: '군집과 소환',
          riskHint: '해골왕 수호',
          rewardHint: '뼈의 인장·다수 처치 보상',
        },
        {
          id: 'd0_steel',
          name: '강철의 성채 (D0)',
          biome: 'obsidian_sanctum',
          depthLevel: 2,
          mapWidth: 34,
          mapHeight: 24,
          targetRooms: 7,
          enemyBudget: 6,
          enemyPool: ['shield_bearer', 'obsidian_knight'],
          bossEnemyId: 'abyss_warden',
          gateSealedUntilBossDefeated: false,
          grantsSealId: 'd0_seal_steel',
          citadelId: 'd0_steel',
          themeHint: '방어형 적과 호위',
          riskHint: '강철 군주 수호',
          rewardHint: '강철의 인장·무기/갑옷',
        },
        {
          id: 'd0_demon_castle',
          name: '마왕의 성 (D0)',
          biome: 'obsidian_sanctum',
          depthLevel: 4,
          mapWidth: 32,
          mapHeight: 22,
          targetRooms: 7,
          enemyBudget: 5,
          enemyPool: ['orc', 'skeleton_mage'],
          bossEnemyId: 'abyss_overlord',
          gateSealedUntilBossDefeated: true,
          isExit: true,
          themeHint: '최종 관문',
          riskHint: '마왕',
          rewardHint: '승리/탈출',
        },
      ],
      edges: [
        {
          id: 'd0_to_bone',
          fromNodeId: 'd0_hub',
          toNodeId: 'd0_bone',
          label: '뼈의 성채로',
          bidirectional: true,
        },
        {
          id: 'd0_to_steel',
          fromNodeId: 'd0_hub',
          toNodeId: 'd0_steel',
          label: '강철의 성채로',
          bidirectional: true,
        },
        {
          id: 'd0_to_demon',
          fromNodeId: 'd0_hub',
          toNodeId: 'd0_demon_castle',
          label: '마왕의 성 (인장 2개 필요)',
          bidirectional: true,
          requiredSealCount: 2,
        },
      ],
    },
  };

  const mergedScenariosYaml = stringify({
    version: baseScenariosDoc.version,
    scenarios: [...baseScenariosDoc.scenarios, d0Scenario],
    encounters: baseScenariosDoc.encounters,
  });

  cachedD0Pack = buildContentPack({
    ...raw,
    scenariosYaml: mergedScenariosYaml,
  });

  return cachedD0Pack;
}
