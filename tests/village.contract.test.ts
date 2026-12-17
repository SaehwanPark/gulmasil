import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { manageClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
const run = createNewRun('storm-1', pack, undefined, 'seven_citadels');

it('재고와 제작 소진은 퇴각·저장 뒤에도 유지되고 미처치 귀환은 깃발을 올리지 않는다',
  /** 거점에서 구매와 제작 후 퇴각·복원을 거쳐 소진 표시와 미정복 상태를 검사한다. */
  () => {
    const state = startAdventure(run, pack);
    const { forge, shop } = getCurrentFloorState(state.game);
    const offer = forge?.offers[0], item = offer?.choices[0], stock = shop?.stock[0];
    if (!shop || !forge || !offer || !item || !stock) throw new Error('시설 누락');
    // 시설 이용 조건만 격리해 구매·제작 비용을 제공한다.
    const purchase = manageClock({ ...state, paused: true, game: { ...state.game,
      player: { ...state.game.player, pos: shop.pos, gold: stock.price }, reforgeShards: offer.cost } },
    { type: 'buy_item', itemId: stock.item.id }, pack);
    if (!purchase.ok) throw new Error(purchase.reason);
    const { game } = purchase.state;
    const craft = manageClock({ ...purchase.state, game: { ...game, player: { ...game.player, pos: forge.pos } } },
      { type: 'craft_forge_item', forgeId: forge.id, tier: offer.tier, itemId: item.id }, pack);
    if (!craft.ok) throw new Error(craft.reason);
    const back = visit(visit({ ...craft.state, paused: false }, 'sc_storm_1'), 'sc_hub');
    const restored = decodeAdventure(encodeAdventure(back, 0, 0), pack);
    if (!restored) throw new Error('광장 복원 실패');
    const hub = getCurrentFloorState(restored.state.game);
    expect(hub.shop?.stock[0]?.sold).toBe(true);
    expect(hub.forge?.remainingUses).toBe(0);
    const view = observeExperimentalClock(restored.state, pack).observation;
    expect(view.forgeSpent).toBe(true);
    expect(view.visiblePortals.filter(/** 처치 없이 정복 표시가 붙은 포탈을 걸러낸다. */ p => p.conquered)).toEqual([]);
    expect(view.visiblePortals.find(
      /** 인장 네 개를 요구할 마왕성 관문을 찾는다. */
      p => p.requiredSealCount)?.requiredSealCount).toBe(4);
    expect(startAdventure(run, pack, 12).game.floors[0]?.map.ground).toBeUndefined();
  });
