import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  createEmptyMajorRewardHistory,
  getMajorRewardCandidateWeight,
  itemPerformanceSignature,
} from '../src/engine/loot.ts';

describe('QA 보상 반복 가중치 토글', /** 실험에서 반복 가중치만 따로 바꿀 수 있는지 검사한다. */ () => {
  it('반복 패널티만 끄고 신규 고유 보상 보너스는 유지한다',
    /** 균일 가중치를 적용해도 처음 제시하는 고유 보상의 우대가 유지되는지 확인한다. */
    () => {
      const content = getNodeContentPack();
      const observation = new GameSession(
        'qa-repeat-weighting',
        content,
        undefined,
        'golden_abyss',
        'warrior',
      ).observe();
      const repeatedDefinition = content.items.get('ga_storm_longbow');
      const freshDefinition = content.items.get('ga_giant_axe');
      expect(repeatedDefinition).toBeDefined();
      expect(freshDefinition).toBeDefined();
      if (!repeatedDefinition || !freshDefinition) return;

      const repeated = createBaseItemInstance(repeatedDefinition, 'qa-repeated');
      const fresh = createBaseItemInstance(freshDefinition, 'qa-fresh');
      const history = {
        ...createEmptyMajorRewardHistory(),
        acquired: [
          {
            defId: repeated.defId,
            signature: itemPerformanceSignature(repeated),
            isUnique: true,
          },
        ],
        presentedSignatures: [itemPerformanceSignature(repeated)],
      };
      const player = {
        ...observation.player,
        equippedWeapon: repeated,
      };
      const common = {
        player,
        content,
        rewardHistory: history,
        source: 'boss' as const,
      };

      expect(
        getMajorRewardCandidateWeight({
          ...common,
          candidate: repeated,
          repeatWeighting: 'normal',
        }),
      ).toBeLessThan(1);
      expect(
        getMajorRewardCandidateWeight({
          ...common,
          candidate: repeated,
          repeatWeighting: 'uniform',
        }),
      ).toBe(1);
      expect(
        getMajorRewardCandidateWeight({
          ...common,
          candidate: fresh,
          repeatWeighting: 'uniform',
        }),
      ).toBeGreaterThan(1);
    });
});
