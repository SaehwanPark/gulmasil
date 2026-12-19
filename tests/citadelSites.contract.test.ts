import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { ledgeHint } from '../src/adventure/guidance.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { checkSite } from '../src/application/site.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();

it('외곽에서 성소로 건너가면 가운데 묘비가 해골왕의 시야를 차단하며 퇴각해도 미정복으로 남는다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels', 'ranger');
  const enter = (rules: 72 | 73) => visit(visit(startAdventure(game, pack, rules), 'sc_bone_1'), 'sc_bone_2');
  const before = getCurrentFloorState(enter(72).game);
  const state = enter(73);
  const field = getCurrentFloorState(state.game);
  expect(before.map.ground).toBeUndefined();
  expect(field.enemies.map(e => [e.id, e.kind, e.hp])).toEqual(before.enemies.map(e => [e.id, e.kind, e.hp]));
  const route = checkSite(field);
  // 같은 중심선에서 묘비 양쪽을 관찰한다. 접근할 때까지 군주 체력과 정체가 모두 가려진다.
  for (const y of [14, 11]) {
    const pos = { x: 13, y };
    expect(route.distance(pos)).toBeGreaterThan(0);
    const player = { ...state.game.player, pos };
    const visible = computeFov(field.map, pos, player.fovRadius);
    const view = observeExperimentalClock({ ...state, game: { ...state.game, player, visible }, position: pos }, pack);
    expect(Boolean(view.observation.visibleBoss)).toBe(y === 11);
    expect(view.observation.visibleEnemies.some(e => e.name.includes('해골왕'))).toBe(y === 11);
  }
  const hub = visit(state, 'sc_hub');
  expect(hub.game.collectedSeals).toEqual([]);
  const back = visit(visit(hub, 'sc_bone_1'), 'sc_bone_2');
  expect(getCurrentFloorState(back.game).map).toEqual(field.map);
  expect(back.game.player.pos).toEqual(field.map.startPos);
});

it.each([
  { seed: 'sites-64', seals: [], hp: 20, attack: 4 },
  { seed: 'sites-2', seals: ['seal_bone', 'seal_storm', 'seal_flame'], hp: 29, attack: 6 },
])('$seed의 방패병 없는 외곽에서도 두 명만 교대하고 출정 단계와 경험치 예산을 유지한다',
  ({ seed, seals, hp, attack }) => {
    const game = createNewRun(seed, pack, undefined, 'seven_citadels');
    // 단계 생성만 격리한다. 실제 인장과 거점 복귀는 공략 입력을 재생해 대조한다.
    const enter = (rules: 73 | 74) => {
      const hub = startAdventure(game, pack, rules);
      return visit({ ...hub, game: { ...hub.game, collectedSeals: seals } }, 'sc_steel_1');
    };
    const old = getCurrentFloorState(enter(73).game);
    const now = getCurrentFloorState(enter(74).game);
    expect(old.enemies.some(e => e.kind === 'shield_bearer')).toBe(false);
    expect(now.enemies.filter(e => e.kind === 'shield_bearer'))
      .toMatchObject([{ hp, attack, pos: { y: 24 } }, { hp, attack, pos: { y: 24 } }]);
    const budget = (field: typeof old) => field.enemies.map(e => [e.id, e.eliteTrait, e.xpValue, e.eliteTrait && e.kind]);
    expect(budget(now)).toEqual(budget(old));
  });

it('독사 외곽의 첫 구름은 공중에서도 중독시키고 양쪽 여울은 뛰지 않고도 지날 수 있다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels');
  const marsh = visit(startAdventure(game, pack, 77), 'sc_viper_1');
  const start = marsh.playerReadyAt;
  for (const side of [-1, 0, 1]) {
    const result = replayClock(marsh, [
      { command: 'steer', at: start, yaw: side * Math.PI / 2 },
      { command: 'steer', at: start + 1200, yaw: 0 },
      { command: 'jump', at: start + 1200, down: side === 0 },
      { command: 'advance', at: start + (side ? 2400 : 1200) + 300 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    const state = result.state;
    const view = observeExperimentalClock(state, pack).observation;
    expect(view.player.pos).toEqual({ x: 13 + 4 * side, y: 30 });
    expect(Boolean(state.air)).toBe(side === 0);
    expect(view.player.statuses.some(s => s.statusId === 'poisoned')).toBe(side === 0);
  }
});

it.each([
  ['sc_lord_viper', '여왕의 충격파'], ['poison_mushroom', '포자 폭발'], ['fire_elemental', '심연의 화염 폭발'],
] as const)('%s의 범위 예고는 공개 사건과 일치하며 규칙 76의 기록은 원래 이름을 쓴다', (kind, name) => {
  const base = createNewRun('warning', pack, undefined, 'seven_citadels');
  const game = makeOpenArena(base, { x: 5, y: 6 }, [{ ...makeEnemy('caster', 5, 4), kind }]);
  for (const rules of [76, 77] as const) {
    const result = replayClock(createExperimentalClock(game, rules), [{ command: 'advance', at: 800 }], pack);
    if (!result.ok) throw new Error(result.reason);
    const label = rules === 76 ? '심연의 화염 폭발' : name;
    expect(result.state.game.eventLog).toContainEqual(expect.objectContaining({ type: 'telegraph_started', label }));
    expect(observeExperimentalClock(result.state, pack).observation.visibleTelegraphs).toMatchObject([{ label }]);
  }
});

it('화염 성채에서 경사를 오르며 받은 첫 예고는 600ms 동안 옆으로 두 칸 걸으면 피한다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels');
  const slope = visit(startAdventure(game, pack, 78), 'sc_flame_1');
  const at = slope.playerReadyAt;
  const approach = replayClock(slope, [
    { command: 'steer', at, yaw: 0 }, { command: 'advance', at: at + 1200 },
  ], pack);
  if (!approach.ok) throw new Error(approach.reason);
  const view = observeExperimentalClock(approach.state, pack).observation;
  expect(ledgeHint(view, 0, 'Space')).toBeUndefined();
  expect(view.visibleTelegraphs).toMatchObject([
    { targetPos: { x: 14, y: 29 }, radius: 1, earliestImpactAt: at + 1800 },
  ]);
  for (const yaw of [null, Math.PI / 2, -Math.PI / 2]) {
    const result = replayClock(approach.state, [
      { command: 'steer', at: at + 1200, yaw }, { command: 'advance', at: at + 1800 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    const player = result.state.game.player;
    expect(Math.abs(player.pos.x - 14)).toBe(yaw === null ? 0 : 2);
    expect(player.hp < view.player.hp).toBe(yaw === null);
  }
});

it('망령이 돌아오는 동안 야영지를 조사하거나 석관 안쪽에서 한 차례 쉴 수 있다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels');
  const entry = visit(startAdventure(game, pack, 79), 'sc_wraith_1');
  expect(observeExperimentalClock(entry, pack).observation.encounters).toEqual([{ x: 20, y: 29 }]);
  const camp = replayClock(entry, [
    { command: 'steer', at: 300, yaw: 0 }, { command: 'steer', at: 1500, yaw: null },
    { command: 'steer', at: 2400, yaw: Math.PI / 2 }, { command: 'steer', at: 4200, yaw: null },
  ], pack);
  if (!camp.ok) throw new Error(camp.reason);
  expect(camp.state.game.player.hp).toBe(30);
  const supplies = replayClock(camp.state, [
    { command: 'submit', at: 4200, intent: { kind: 'field', action: { type: 'interact', choiceId: 'rest_camp' } } },
    { command: 'advance', at: 4500 },
  ], pack);
  if (!supplies.ok) throw new Error(supplies.reason);
  expect(supplies.state.game.player.inventory.map(item => item.defId))
    .toEqual(expect.arrayContaining(['greater_healing_potion', 'mana_potion']));
  expect(observeExperimentalClock(supplies.state, pack).observation.encounterHere).toBeNull();

  const intent = { kind: 'field', action: { type: 'rest_turn' } } as const;
  const rest = replayClock(camp.state, [
    { command: 'steer', at: 4200, yaw: 0 }, { command: 'steer', at: 5100, yaw: null },
    { command: 'submit', at: 6000, intent }, { command: 'advance', at: 6600 },
  ], pack);
  if (!rest.ok) throw new Error(rest.reason);
  expect(rest.state.game.player.hp).toBe(31);
  expect(replayClock(rest.state, [{ command: 'submit', at: 6600, intent }], pack))
    .toMatchObject({ ok: false, reason: 'cannot_rest_in_danger' });
});

it('황금 금고에는 원래 장비 중 희귀한 지팡이를 진열하고 기존 정예를 세운다', () => {
  const game = createNewRun('siege-1', pack, undefined, 'seven_citadels');
  const enter = (rules: 79 | 80) => getCurrentFloorState(visit(startAdventure(game, pack, rules), 'sc_gold_1').game);
  const old = enter(79), now = enter(80);
  expect(now.groundItems.map(e => e.item)).toEqual(old.groundItems.map(e => e.item));
  expect(now.groundItems.find(e => e.item.rarity === 'rare'))
    .toMatchObject({ item: { defId: 'apprentice_staff' }, pos: { x: 24, y: 23 } });
  const elite = old.enemies.find(e => e.eliteTrait);
  expect(now.enemies.find(e => e.eliteTrait)).toEqual({ ...elite, pos: { x: 23, y: 29 } });
});

it('무기고 선택 도중 복원하면 정예의 돌진을 피할 수 있고 재방문해도 보상은 한 번뿐이다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels');
  const entry = visit(startAdventure(game, pack, 80), 'sc_gold_1');
  const offer = replayClock(entry, [
    { command: 'steer', at: 300, yaw: -Math.PI / 2 }, { command: 'steer', at: 2100, yaw: 0 },
    { command: 'steer', at: 3300, yaw: null },
    { command: 'submit', at: 3450, intent: { kind: 'field', action: { type: 'interact', choiceId: 'search_armory' } } },
    { command: 'advance', at: 3550 },
  ], pack);
  if (!offer.ok) throw new Error(offer.reason);
  const loaded = decodeAdventure(encodeAdventure(offer.state), pack);
  if (!loaded) throw new Error('무기고 복원 실패');
  const reward = loaded.state.game.pendingBossReward;
  expect(reward?.choices).toHaveLength(3);
  expect(reward).toEqual(offer.state.game.pendingBossReward);
  expect(observeExperimentalClock(loaded.state, pack).observation.visibleTelegraphs)
    .toMatchObject([{ targetPos: { x: 9, y: 32 }, earliestImpactAt: 3900 }]);
  for (const yaw of [null, Math.PI / 2]) {
    const result = replayClock(loaded.state, [
      { command: 'claim', at: 3550, index: 0 }, { command: 'resume', at: 3550 },
      { command: 'steer', at: 3550, yaw },
      { command: 'steer', at: 4150, yaw: null },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.game.player.hp < 32).toBe(yaw === null);
    const back = visit(visit(result.state, 'sc_hub'), 'sc_gold_1');
    expect(back.game.player.equippedArmor).toEqual(reward?.choices[0]);
    expect(observeExperimentalClock(back, pack).observation.encounters).toEqual([]);
    expect(back.game.eventLog.filter(e => e.type === 'encounter_resolved' && e.choiceId === 'search_armory')).toHaveLength(1);
  }
});

it('외성은 네 번째 인장부터 열리고 입구 양옆에서 교전 전에 정비할 수 있다', () => {
  const hub = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels'), pack, 81);
  // 인장 수만 바꿔 같은 관문에서 진입을 시도한다. 외성 안에서는 두 시설까지 직접 걷는다.
  const seals = ['seal_bone', 'seal_steel', 'seal_storm', 'seal_viper'];
  const enter = (count: number) => visit({ ...hub, game: { ...hub.game, collectedSeals: seals.slice(0, count) } },
    'sc_demon_gate');
  expect(() => enter(3)).toThrow('gate_sealed');
  const entry = enter(4);
  const walk = (yaw: number) => {
    const result = replayClock(entry, [
      { command: 'steer', at: 300, yaw }, { command: 'steer', at: 1200, yaw: null },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    const view = observeExperimentalClock(result.state, pack).observation;
    expect(view.visibleEnemies).toHaveLength(0);
    expect(result.state.game.player.hp).toBe(entry.game.player.hp);
    return view;
  };
  expect(walk(-Math.PI / 2).forgeHere?.remainingUses).toBe(1);
  expect(walk(Math.PI / 2).shopHere?.stock.length).toBeGreaterThan(0);
});
