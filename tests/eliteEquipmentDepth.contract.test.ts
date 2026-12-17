import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  getCurrentFloorState,
  stepGame,
} from '../src/engine/index.ts';

describe('정예 장비 진행 단계 계약', /** 정예 전리품과 일반 공급에서 현재 진행 단계를 앞서는 장비가 생성되는지 검사한다. */ () => {
  it('1층 정예는 기본 정의의 minDepth가 지난 장비를 떨어뜨리지 않는다',
    /** 첫 층의 같은 정예를 반복 처치해 보상의 희귀도와 기본 정의의 최소 단계·결정성을 대조한다. */
    () => {
      const content = getNodeContentPack();
      const base = createNewRun(
        'elite-early-1',
        content,
        undefined,
        'deep_campaign',
        'warrior',
      );
      const floor = getCurrentFloorState(base);
      const adjacentTiles = [
        { dir: 'n' as const, x: base.player.pos.x, y: base.player.pos.y - 1 },
        { dir: 'e' as const, x: base.player.pos.x + 1, y: base.player.pos.y },
        { dir: 's' as const, x: base.player.pos.x, y: base.player.pos.y + 1 },
        { dir: 'w' as const, x: base.player.pos.x - 1, y: base.player.pos.y },
      ];
      const target = adjacentTiles.find(
        /** 벽이나 특수 타일을 피해서 정예를 놓을 인접 칸을 정한다. */
        (candidate) => floor.map.tiles[candidate.y]?.[candidate.x] === 'floor',
      );
      const template = floor.enemies[0];

      expect(floor.depth).toBe(1);
      expect(target).toBeDefined();
      expect(template).toBeDefined();
      if (!target || !template) return;

      const elite = {
        ...template,
        id: 'repro-elite',
        pos: { x: target.x, y: target.y },
        hp: 1,
        maxHp: 1,
        level: 1,
        tier: 'elite' as const,
        eliteTrait: 'berserk' as const,
        isBoss: false,
      };
      const state = {
        ...base,
        floors: [{ ...floor, enemies: [elite] }, ...base.floors.slice(1)],
      };

      const result = stepGame(
        state,
        { type: 'use_skill', skillId: 'cleave_strike', target: elite.pos },
        content,
      );
      const repeated = stepGame(
        state,
        { type: 'use_skill', skillId: 'cleave_strike', target: elite.pos },
        content,
      );

      expect(result.ok).toBe(true);
      expect(repeated).toEqual(result);
      if (!result.ok) return;
      const drop = getCurrentFloorState(result.state).groundItems.find(
        /** 기존 바닥 물품과 정예 처치로 생긴 장비를 ID로 구분한다. */
        (groundItem) => groundItem.item.id === 'elite-drop-repro-elite',
      );
      expect(drop).toBeDefined();
      if (!drop) return;
      const def = content.items.get(drop.item.defId);
      expect(def?.isUnique).not.toBe(true);
      expect(def?.minDepth).toBeLessThanOrEqual(floor.equipmentStage ?? floor.depth);
      expect(['magic', 'rare']).toContain(drop.item.rarity);
    });

  it('일반 바닥과 상점 장비는 비고유 기본 정의만 현재 공급 단계까지 제공한다',
    /** 바닥과 상점에서 얻는 일반 장비의 고유 여부와 공급 단계를 같은 기준으로 확인한다. */
    () => {
      const content = getNodeContentPack();
      const run = createNewRun(
        'standard-gear-stage-1',
        content,
        undefined,
        'deep_campaign',
        'warrior',
      );

      for (const floor of run.floors) {
        const stage = floor.equipmentStage ?? floor.depth;
        const supplied = [
          ...floor.groundItems.map(/** 바닥 좌표를 제외하고 장비 정의를 대조할 개체를 읽는다. */ (groundItem) => groundItem.item),
          ...(floor.shop?.stock
            .filter(
              /** 상점 재고 중 무기와 방어구만 시험 대상으로 고른다. */
              (stock) => stock.item.kind === 'weapon' || stock.item.kind === 'armor')
            .map(/** 가격 정보 대신 실제 품목으로 공급 조건을 대조한다. */ (stock) => stock.item) ?? []),
        ];
        for (const item of supplied) {
          const def = content.items.get(item.defId);
          expect(def?.isUnique).not.toBe(true);
          expect(def?.minDepth).toBeLessThanOrEqual(stage);
        }
      }
    });
});
