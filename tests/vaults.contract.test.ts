import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { itemPerformanceSignature } from '../src/engine/loot.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { walking } from '../src/application/fieldPlan.ts';
import { raidInputs } from '../tools/stroll/raid.ts';
import { follow } from '../tools/stroll/return.ts';
import { travel } from '../tools/stroll/travel.ts';

const pack = getNodeContentPack();
type Input = Parameters<typeof replayClock>[1][number];
/**
 * 보관소 입력을 순서대로 재생한다.
 * @throws 실패한 입력의 사유와 위치를 함께 알린다.
 */
function play(start: ExperimentalClockState, ...inputs: Input[]) {
  const result = replayClock(start, inputs, pack);
  if (!result.ok) throw new Error(result.reason + ' ' + result.index);
  return result.state;
}

/**
 * 영웅과 장비 부위에 맞는 중정 보관소의 목표와 침투 계획을 마련한다.
 * @throws 해당 물품이 없으면 중단한다.
 */
function practice(hero: string, gear: 'weapon' | 'armor') {
  const initial = startAdventure(createNewRun('field-1', pack, undefined, 'practice_02', hero), pack);
  const field = getCurrentFloorState(initial.game);
  const prize = field.groundItems.find(/** 침투할 보관소의 물품을 부위로 고른다. */ e => e.item.kind === gear);
  if (!prize) throw new Error('보물 누락');
  const plan = raidInputs(0, field.map.startPos, prize.pos, 'court');
  /** 지정한 밀리초 직전까지 입력을 적용하고 그 시각으로 진행한다. */
  const until = (at: number) => play(initial, ...plan.inputs.filter(
    /** 경계 시각에 제출할 입력은 다음 구간에 남긴다. */
    i => i.at < at), { command: 'advance', at });
  return { initial, field, plan, until, prize };
}

it('첫 단을 걷거나 턱에서 손을 놓으면 지붕에 닿지 않고, 다시 뛰면 올라설 수 있다',
  /** 걷기와 턱 놓기의 실패를 확인한 뒤 재도약으로 피해 없이 보급을 얻어야 한다. */
  () => {
    const { field, until, plan } = practice('orc', 'weapon');
    const loft = field.groundItems.find(/** 지붕까지 올랐는지 판단할 보급품을 찾는다. */ i => i.item.id === 'court-loft');
    if (!loft) throw new Error('지붕 보급 누락');
    const ground = walking(field.map, field.map.startPos);
    expect(ground.distance(loft.pos)).toBe(-1);
    const normal = play(until(plan.launch), { command: 'advance', at: plan.launch + 900 });
    expect(Math.abs(normal.game.player.pos.x - field.map.startPos.x)).toBe(21);
    const at = plan.second + 250;
    const hanging = until(at);
    expect(hanging.air?.grip?.target).toEqual(loft.pos);
    const drop = play(hanging, { at, command: 'jump', down: false }, { at: at + 600, command: 'advance' });
    expect(drop.air).toBeUndefined();
    expect(drop.game.player.pos).not.toEqual(loft.pos);
    const retry = play(drop, { at: at + 600, command: 'jump', down: true }, { at: at + 1500, command: 'advance' });
    expect(retry.game.player.inventory.some(
      /** 재도약 뒤 지붕 물품이 가방에 들어왔는지 확인한다. */
      e => e.id === loft.item.id)).toBe(true);
    expect(retry.game.player.hp).toBe(hanging.game.player.hp);
  });

it.each(['orc', 'goblin_archer', 'fire_elemental'])('%s는 두 보관소의 경비를 남기고 저장·복원 후에도 장비를 한 번만 얻는다',
  /** 두 보관소에서 시야에 따른 장비 정보와 복원 후 획득 횟수·경비 수를 비교한다. */
  hero => {
    for (const gear of ['weapon', 'armor'] as const) {
      const { field, initial, until, plan, prize } = practice(hero, gear);
      /** 보관소에 접근한 시점별 공개 관찰을 구한다. */
      const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;
      expect(view(initial).loot.some(/** 출발부터 희귀 전리품이 노출되는지 검사한다. */ i => i.rarity === 'rare')).toBe(false);
      /** 해당 보관소 장비의 교체 미리보기만 찾는다. */
      const preview = (state: ExperimentalClockState) => view(state).equipmentPreviews.find(
        /** 비교 대상 물품 ID와 일치하는 후보를 고른다. */
        p => p.itemId === prize.item.id);
      expect(preview(initial)).toBeUndefined();
      const ledge = until(plan.edge);
      const known = view(ledge).loot.find(/** 턱에서 처음 보이는 희귀 장비를 확인한다. */ i => i.rarity === 'rare');
      expect(known?.prize).toEqual(prize.item);
      expect(preview(ledge)?.slot).toBe(gear);
      const officer = view(ledge).visibleEnemies.find(/** 경비 대장의 등급을 보관소별로 대조한다. */ e => e.rank === 'captain');
      expect(officer?.tier).toBe(gear === 'armor' ? 'boss' : 'elite');
      expect(view(ledge).gateSealed).toBe(false);
      const got = until(plan.pickup);
      expect(view(got)[gear]?.id).toBe(prize.item.id);
      expect(view(got).combat[gear === 'weapon' ? 'power' : 'defense'])
        .toBeGreaterThan(view(initial).combat[gear === 'weapon' ? 'power' : 'defense']);
      const recovered = decodeAdventure(encodeAdventure(got), pack);
      if (!recovered) throw new Error('장비 복원 누락');
      const back = play(recovered.state, { command: 'resume', at: plan.pickup }, ...plan.inputs.filter(
        /** 획득 시점부터 남은 복귀 입력만 재생한다. */
        i => i.at >= plan.pickup));
      const departed = getCurrentFloorState(back.game);
      expect(back.game.player.pos).toEqual(field.map.startPos);
      expect(departed.enemies).toHaveLength(field.enemies.length);
      expect(departed.groundItems.some(
        /** 얻은 장비가 바닥에 중복으로 남았는지 검사한다. */
        e => e.item.id === prize.item.id)).toBe(false);
      expect(back.publicEvents.filter(
        /** 목표 장비의 획득 사건만 센다. */
        e => e.type === 'item_picked_up' && e.itemId === prize.item.id)).toHaveLength(1);
      expect(view(back)[gear]?.id).toEqual(prize.item.id);
    }
  });

it('중정에서 얻은 창의 좁고 빠른 공격은 감옥과 마지막 수호자까지 이어진다',
  /** 중정의 창을 들고 진행해 감옥과 마지막 수호자까지 공격 폭과 주기를 비교한다. */
  () => {
    const { initial, state, summary } = travel({ classId: 'orc', route: 'armory', aim: 'body', seed: 'route-1' }, pack);
    expect(summary.stages[2]?.weapon).toBe('steel_spear');
    expect(summary.stop).toBe('victory');
    const before = observeExperimentalClock(initial, pack).observation.meleeProfiles?.current;
    const after = observeExperimentalClock(state, pack).observation.meleeProfiles?.current;
    if (!before || !after) throw new Error('근접 공격 정보 누락');
    expect(after.halfAngle).toBeLessThan(before.halfAngle);
    expect(after.cycleMs).toBeLessThan(before.cycleMs);
  });

it.each(['orc', 'goblin_archer', 'fire_elemental', 'rogue', 'paladin'])('%s의 연속 전장에서 같은 장비를 반복하지 않고 과거 저장은 원래 조합을 쓴다',
  /** 열 전장의 장비 다양성과 규칙 35의 이전 조합을 함께 검증한다. */
  hero => {
    const game = createNewRun('field-1', pack, undefined, 'hell_stroll', hero);
    /** 전장 순서대로 희귀 무기와 방어구 조합을 추출한다. */
    const rewards = (state: ExperimentalClockState) => state.game.floors.map(
      /** 한 전장의 두 보관소를 같은 순서로 조사한다. */
      floor =>
        (['weapon', 'armor'] as const).map(/** 부위별 보상의 종류를 식별한다. */ kind => {
          const prize = floor.groundItems.find(
            /** 해당 부위의 희귀 장비를 고른다. */
            g => g.item.kind === kind && g.item.rarity === 'rare');
          if (!prize) throw new Error('외곽 장비 누락');
          return itemPerformanceSignature(prize.item);
        }));
    const current = startAdventure(game, pack);
    const sets = rewards(current);
    expect(new Set(sets.map(/** 조합 중복을 판별할 비교 문자열을 만든다. */ pair => JSON.stringify(pair))).size).toBe(10);
    for (const [i, pair] of sets.entries()) {
      if (i > 0) pair.forEach(
        /** 직전 전장의 같은 부위와 겹치지 않는지 검사한다. */
        (item, slot) => expect(item).not.toBe(sets[i - 1]?.[slot]));
    }
    const prior = decodeAdventure(encodeAdventure(startAdventure(game, pack, 35)), pack);
    if (!prior) throw new Error('규칙 35 복원 실패');
    expect(rewards(prior.state)).toEqual(sets.map(/** 과거 규칙의 전 층에 동일한 중정 조합을 기대한다. */ () => sets[1]));
  });

it('장비를 남기고 돌아오면 지도 기억에 바닥만 남고 교체 후보도 사라진다',
  /** 습득하지 않고 시야를 벗어나면 바닥 기억만 남고 장비 정보는 사라져야 한다. */
  () => {
    const { plan, until, prize } = practice('orc', 'weapon');
    const at = plan.edge;
    const retreat = play(until(at),
      { command: 'look', at, yaw: Math.PI, pitch: 0 }, { command: 'steer', at, yaw: Math.PI },
      { command: 'look', at: at + 300, yaw: Math.PI / 2, pitch: 0 },
      { command: 'steer', at: at + 300, yaw: Math.PI / 2 }, { command: 'advance', at: at + 3900 });
    const view = observeExperimentalClock(retreat, pack).observation;
    expect(getCurrentFloorState(retreat.game).groundItems).toContainEqual(prize);
    expect(view.tiles[prize.pos.y]?.[prize.pos.x]).toBe('floor');
    expect(view.loot.some(/** 전리품에 보관소 보상이 남았는지 본다. */ i => i.prize?.id === prize.item.id)).toBe(false);
    expect(view.equipmentPreviews.some(/** 시야 밖 장비의 교체 미리보기를 검사한다. */ p => p.itemId === prize.item.id)).toBe(false);
    expect(view.meleeProfiles?.candidates.some(
      /** 근접 공격 비교 후보에도 같은 ID가 남는지 본다. */
      p => p.itemId === prize.item.id)).toBe(false);
  });

it.each(['inputs', 'retreat'] as const)('감옥에서 경비를 뚫고 귀환한다 (%s)', path => {
  const start = startAdventure(createNewRun('route-1', pack, undefined, 'practice_03', 'orc'), pack, 83);
  const field = getCurrentFloorState(start.game);
  const prize = field.groundItems.find(item => item.item.kind === 'armor' && item.item.rarity === 'rare');
  if (!prize) throw new Error('방어구 보관소 누락');
  const entry = field.map.startPos;
  const plan = raidInputs(0, entry, prize.pos, 'prison');
  const { prefix, stops } = plan.home(path);
  const trace = follow(start, pack, stops, prefix);
  const view = observeExperimentalClock(play(start, ...trace.inputs), pack).observation;
  expect(trace.arrived).toBe(true);
  expect(Math.hypot(view.position.x - entry.x, view.position.y - entry.y)).toBeLessThanOrEqual(.15);
  expect(view.armor?.id === prize.item.id).toBe(path === 'inputs');
});
