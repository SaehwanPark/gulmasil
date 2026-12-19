import { loadBaseRaw } from '../../src/content/nodeRaw.ts';
import { readScenarios } from './baseDocuments.ts';
import { stringify } from 'yaml';
import { buildContentPack, type ContentPack } from '../../src/content/schema.ts';

export const FORGOTTEN_KINGDOM_A0_SCENARIO_ID = 'forgotten_kingdom_a0';

let cachedA0Pack: ContentPack | null = null;

/**
 * A0(#80) 검증용: 잊힌 왕국 대표 분기(광산/묘지)·합류(왕도의 관문)·왕복 곁길(침수된 사원) fixture.
 */
export function getForgottenKingdomA0ContentPack(): ContentPack {
  if (cachedA0Pack) return cachedA0Pack;

  const raw = loadBaseRaw();
  const baseScenariosDoc = readScenarios(raw.scenariosYaml);

  const a0Encounters = [
    {
      id: 'a0_mine_stash',
      name: '광부의 무기 저장고',
      description: '폐광 깊은 곳에 무기와 금화가 남아 있습니다.',
      floorRange: [1, 3],
      zoneIds: ['a0_mine'],
      rewardCategory: '무기/경험치',
      choices: [
        {
          id: 'take_mine',
          label: '장비를 챙긴다',
          hpCost: 0,
          staminaCost: 0,
          rewardPoolIds: ['iron_sword', 'hunting_bow', 'apprentice_staff'],
          rewardCount: 3,
          xpReward: 15,
        },
        { id: 'ignore', label: '지나간다', hpCost: 0, staminaCost: 0, xpReward: 0 },
      ],
    },
    {
      id: 'a0_crypt_reliquary',
      name: '왕실 성물함',
      description: '왕실 묘지의 고대 성물이 마력을 발산합니다.',
      floorRange: [1, 3],
      zoneIds: ['a0_crypt'],
      rewardCategory: '마법/방어구',
      choices: [
        {
          id: 'take_crypt',
          label: '성물을 연다',
          hpCost: 0,
          staminaCost: 0,
          rewardPoolIds: ['oak_staff', 'chain_mail', 'composite_bow'],
          rewardCount: 3,
          xpReward: 20,
        },
        { id: 'ignore', label: '지나간다', hpCost: 0, staminaCost: 0, xpReward: 0 },
      ],
    },
  ];

  const a0Scenario = {
    id: FORGOTTEN_KINGDOM_A0_SCENARIO_ID,
    name: '잊힌 왕국 (A0: 대표 분기·합류)',
    description: '입구→광산/묘지 분기·침수된 사원 곁길·왕도의 관문 합류 검증 fixture.',
    totalFloors: 4,
    relicRequired: false,
    relicFloor: 4,
    relicName: '왕도의 열쇠',
    encounterIds: ['a0_mine_stash', 'a0_crypt_reliquary'],
    graph: {
      startNodeId: 'a0_entrance',
      nodes: [
        {
          id: 'a0_entrance',
          name: '왕국 입구',
          biome: 'crypt',
          depthLevel: 1,
          mapWidth: 32,
          mapHeight: 22,
          targetRooms: 7,
          enemyBudget: 6,
          enemyPool: ['goblin', 'goblin_archer'],
          placeShop: true,
          themeHint: '두 갈래 갈림길',
          riskHint: '낮음',
          rewardHint: '기본 보급',
        },
        {
          id: 'a0_mine',
          name: '버려진 광산',
          biome: 'crypt',
          depthLevel: 2,
          mapWidth: 36,
          mapHeight: 24,
          targetRooms: 8,
          enemyBudget: 10,
          enemyPool: ['goblin', 'goblin_archer', 'orc'],
          encounterIds: ['a0_mine_stash'],
          encounterBudget: 1,
          themeHint: '넓은 갱도와 군집',
          riskHint: '중간 (군집)',
          rewardHint: '무기/금화',
        },
        {
          id: 'a0_crypt',
          name: '왕실 묘지',
          biome: 'crypt',
          depthLevel: 2,
          mapWidth: 36,
          mapHeight: 24,
          targetRooms: 8,
          enemyBudget: 9,
          enemyPool: ['skeleton', 'wraith', 'necromancer'],
          encounterIds: ['a0_crypt_reliquary'],
          encounterBudget: 1,
          themeHint: '언데드와 성물',
          riskHint: '중간 (언데드/소환)',
          rewardHint: '성물/마법 장비',
        },
        {
          id: 'a0_side_temple',
          name: '침수된 사원 (곁길)',
          biome: 'fungal_cavern',
          depthLevel: 3,
          mapWidth: 32,
          mapHeight: 22,
          targetRooms: 7,
          enemyBudget: 8,
          enemyPool: ['spider', 'poison_mushroom', 'slime'],
          placeShop: false,
          themeHint: '물가와 독성 곁길',
          riskHint: '독성 위협 (왕복 가능)',
          rewardHint: '보급/전리품',
        },
        {
          id: 'a0_gate',
          name: '왕도의 관문',
          biome: 'obsidian_sanctum',
          depthLevel: 4,
          mapWidth: 36,
          mapHeight: 26,
          targetRooms: 8,
          enemyBudget: 8,
          enemyPool: ['skeleton', 'shield_bearer'],
          bossEnemyId: 'crypt_guardian',
          gateSealedUntilBossDefeated: true,
          isExit: true,
          themeHint: '합류 관문',
          riskHint: '관문 수호자',
          rewardHint: '탈출',
        },
      ],
      edges: [
        {
          id: 'e_ent_mine',
          fromNodeId: 'a0_entrance',
          toNodeId: 'a0_mine',
          label: '버려진 광산으로 (무기/금화)',
          bidirectional: false,
          oneWayWarning: '광산으로 내려가면 입구로 되돌아올 수 없습니다.',
        },
        {
          id: 'e_ent_crypt',
          fromNodeId: 'a0_entrance',
          toNodeId: 'a0_crypt',
          label: '왕실 묘지로 (성물/마법)',
          bidirectional: false,
          oneWayWarning: '묘지로 내려가면 입구로 되돌아올 수 없습니다.',
        },
        {
          id: 'e_mine_temple',
          fromNodeId: 'a0_mine',
          toNodeId: 'a0_side_temple',
          label: '침수된 사원 곁길 (왕복 가능)',
          bidirectional: true,
        },
        {
          id: 'e_mine_gate',
          fromNodeId: 'a0_mine',
          toNodeId: 'a0_gate',
          label: '왕도의 관문으로 합류',
          bidirectional: false,
          oneWayWarning: '관문으로 나아가면 광산으로 돌아올 수 없습니다.',
        },
        {
          id: 'e_crypt_gate',
          fromNodeId: 'a0_crypt',
          toNodeId: 'a0_gate',
          label: '왕도의 관문으로 합류',
          bidirectional: false,
          oneWayWarning: '관문으로 나아가면 묘지로 돌아올 수 없습니다.',
        },
      ],
    },
  };

  const mergedScenariosYaml = stringify({
    version: baseScenariosDoc.version,
    scenarios: [...baseScenariosDoc.scenarios, a0Scenario],
    encounters: [...baseScenariosDoc.encounters, ...a0Encounters],
  });

  cachedA0Pack = buildContentPack({
    ...raw,
    scenariosYaml: mergedScenariosYaml,
  });

  return cachedA0Pack;
}
