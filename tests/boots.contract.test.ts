import { expect, it } from 'vitest';
import { encodeAdventure, decodeAdventure } from '../src/application/adventureSave.ts';
import { upgrade } from '../src/application/clockLoot.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { findKnownPath, projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import { createNewRun } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
it.each([...pack.classes.keys()])('%s 은광의 부유 길은 장비와 공개된 지형을 함께 검사한다',
  /** 모든 직업에서 장화 착용 전후의 은광 경로와 실제 이동을 대조하고 부유 중 저장 복원과 교체 거부를 확인한다. */
  hero => {
    const initial = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march', hero), pack);
    const mine = ['road', 'village', 'silver'].reduce(
      /** 도로와 마을을 지정된 순서로 거쳐 같은 은광 입구에 도착한다. */
      (state, id) => visit(state, id, pack), initial);
    const def = pack.items.get('floating_boots');
    if (!def) throw new Error('장화 누락');
    const item = createBaseItemInstance(def, 'boots');
    const player = mine.game.player;
    const state = { ...mine, game: { ...mine.game, player: { ...player, inventory: [...player.inventory, item] } } };
    const at = state.playerReadyAt;
    const move = { command: 'submit', intent: { kind: 'move', dir: 'n' } } as const;
    const dest = { x: 10, y: 17 };
    expect(findKnownPath(projectObservation(state.game, pack), dest)).toBeNull();
    expect(replayClock(state, [{ ...move, at }, { ...move, at: at + 350 }], pack)).toMatchObject({ ok: false, reason: 'blocked_by_wall' });
    const equipped = replayClock(state, [
      { command: 'submit', at, intent: { kind: 'field', action: { type: 'equip_item', itemId: item.id } } },
      { command: 'advance', at: at + 650 },
    ], pack);
    if (!equipped.ok) throw new Error(equipped.reason);
    expect(findKnownPath(projectObservation(equipped.state.game, pack), dest)).toHaveLength(2);
    const crossed = replayClock(equipped.state, [
      { ...move, at: at + 650 }, { ...move, at: at + 1000 }, { command: 'advance', at: at + 1350 },
    ], pack);
    if (!crossed.ok) throw new Error(crossed.reason);
    const game = crossed.state.game;
    expect(game.player.pos).toEqual(dest);
    expect(game.player.hp).toBe(player.hp);
    expect(decodeAdventure(encodeAdventure(crossed.state, 0, 0), pack)?.state.game.player.pos).toEqual(dest);
    const armor = game.player.inventory.find(
      /** 부유 지형 위에서 장화를 벗는 명령을 시험할 다른 방어구를 찾는다. */
      i => i.kind === 'armor');
    if (!armor) throw new Error('교체할 방어구 누락');
    expect(upgrade(game, armor, pack, crossed.state.rules).player.equippedArmor).toEqual(item);
    const change = { kind: 'field', action: { type: 'equip_item', itemId: armor.id } } as const;
    expect(replayClock(crossed.state, [{ command: 'submit', at: at + 1350, intent: change }], pack))
      .toMatchObject({ ok: false, reason: 'item_not_equippable' });
  });

it('은광의 장화 건널목 뒤 두 번째 턱은 장화 없이도 별도 점프로 앞지른다', () => {
  const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
  const mine = ['road', 'village', 'silver'].reduce((s, id) => visit(s, id, pack), start);
  const at = mine.playerReadyAt;
  const approach = { command: 'steer', at, yaw: 0 } as const;
  const walk = replayClock(mine, [approach, { command: 'advance', at: at + 900 }], pack);
  if (!walk.ok) throw new Error(walk.reason);
  expect(walk.state.game.player).toMatchObject({ pos: { x: 10, y: 17 }, hp: mine.game.player.hp - 4 });

  const takeoff = replayClock(mine, [approach, { command: 'jump', down: true, at },
    { command: 'jump', down: false, at }, { command: 'advance', at: at + 1600 }], pack);
  if (!takeoff.ok) throw new Error(takeoff.reason);
  for (const jump of [false, true]) {
    const crossed = replayClock(takeoff.state, [
      { command: 'jump', down: jump, at: at + 1600 }, { command: 'advance', at: at + 2100 },
    ], pack);
    if (!crossed.ok) throw new Error(crossed.reason);
    expect(crossed.state.game.player).toMatchObject({ pos: { x: 10, y: jump ? 12 : 13 }, hp: mine.game.player.hp });
    expect(crossed.state.air).toBeUndefined();
  }
});
