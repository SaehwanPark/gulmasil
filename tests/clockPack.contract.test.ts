import { expect, it } from 'vitest';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';

const content = getNodeContentPack();
const base = createNewRun('travel-1', content, undefined, 'deep_gauntlet');
const floor = getCurrentFloorState(base);
const potion = base.player.inventory[0];
const weapon = base.player.equippedWeapon;
const enemy = floor.enemies[0];
if (!potion || !weapon || !enemy) throw new Error('초기 장비와 적이 필요합니다');
const item = { ...weapon, id: 'offer' };
const shop = { id: 'shop', name: '상점', pos: base.player.pos, stock: [{ item, price: 5, sold: false }] };
const player = { ...base.player, hp: 1, gold: 5, pendingSkillChoices: [{ level: 2, choices: ['whirlwind'] }] };
const game = { ...base, player, floors: [{ ...floor, shop, enemies: [] }] };

/**
 * 거래 가능한 초기 상태에서 관리·현장 입력열을 검증해 실행한다.
 * @throws 입력 파싱이나 재생에 실패하면 중단한다.
 */
function play(inputs: unknown) {
  const result = replayClock(createExperimentalClock(game), clockTrace.parse(inputs), content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('물약은 100ms에 한 번만 소모하고 400ms까지 회복한다',
  /** 소모 전·효과 적용·회복 종료의 경계에서 한 번만 물약을 사용해야 한다. */
  () => {
    const input = { at: 0, command: 'submit', intent: { kind: 'field', action: { type: 'use_item', itemId: potion.id } } };
    const before = play([input, { at: 99, command: 'advance' }]);
    expect(before.game.player.inventory).toEqual([potion]);
    const after = play([input, { at: 100, command: 'advance' }]);
    expect(after.game.player.inventory).toEqual([]);
    expect(after.game.player.hp).toBeGreaterThan(1);
    expect(after.playerReadyAt).toBe(400);
    expect(after.game.turn).toBe(1);
  });

const paused = { at: 0, command: 'pause' };
const buy = { at: 0, command: 'manage', action: { type: 'buy_item', itemId: item.id } };
it('정지 중 구매·기술 학습과 슬롯 이동에는 시간이 들지 않고 재개 후 장착한다',
  /** 정지 중 관리 결과와 재개 후 장착 시각·다음 행동 가능 시각을 구분한다. */
  () => {
    const inputs = [
      paused, buy,
      { at: 0, command: 'manage', action: { type: 'learn_skill', skillId: 'whirlwind' } },
      { at: 0, command: 'manage', action: { type: 'equip_skill', skillId: 'whirlwind', slotIndex: 0 } },
      { at: 0, command: 'queue', intent: { kind: 'field', action: { type: 'equip_item', itemId: item.id } } },
    ];
    const state = play(inputs);
    const view = observeExperimentalClock(state, content).observation;
    expect(view.turn).toBe(0);
    expect(view.gold).toBe(0);
    expect(view.skills[0]?.id).toBe('whirlwind');
    expect(view.equipmentPreviews.some(
      /** 구입한 물품이 장비 비교 후보에 드는지 본다. */
      entry => entry.itemId === item.id)).toBe(true);
    const equipped = play([...inputs, { at: 0, command: 'resume' }, { at: 100, command: 'advance' }]);
    expect(equipped.game.player.equippedWeapon?.id).toBe(item.id);
    expect(equipped.playerReadyAt).toBe(600);
  });

it('정지로 시야 내 적의 거래·학습·교체 제한을 우회할 수 없다',
  /** 적이 보이면 정지 중에도 위험한 관리 행동이 거절돼야 한다. */
  () => {
    const danger = createExperimentalClock({ ...game, floors: [{ ...floor, shop, enemies: [{ ...enemy, pos: player.pos }] }] });
    for (const input of [buy,
      { at: 0, command: 'manage', action: { type: 'learn_skill', skillId: 'whirlwind' } },
      { at: 0, command: 'manage', action: { type: 'equip_skill', skillId: 'iron_guard', slotIndex: 0 } }]) {
      expect(replayClock(danger, clockTrace.parse([paused, input]), content)).toMatchObject({ ok: false, reason: 'cannot_rest_in_danger' });
    }
  });

it('공개 조우 선택지가 효과 시점에만 해결된다', /** 조우 선택 제출과 해결 사이에 공개 선택지가 유지되는지 본다. */ () => {
  const encounter = floor.encounters[0];
  if (!encounter) throw new Error('조우가 필요합니다');
  const initial = createExperimentalClock({ ...base, floors: [{ ...floor, enemies: [], encounters: [{ ...encounter, pos: player.pos }] }] });
  const choice = observeExperimentalClock(initial, content).observation.encounterChoicesHere[0];
  if (!choice) throw new Error('선택지가 필요합니다');
  const result = replayClock(initial, clockTrace.parse([
    { at: 0, command: 'submit', intent: { kind: 'field', action: { type: 'interact', choiceId: choice.id } } },
    { at: 100, command: 'advance' },
  ]), content);
  if (!result.ok) throw new Error(result.reason);
  expect(observeExperimentalClock(result.state, content).observation.encounterHere).toBeNull();
});

it('가방 만석에서 보상과 교환한 물건은 같은 시각 발밑에 남는다',
  /** 가방이 꽉 차면 교환으로 내려놓은 물품이 시간 소모 없이 발밑에 남는다. */
  () => {
    const inventory = Array.from({ length: 12 }, /** 교환할 물약을 칸별로 식별한다. */ (_, n) => ({ ...potion, id: 'bag-' + n }));
    const initial = createExperimentalClock({
      ...game, player: { ...player, inventory },
      pendingBossReward: { bossId: 'boss', bossName: '파수꾼', choices: [item] },
    });
    const claim = { at: 0, command: 'claim', index: 0 };
    expect(replayClock(initial, clockTrace.parse([claim]), content)).toMatchObject({ ok: true });
    const limited = createExperimentalClock({ ...initial.game, unlimitedInventory: false }, 9);
    expect(replayClock(limited, clockTrace.parse([claim]), content)).toMatchObject({ ok: false, reason: 'inventory_full' });
    const result = replayClock(limited, clockTrace.parse([{ ...claim, dropId: 'bag-2' }]), content);
    if (!result.ok) throw new Error(result.reason);
    const view = observeExperimentalClock(result.state, content).observation;
    expect(view.pendingBossReward).toBeNull();
    expect(view.inventory).toHaveLength(12);
    expect(view.inventory).toContainEqual(item);
    expect(view.itemsHere).toContainEqual(inventory[2]);
    expect(result.state.timeMs).toBe(0);
  });

it.each([
  ['iron_mace', 1.45, 360, 900], ['steel_spear', 1.2, 200, 600], ['rusty_dagger', 0.9, 130, 400],
] as const)('%s 비교 수치가 장착 후 실제 근접 준비와 주기에 일치한다',
  /** 근접 무기의 사거리와 예상 준비·주기를 실제 장착 후 판정과 대조한다. */
  (id, reach, impactMs, cycleMs) => {
    const definition = content.items.get(id);
    if (!definition) throw new Error(id);
    const candidate = createBaseItemInstance(definition, id);
    const initial = createExperimentalClock({ ...game, player: { ...player, inventory: [potion, candidate] } });
    const preview = observeExperimentalClock(initial, content).observation.meleeProfiles;
    expect(preview?.candidates.map(
      /** 가방과 상점에서 비교할 무기를 순서대로 읽는다. */
      entry => entry.itemId)).toEqual([id, item.id]);
    expect(preview?.candidates[0]).toMatchObject({ reach, impactMs, cycleMs });
    const result = replayClock(initial, clockTrace.parse([
      { at: 0, command: 'submit', intent: { kind: 'field', action: { type: 'equip_item', itemId: id } } },
      { at: 600, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: 0 } },
    ]), content);
    if (!result.ok) throw new Error(result.reason);
    const active = observeExperimentalClock(result.state, content);
    expect(active.observation.meleeArc.reach).toBe(reach);
    expect(active.attack?.impactAt).toBe(600 + impactMs);
    expect(active.playerReadyAt).toBe(600 + cycleMs);
  });

it('구형 타일 판정에는 방향 공격 비교를 제공하지 않는다', /** 구 규칙의 관찰에서 방향 공격 비교 정보가 없어야 한다. */ () => {
  expect(observeExperimentalClock({ ...createExperimentalClock(game), rules: 2 }, content).observation.meleeProfiles).toBeNull();
});
