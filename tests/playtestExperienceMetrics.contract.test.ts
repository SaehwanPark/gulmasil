import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { previewEquipmentChange } from '../src/engine/equipmentPreview.ts';
import { isEquipmentItemInstance } from '../src/engine/index.ts';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import type { GameEvent } from '../src/engine/types.ts';
import {
  PlaytestExperienceRecorder,
  simulateRun,
  sumExperienceMetrics,
} from '../tools/playtest.ts';

describe('플레이테스트 보상 경험 계량', /** 보상 제시와 고유 효과, 정책의 실제 진행을 계측 결과에 대조한다. */ () => {
  it('실행별 최장 연속 기록만 최댓값을 유지하고 다음 묶음은 모두 0에서 시작한다', () => {
    const zero = sumExperienceMetrics([]);
    const first = { ...zero };
    const second = { ...zero };
    let key: keyof typeof zero;
    for (key in zero) {
      expect(zero[key]).toBe(0);
      first[key] = 3;
      second[key] = 2;
    }

    const total = sumExperienceMetrics([{ experience: first }, { experience: second }]);
    for (key in zero) {
      expect(total[key], key).toBe(key === 'longestWorthlessRewardStreak' ? 3 : 5);
    }
    expect(sumExperienceMetrics([])).toStrictEqual(zero);
    expect(sumExperienceMetrics([{ experience: second }])).toStrictEqual(second);
    expect(new PlaytestExperienceRecorder().result()).toStrictEqual(zero);
  });

  it('같은 보상 관찰을 중복 세지 않고 재제시된 고유 장비의 이전 획득을 구분한다',
    /** 같은 관찰의 반복과 실제 재제시를 구별하고 획득·착용·공격별 계수를 검사한다. */
    () => {
      const content = getNodeContentPack();
      const session = new GameSession(
        'reward-experience-metrics',
        content,
        undefined,
        'seven_citadels',
        'warrior',
      );
      const observation = session.observe();
      const definition = content.items.get('ga_storm_longbow');
      expect(definition).toBeDefined();
      if (!definition || definition.kind === 'consumable') return;

      const firstReward = createBaseItemInstance(definition, 'reward-first');
      if (!isEquipmentItemInstance(firstReward)) return;
      const repeatedReward = { ...firstReward, id: 'reward-second' };
      if (!isEquipmentItemInstance(repeatedReward)) return;
      const firstOffer = {
        bossId: 'boss-first',
        bossName: '첫 번째 군주',
        choices: [firstReward],
      };
      const firstPreview = previewEquipmentChange(
        observation.player,
        firstReward,
        content,
      );
      const recorder = new PlaytestExperienceRecorder();
      const shop = {
        id: 'shop-first',
        name: '첫 번째 상점',
        pos: observation.player.pos,
        stock: [{ item: firstReward, price: 1, sold: false }],
      };

      recorder.record({
        ...observation,
        equipmentPreviews: [firstPreview],
        pendingBossReward: firstOffer,
        visibleShop: shop,
      });
      recorder.record({
        ...observation,
        equipmentPreviews: [firstPreview],
        pendingBossReward: firstOffer,
        visibleShop: shop,
        shopHere: shop,
      });
      recorder.record({
        ...observation,
        equipmentPreviews: [firstPreview],
        pendingBossReward: firstOffer,
      });
      const sameIdAtAnotherNode = {
        ...observation,
        currentNodeId: 'sc_steel_1',
        visibleShop: shop,
        shopHere: shop,
      };
      recorder.record(sameIdAtAnotherNode);

      const claimedEvent: GameEvent = {
        type: 'boss_reward_claimed',
        itemId: firstReward.id,
        itemName: firstReward.name,
      };
      const claimedPlayer = {
        ...observation.player,
        inventory: [...observation.player.inventory, firstReward],
      };
      recorder.record(
        {
          ...observation,
          player: claimedPlayer,
          pendingBossReward: null,
        },
        [claimedEvent],
      );
      const repeatedPreview = previewEquipmentChange(
        claimedPlayer,
        repeatedReward,
        content,
      );
      recorder.record({
        ...observation,
        equipmentPreviews: [repeatedPreview],
        player: claimedPlayer,
        pendingBossReward: {
          bossId: 'boss-second',
          bossName: '두 번째 군주',
          choices: [repeatedReward],
        },
      });
      const effectObservation = {
        ...observation,
        turn: observation.turn + 1,
        player: { ...claimedPlayer, equippedWeapon: firstReward },
        pendingBossReward: null,
      };
      const attackEvent: GameEvent = {
        type: 'attacked',
        attackerId: effectObservation.player.id,
        attackerName: effectObservation.player.name,
        targetId: 'enemy-one',
        targetName: '적 하나',
        damage: 1,
        targetHpAfter: 1,
      };
      recorder.record(effectObservation, [attackEvent]);
      recorder.record({ ...effectObservation, turn: effectObservation.turn + 1 });

      expect(recorder.result()).toMatchObject({
        majorRewardOffers: 2,
        majorRewardCandidates: 2,
        worthwhileMajorRewardOffers: 1,
        worthlessMajorRewardOffers: 1,
        repeatedPerformanceSignatureCandidates: 1,
        ownedPerformanceSignatureCandidates: 1,
        uniqueRewardCandidates: 2,
        repeatedUniqueRewardCandidates: 1,
        ownedUniqueRewardCandidates: 1,
        previouslyAcquiredUniqueRewardCandidates: 1,
        equipmentRewarded: 1,
        shopsVisited: 2,
        shopEquipmentOffers: 2,
        uniqueEffectItemTurns: 1,
        uniqueEffectAttackEvents: 1,
      });
    });

  it('성채 정책은 미방문 군주의 성소를 우선하고 4인장 관문까지 진행한다',
    /** 성채의 방문 이력과 모은 인장을 함께 읽어 정책이 막힌 지점을 통과하는지 확인한다. */
    () => {
      const run = simulateRun(
        'l0-metrics-1',
        'paladin',
        'aggressive',
        3500,
        'seven_citadels',
      );

      expect(run.collectedSealCount).toBeGreaterThanOrEqual(4);
      expect(run.visitedNodeIds).toContain('sc_demon_gate');
    });
});
