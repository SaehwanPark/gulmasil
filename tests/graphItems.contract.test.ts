import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { serializeSave } from '../src/engine/save.ts';
import { createNewRun, getCurrentFloorState, MAX_INVENTORY_SIZE } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
const scenario = 'seven_citadels';
const game = createNewRun('storm-1', pack, undefined, scenario);

it('같은 깊이의 다른 성채는 물품을 구별하고 재방문 시에는 처음 번호를 유지한다',
  /** 생성 진단으로 거점 이동을 줄이되 관문·아이템 생성은 실제 전이를 사용한다. */
  () => {
    const first = visit(createExperimentalClock(game), 'sc_bone_1');
    const second = visit(visit(first, 'sc_hub'), 'sc_viper_1');
    const before = getCurrentFloorState(first.game);
    const after = getCurrentFloorState(second.game);
    expect(before.depth).toBe(after.depth);
    expect(before.groundItems.length).toBeGreaterThan(0);
    expect(after.groundItems.length).toBeGreaterThan(0);
    const ids = [...before.groundItems, ...after.groundItems].map(/** 깊이가 같은 양쪽 바닥을 합쳐 센다. */ e => e.item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const again = visit(visit(second, 'sc_hub'), 'sc_bone_1');
    expect(getCurrentFloorState(again.game).groundItems).toEqual(before.groundItems);
  });

/** 구 저장의 동일 번호 장비와 회복약을 격리한다. 가방 순서와 장비 능력은 복원 전후 같다. */
function duplicateBag() {
  const { equippedWeapon, inventory } = game.player;
  const potion = inventory[0];
  if (!potion || !equippedWeapon) throw new Error('시작 물품 누락');
  const id = 'f4-item-1';
  const items = [{ ...equippedWeapon, id }, { ...potion, id }];
  return { ...game, version: '2.80.0', player: { ...game.player, inventory: items } };
}

it('이전 클래식 저장에서 같은 번호였던 회복약만 소모하고 장비를 보존한다',
  /** 공개 가방에서 사용 명령을 선택해 결과와 재저장 안정성을 본다. */
  () => {
    const session = new GameSession('restore', pack);
    const loaded = session.loadSave(serializeSave(duplicateBag()));
    if (!loaded.ok) throw new Error(loaded.message);
    const [weapon, potion] = loaded.observation.player.inventory;
    if (!weapon || !potion) throw new Error('복원된 물품 누락');
    expect(weapon.id).not.toBe(potion.id);
    const second = session.loadSave(session.exportSave());
    if (!second.ok) throw new Error(second.message);
    expect(second.observation.player.inventory).toEqual([weapon, potion]);
    const used = session.act({ type: 'use_item', itemId: potion.id });
    if (!used.ok) throw new Error(used.message);
    expect(used.observation.player.inventory).toEqual([weapon]);
  });

it('구 모험의 물약 벨트와 발밑의 교환 대상을 분리하고 손상된 교환 번호는 거부한다',
  /** 입력 재생 표시가 없던 실제 규칙 37의 정지 저장 형식에 가방 만석과 바닥 교환을 구성한다. */
  () => {
    const base = duplicateBag();
    const potion = base.player.inventory[1];
    if (!potion) throw new Error('물약 누락');
    const inventory = [{ ...potion, id: 'spare' }, ...base.player.inventory, ...Array.from({ length: MAX_INVENTORY_SIZE - 3 },
      /** 나머지 슬롯은 모두 다른 물품이다. */ (_, i) => ({ ...potion, id: 'bag-' + i }))];
    const filled = startAdventure({ ...base, player: { ...base.player, inventory } }, pack);
    const slot = filled.loadout.belt[0];
    if (!slot) throw new Error('회복약 칸 누락');
    const belt = [{ ...slot, itemId: potion.id }, null, null, null];
    const floor = getCurrentFloorState(filled.game);
    const pos = filled.game.player.pos;
    const saved = { ...filled, loadout: { ...filled.loadout, belt }, rules: 37 as const, paused: true, lootIds: [potion.id],
      game: { ...filled.game, unlimitedInventory: false, floors: [{ ...floor, groundItems: [{ pos, item: potion }] }] } };
    expect(decodeAdventure(encodeAdventure({ ...saved, lootIds: ['missing'] }), pack)).toBeUndefined();
    const restored = decodeAdventure(encodeAdventure(saved), pack);
    if (!restored) throw new Error('교환 저장 복원 실패');
    const { state } = restored;
    const [spare, weapon, bottle] = state.game.player.inventory;
    const choice = observeExperimentalClock(state, pack).observation.lootChoice;
    if (!weapon || !bottle || !choice) throw new Error('교환 물품 누락');
    expect(new Set([weapon.id, bottle.id, choice.id]).size).toBe(3);
    expect(state.loadout.belt[0]?.itemId).toBe(bottle.id);
    const result = replayClock(state, [
      { command: 'loot', at: 0 },
      { command: 'resume', at: 0 },
      { command: 'submit', at: 0, intent: { kind: 'potion', slot: 0 } },
      { command: 'advance', at: 100 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.game.player.inventory).toHaveLength(MAX_INVENTORY_SIZE - 1);
    expect(result.state.game.player.inventory).toContainEqual(spare);
    expect(result.state.game.player.inventory).toContainEqual(weapon);
    expect(result.state.game.player.inventory).not.toContainEqual(bottle);
    expect(getCurrentFloorState(result.state.game).groundItems).toContainEqual({ item: choice, pos });
  });
