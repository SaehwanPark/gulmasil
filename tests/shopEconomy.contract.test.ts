import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  createNewRun,
  deserializeSave,
  getItemBuyPrice,
  getItemSellPrice,
  MAX_INVENTORY_SIZE,
  rollEquipmentInstance,
  createRng,
  serializeSave,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('Campaign F: 골드 경제 · 던전 내 상점 · 원자적 거래 계약',
  /** 상점 배치와 가격 차이, 거래 거부 시 재고·잔액·턴의 보존을 검사한다. */
  () => {
    it('모든 구역(deep_campaign 2/6/10층)과 crypt_relic 2층에 유한 재고 상점이 배치된다',
      /** 두 캠페인의 지정 층에서 유한 재고가 실제로 공급되는지 본다. */
      () => {
        const camp = createNewRun('shop-camp', content, undefined, 'deep_campaign', 'warrior');
        expect(camp.floors[1]?.shop?.stock.length).toBeGreaterThanOrEqual(2);
        expect(camp.floors[5]?.shop?.stock.length).toBeGreaterThanOrEqual(2);
        expect(camp.floors[9]?.shop?.stock.length).toBeGreaterThanOrEqual(2);

        const shortRun = createNewRun('shop-short', content, undefined, 'crypt_relic', 'warrior');
        expect(shortRun.floors[1]?.shop?.stock.length).toBeGreaterThanOrEqual(2);
      });

    it('모든 아이템과 희귀도에서 판매가는 항상 구매가보다 낮아 무한 차익이 불가능하다',
      /** 정의와 희귀도 조합을 순회해 되팔기만으로 이익이 나는 조합을 찾는다. */
      () => {
        for (const def of content.items.values()) {
          const base = createBaseItemInstance(def, `chk-${def.id}`);
          expect(getItemSellPrice(base)).toBeLessThan(getItemBuyPrice(base));
          if (def.kind !== 'consumable') {
            const rare = rollEquipmentInstance(
              createRng('price-chk'),
              content,
              def,
              3,
              `rare-${def.id}`,
              'rare',
            ).item;
            expect(getItemSellPrice(rare)).toBeLessThan(getItemBuyPrice(rare));
          }
        }
      });

    it('구매/판매 시 잔액 부족·품절·가방 가득 참·교전 중·위치 이탈은 0턴/무변경 거부된다',
      /** 같은 거래에서 위치·전투·잔액·재고·가방 조건을 달리해 실패 시 상태가 보존되는지 확인한다. */
      () => {
        const base = createNewRun('shop-atomic', content, undefined, 'crypt_relic', 'warrior');
        const floor2 = base.floors[1]!;
        const shop = floor2.shop!;
        const firstItem = shop.stock[0]!;

        // 상점 위치가 아닐 때 거부
        const offShop: GameState = {
          ...base,
          currentFloor: 2,
          player: { ...base.player, gold: 500, pos: floor2.map.startPos },
          floors: [
            base.floors[0]!,
            { ...floor2, enemies: [] },
            ...base.floors.slice(2),
          ],
        };
        const rOff = stepGame(
          offShop,
          { type: 'buy_item', itemId: firstItem.item.id },
          content,
        );
        expect(rOff.ok).toBe(false);

        // 상점 위지만 시야에 적이 있으면 거부
        const enemy = {
          ...floor2.enemies[0]!,
          id: 'shop-blocker',
          pos: { x: shop.pos.x + 1, y: shop.pos.y },
        };
        const onShopDanger: GameState = {
          ...offShop,
          visible: offShop.visible.map(
            /** 거래 가능 여부와 별개로 대상이 드러나는 가시성 격자를 만든다. */
            (row) => row.map(
              /** 주변 적과 상점 칸을 모두 보이게 한다. */
              () => true)),
          player: { ...offShop.player, pos: shop.pos },
          floors: [
            base.floors[0]!,
            { ...floor2, enemies: [enemy] },
            ...base.floors.slice(2),
          ],
        };
        const rDanger = stepGame(
          onShopDanger,
          { type: 'buy_item', itemId: firstItem.item.id },
          content,
        );
        expect(rDanger.ok).toBe(false);
        if (!rDanger.ok) expect(rDanger.reason).toBe('cannot_rest_in_danger');

        // 안전 상점 위에서 골드 부족 거부
        const poorState: GameState = {
          ...offShop,
          player: { ...offShop.player, pos: shop.pos, gold: 0 },
        };
        const rPoor = stepGame(
          poorState,
          { type: 'buy_item', itemId: firstItem.item.id },
          content,
        );
        expect(rPoor.ok).toBe(false);
        if (!rPoor.ok) expect(rPoor.reason).toBe('insufficient_resource');

        // 가방 가득 참 거부
        const fullBag = Array.from({ length: MAX_INVENTORY_SIZE },
          /** 구매 전 가방 한도를 채울 서로 다른 물약 개체를 만든다. */
          (_, i) => ({
            id: `bag-${i}`,
            defId: 'healing_potion',
            name: '치유 물약',
            kind: 'consumable' as const,
            description: 'HP 10 회복',
          }));
        const fullState: GameState = {
          ...offShop,
          player: { ...offShop.player, pos: shop.pos, gold: 500, inventory: fullBag },
        };
        const rFull = stepGame(
          fullState,
          { type: 'buy_item', itemId: firstItem.item.id },
          content,
        );
        expect(rFull.ok).toBe(false);
        if (!rFull.ok) expect(rFull.reason).toBe('inventory_full');

        // 정상 구매 (0턴, 골드 차감, 품절 처리) 및 품절 재구매 거부
        const richState: GameState = {
          ...offShop,
          player: { ...offShop.player, pos: shop.pos, gold: 200 },
        };
        const bought = stepGame(
          richState,
          { type: 'buy_item', itemId: firstItem.item.id },
          content,
        );
        expect(bought.ok).toBe(true);
        if (!bought.ok) return;
        expect(bought.state.turn).toBe(richState.turn);
        expect(bought.state.player.gold).toBe(200 - firstItem.price);
        expect(bought.state.floors[1]!.shop!.stock[0]!.sold).toBe(true);

        const rebought = stepGame(
          bought.state,
          { type: 'buy_item', itemId: firstItem.item.id },
          content,
        );
        expect(rebought.ok).toBe(false);

        // 판매 (0턴, 구매가보다 적은 골드 획득) 및 저장 왕복 보존
        const sold = stepGame(
          bought.state,
          { type: 'sell_item', itemId: firstItem.item.id },
          content,
        );
        expect(sold.ok).toBe(true);
        if (!sold.ok) return;
        expect(sold.state.player.gold).toBe(
          200 - firstItem.price + getItemSellPrice(firstItem.item),
        );

        const loaded = deserializeSave(serializeSave(sold.state));
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) return;
        expect(loaded.state.player.gold).toBe(sold.state.player.gold);
        expect(loaded.state.floors[1]!.shop!.stock[0]!.sold).toBe(true);
      });
  });
