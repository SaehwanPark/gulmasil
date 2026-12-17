import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  selectMajorRewardCandidates,
} from '../src/engine/loot.ts';
import { previewEquipmentChange } from '../src/engine/equipmentPreview.ts';
import { createRng } from '../src/engine/rng.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import type { ContentItemDefinition } from '../src/content/schema.ts';

const content = getNodeContentPack();

const campaignBossIds = [
  'ga_mine_guardian',
  'ga_caravan_raider_chief',
  'ga_vault_keeper',
  'ga_royal_sentinel',
  'ga_treasure_king',
  'fk_mine_overseer',
  'fk_tomb_warden',
  'fk_gate_champion',
  'fk_cathedral_archon',
  'fk_garden_warden',
  'fk_fallen_king',
  'sc_lord_bone',
  'sc_lord_steel',
  'sc_lord_storm',
  'sc_lord_viper',
  'sc_lord_flame',
  'sc_lord_wraith',
  'sc_lord_gold',
  'sc_demon_king',
] as const;

const campaignRewardBossIds = [
  'ga_mine_guardian',
  'ga_caravan_raider_chief',
  'ga_vault_keeper',
  'ga_royal_sentinel',
  'fk_mine_overseer',
  'fk_tomb_warden',
  'fk_gate_champion',
  'fk_cathedral_archon',
  'fk_garden_warden',
  'sc_lord_bone',
  'sc_lord_steel',
  'sc_lord_storm',
  'sc_lord_viper',
  'sc_lord_flame',
  'sc_lord_wraith',
  'sc_lord_gold',
] as const;

const terminalBossIds = [
  'ga_treasure_king',
  'fk_fallen_king',
  'sc_demon_king',
] as const;

const campaignEncounterIds = [
  'ga_lucky_vault',
  'ga_twin_chest',
  'ga_greed_altar',
  'ga_cursed_royal_treasure',
  'fk_kings_hound',
  'fk_abandoned_armory',
  'fk_sunken_altar',
  'fk_secret_vault_chest',
] as const;

const progressionStages = new Map<string, number>([
  ['ga_mine_guardian', 4],
  ['ga_caravan_raider_chief', 8],
  ['ga_vault_keeper', 12],
  ['ga_royal_sentinel', 16],
  ['ga_treasure_king', 20],
  ['fk_mine_overseer', 4],
  ['fk_tomb_warden', 4],
  ['fk_gate_champion', 9],
  ['fk_cathedral_archon', 11],
  ['fk_garden_warden', 11],
  ['fk_fallen_king', 14],
  ['sc_lord_bone', 1],
  ['sc_lord_steel', 1],
  ['sc_lord_storm', 1],
  ['sc_lord_viper', 1],
  ['sc_lord_flame', 1],
  ['sc_lord_wraith', 1],
  ['sc_lord_gold', 1],
  ['sc_demon_king', 10],
  ['ga_lucky_vault', 1],
  ['ga_twin_chest', 5],
  ['ga_greed_altar', 6],
  ['ga_cursed_royal_treasure', 11],
  ['fk_kings_hound', 2],
  ['fk_abandoned_armory', 1],
  ['fk_sunken_altar', 8],
  ['fk_secret_vault_chest', 8],
]);

const citadelLords = [
  'sc_lord_bone',
  'sc_lord_steel',
  'sc_lord_storm',
  'sc_lord_viper',
  'sc_lord_flame',
  'sc_lord_wraith',
  'sc_lord_gold',
] as const;

const classIds = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'] as const;
const campaignUniqueIds = [
  'ga_sun_staff',
  'ga_mana_cycle_staff',
  'ga_storm_longbow',
  'ga_giant_axe',
  'ga_midas_dagger',
  'ga_immortal_plate',
  'ga_merchant_cloak',
  'ga_arcane_vestment',
  'fk_royal_greatsword',
  'fk_silver_longbow',
  'fk_cathedral_scepter',
  'fk_royal_guard_mail',
  'fk_garden_cloak',
  'fk_kings_vestment',
  'sc_bone_scythe',
  'sc_steel_aegis',
  'sc_storm_bow',
  'sc_viper_cloak',
  'sc_flame_staff',
  'sc_wraith_lantern',
  'sc_golden_halberd',
] as const;

/** 보스와 조우 출처에서 주요 보상 목록을 읽는다. 정의나 선택지가 없으면 빈 목록으로 처리한다. */
function getMajorRewardOptions(sourceId: string) {
  const enemy = content.enemies.get(sourceId);
  if (enemy) return enemy.majorRewardOptions ?? [];
  const encounter = content.encounters.get(sourceId);
  return (
    encounter?.choices.find(/** 조우에서 주요 보상이 명시된 첫 선택지를 찾는다. */ (choice) => choice.majorRewardOptions)
      ?.majorRewardOptions ?? []
  );
}

/** 선택기와 독립적으로 직업별 무기 종류·방어구 무게의 선호 기준을 적용한다. */
function isClassPreferred(def: ContentItemDefinition, classId: string): boolean {
  if (def.kind === 'weapon') {
    if (classId === 'ranger') return def.weaponType === 'bow';
    if (classId === 'pyromancer') return def.weaponType === 'staff';
    if (classId === 'rogue') {
      return def.weaponType === 'dagger' || def.weaponType === 'bow';
    }
    return def.weaponType === 'melee' || def.weaponType === 'dagger';
  }
  if (def.kind === 'armor') {
    if (classId === 'pyromancer') {
      return def.armorWeight === 'robe' || def.armorWeight === 'light';
    }
    if (classId === 'ranger' || classId === 'rogue') {
      return def.armorWeight !== 'heavy';
    }
    return true;
  }
  return false;
}

describe('캠페인별 주요 보상 저작 계약', /** 캠페인별 장비 공급 위치와 제시 단계, 실제 발동 효과의 일관성을 검사한다. */ () => {
  it('세 독립 캠페인의 보스와 장비 조우는 희귀도·최소 단계를 명시한다',
    /** 고유 장비의 희귀도와 획득처 수, 이동한 보상과 군주별 전용 후보를 대조한다. */
    () => {
      for (const enemyId of campaignRewardBossIds) {
        const enemy = content.enemies.get(enemyId);
        expect(enemy?.majorRewardOptions, enemyId).toBeDefined();
        expect(enemy?.bossRewardIds, enemyId).toBeUndefined();
      }

      for (const enemyId of terminalBossIds) {
        const enemy = content.enemies.get(enemyId);
        expect(enemy?.majorRewardOptions, enemyId).toBeUndefined();
        expect(enemy?.bossRewardIds, enemyId).toBeUndefined();
      }

      for (const encounterId of campaignEncounterIds) {
        const encounter = content.encounters.get(encounterId);
        const rewardChoice = encounter?.choices.find(
          /** 조우 정의에서 새 후보 목록이나 기존 장비 보상을 제공하는 선택지를 찾는다. */
          (choice) => choice.majorRewardOptions || choice.rewardPoolIds,
        );
        expect(rewardChoice?.majorRewardOptions, encounterId).toBeDefined();
        expect(rewardChoice?.rewardPoolIds, encounterId).toBeUndefined();
      }

      for (const sourceId of [...campaignRewardBossIds, ...campaignEncounterIds]) {
        const options = getMajorRewardOptions(sourceId);
        expect(options.length, sourceId).toBeGreaterThanOrEqual(3);
        for (const option of options) {
          expect(option.minStage, `${sourceId}/${option.itemId}`).toBeGreaterThan(0);
          expect(
            option.rarity === 'unique',
            `${sourceId}/${option.itemId}`,
          ).toBe(Boolean(content.items.get(option.itemId)?.isUnique));
        }
      }

      for (const itemId of campaignUniqueIds) {
        const sourceCount = [...campaignBossIds, ...campaignEncounterIds].filter(
          /** 고유 장비 하나의 획득처 수를 셀 때 해당 장비를 제시하는 출처만 남긴다. */
          (sourceId) =>
            getMajorRewardOptions(sourceId).some(
              /** 현재 출처에서 검사 중인 고유 장비가 제시되는지 확인한다. */
              (option) => option.itemId === itemId),
        ).length;
        expect(sourceCount, itemId).toBe(1);
      }

      const movedUniqueSources = new Map<string, string>([
        ['ga_mana_cycle_staff', 'ga_greed_altar'],
        ['fk_royal_greatsword', 'fk_kings_hound'],
        ['fk_royal_guard_mail', 'fk_secret_vault_chest'],
        ['fk_kings_vestment', 'fk_cathedral_archon'],
      ]);
      for (const [itemId, expectedSource] of movedUniqueSources) {
        const sources = [...campaignBossIds, ...campaignEncounterIds].filter(
          /** 배치가 바뀐 장비의 실제 공급처를 전체 후보 풀에서 모은다. */
          (sourceId) =>
            getMajorRewardOptions(sourceId).some(
              /** 이전 공급처에 같은 장비가 남아 있는 경우도 찾는다. */
              (option) => option.itemId === itemId),
        );
        expect(sources, itemId).toEqual([expectedSource]);
      }

      const uniqueByLord = new Map([
        ['sc_lord_bone', 'sc_bone_scythe'],
        ['sc_lord_steel', 'sc_steel_aegis'],
        ['sc_lord_storm', 'sc_storm_bow'],
        ['sc_lord_viper', 'sc_viper_cloak'],
        ['sc_lord_flame', 'sc_flame_staff'],
        ['sc_lord_wraith', 'sc_wraith_lantern'],
        ['sc_lord_gold', 'sc_golden_halberd'],
      ]);
      for (const [lordId, itemId] of uniqueByLord) {
        expect(
          getMajorRewardOptions(lordId).some(
            /** 군주의 전용 장비가 올바른 ID와 고유 등급으로 연결되는지 검사한다. */
            (option) => option.itemId === itemId && option.rarity === 'unique',
          ),
          lordId,
        ).toBe(true);
      }
    });

  it('각 주요 공급 단계에서 다섯 직업 모두 선호 후보와 세 가지 선택지를 받는다',
    /** 각 공급 단계에서 직업 선호 장비가 맨 앞에 오고 서로 다른 세 정의가 제시되는지 본다. */
    () => {
      // 선택기는 플레이어 장비만 읽으므로 출처마다 던전을 새로 생성할 필요가 없다.
      const players = new Map(classIds.map(/** 시드와 탐험 조건을 고정하고 다섯 직업의 초기 장비를 준비한다. */ (classId) => [
        classId,
        createNewRun('campaign-reward-player', content, undefined, 'deep_campaign', classId).player,
      ]));
      /** 출처·단계·직업을 지정해 이력이 비어 있는 상태에서 후보 수·선호·중복을 확인한다. */
      const assertSelection = (
        sourceId: string,
        stage: number,
        classId: (typeof classIds)[number],
      ) => {
        const options = getMajorRewardOptions(sourceId);
        const isBoss = content.enemies.has(sourceId);
        const selected = selectMajorRewardCandidates({
          rng: createRng(`campaign-reward-${sourceId}-${classId}`),
          content,
          majorRewardOptions: options,
          progressionStage: stage,
          count: 3,
          classId,
          idPrefix: `campaign-reward-${sourceId}-${classId}`,
          player: players.get(classId)!,
          rewardHistory: { acquired: [], presentedSignatures: [], declinedSignatures: [] },
          source: isBoss ? 'boss' : 'encounter',
        });

        expect(selected.choices, `${sourceId}/${classId}`).toHaveLength(3);
        const firstDefinition = content.items.get(selected.choices[0]!.defId);
        expect(firstDefinition && isClassPreferred(firstDefinition, classId)).toBe(true);
        expect(new Set(selected.choices.map(
          /** 서로 다른 개체가 같은 장비 정의를 공유하는 경우를 검출한다. */
          (item) => item.defId)).size).toBe(3);
      };

      for (const sourceId of [...campaignRewardBossIds, ...campaignEncounterIds]) {
        const stage = progressionStages.get(sourceId) ?? 1;
        for (const classId of classIds) {
          assertSelection(sourceId, stage, classId);
        }
      }

      for (const sourceId of citadelLords) {
        for (const stage of [4, 7]) {
          for (const classId of classIds) {
            assertSelection(sourceId, stage, classId);
          }
        }
      }
    });

  it('서로 다른 캠페인의 폭풍 활은 역할·프리뷰·실제 전투 효과가 일치한다',
    /** 두 캠페인의 폭풍 활이 장착 미리보기와 실제 명중에서 같은 효과를 주는지 확인한다. */
    () => {
      const gaStormBow = content.items.get('ga_storm_longbow');
      const fkSilverBow = content.items.get('fk_silver_longbow');
      const scStormBow = content.items.get('sc_storm_bow');

      expect(gaStormBow?.shootPierceCount).toBe(1);
      expect(gaStormBow?.description).toContain('관통 +1');
      expect(fkSilverBow?.range).toBe(7);
      expect(fkSilverBow?.shootPierceCount).toBeUndefined();
      expect(fkSilverBow?.description).toContain('사거리 7');
      expect(scStormBow).toMatchObject({
        onHitStatusId: 'stunned',
        onHitStatusDuration: 1,
      });
      expect(scStormBow?.onHitStatusChance).toBeGreaterThan(0);
      expect(scStormBow?.onHitStatusChance).toBeLessThanOrEqual(0.25);
      expect(scStormBow?.shootPierceCount).toBeUndefined();
      expect(scStormBow?.description).toContain('20% 확률로 1턴 기절');

      const player = createNewRun(
        'campaign-reward-bow-preview',
        content,
        undefined,
        'golden_abyss',
        'ranger',
      ).player;
      const stormBow = {
        ...createBaseItemInstance(scStormBow!, 'campaign-reward-sc-storm-bow'),
        kind: 'weapon' as const,
      };
      const preview = previewEquipmentChange(player, stormBow, content);
      expect(preview.after.shootRange).toBe(6);
      const stunPreview = preview.after.effects.find(
        /** 장비 교체 뒤 적중 시 상태 효과가 어떻게 표시되는지 찾는다. */
        (effect) => effect.key === 'weapon.onHitStatus',
      );
      expect(stunPreview?.value).toContain('20%');
      expect(stunPreview?.value).toContain('1턴');

      const base = createNewRun(
        'campaign-reward-bow-hit',
        content,
        undefined,
        'golden_abyss',
        'ranger',
      );
      const floor = base.floors[0]!;
      const targetPos = { x: base.player.pos.x + 1, y: base.player.pos.y };
      const target = {
        ...floor.enemies[0]!,
        id: 'storm-bow-target',
        name: '폭풍 활 검증 대상',
        pos: targetPos,
        hp: 40,
        maxHp: 40,
        defense: 0,
        statuses: [],
      };
      const tiles = floor.map.tiles.map(/** 사격을 받을 좌표를 고정할 수 있게 지형 행을 복사한다. */ (row, y) =>
        row.map(/** 적이 놓인 위치만 바닥으로 열어 명중 조건을 맞춘다. */ (tile, x) =>
          y === targetPos.y && x === targetPos.x ? 'floor' as const : tile,
        ),
      );
      const guaranteedStatusBow = {
        ...createBaseItemInstance(scStormBow!, 'campaign-reward-guaranteed-stun'),
        kind: 'weapon' as const,
        onHitStatusChance: 1,
      };
      const combatState = {
        ...base,
        floors: [
          {
            ...floor,
            map: { ...floor.map, tiles },
            enemies: [target],
          },
          ...base.floors.slice(1),
        ],
        player: { ...base.player, equippedWeapon: guaranteedStatusBow },
      };
      const shot = stepGame(combatState, { type: 'shoot', target: targetPos }, content);
      expect(shot.ok).toBe(true);
      if (!shot.ok) throw new Error(shot.message);
      expect(shot.events).toContainEqual(
        expect.objectContaining({
          type: 'status_applied',
          targetId: 'storm-bow-target',
          statusId: 'stunned',
          duration: 1,
        }),
      );
    });
});
