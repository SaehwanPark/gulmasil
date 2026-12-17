import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { getReforgeShardValue } from '../src/engine/index.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, startAdventure, createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';

const content = getNodeContentPack();

it.each(['run', 'sneak'] as const)('수동 이동 %s 대조에서 보상으로 멈춘 뒤에도 공개 입력으로 같은 전투와 탈출을 재현한다',
  /** 보상으로 정지하는 장기 탐험을 이동 속도 조건별로 재생해 실제 종료 결과를 대조한다. */
  pace => {
    const seed = 'audit-0', scenario = 'crypt_relic', hero = 'pyromancer';
    const trial = simulateAdventure({ seed, scenario, hero, pace, rules: 29, policy: 'defensive', delay: 0 }, content, 650);
    expect(trial.metrics).toMatchObject({ moves: 0, status: 'victory', rewards: 1 });
    expect(trial.inputs.some(
      /** 잠행 비교에서 방향이 있는 잠행 입력이 실제로 포함됐는지 검사한다. */
      i => i.command === 'steer' && i.yaw !== null && i.sneak === (pace === 'sneak'))).toBe(true);
    const start = startAdventure(createNewRun(seed, content, undefined, scenario, hero), content, 29);
    const end = replayClock(start, [...trial.inputs, { at: trial.metrics.ms, command: 'advance' }], content);
    if (!end.ok) throw new Error(end.reason);
    expect(end.state.publicEvents).toEqual(trial.state.publicEvents);
    expect(end.state.game.status).toBe('victory');
  });

it.each([
  { scenario: 'golden_abyss', rules: 8, seed: 'audit-0' },
  { scenario: 'forgotten_kingdom', rules: 8, seed: 'audit-0' },
  { scenario: 'seven_citadels', rules: 8, seed: 'audit-0' },
  { scenario: 'seven_citadels', rules: 14, seed: 'storm-1' },
] as const)(
  '$scenario 규칙 $rules 전사 방어형 정책이 중간 저장 복원 뒤에도 같은 시각과 사건으로 탈출한다',
  { timeout: 30_000 },
    /** 같은 경로를 후반 전투 직전에 나눠 복원하고 연속 실행의 시각과 사건 순서에 대조한다. */
    ({ scenario, seed, rules }) => {
      const hero = 'warrior';
      const trial = simulateAdventure({ seed, hero, scenario, policy: 'defensive', delay: 0, rules }, content, 6000);
      expect(trial.metrics.status).toBe('victory');
      const inputs = clockTrace.parse(trial.inputs);
      // 방향키를 누른 채 저장하면 재개 시 해제된다. 전투 입력 직전에 정지한다.
      const split = inputs.findIndex(
        /** 이동 키를 누른 채 저장하지 않도록 중간 이후 첫 조준 명령을 경계로 잡는다. */
        (input, i) => i > inputs.length / 2 && input.command === 'submit' && input.intent.kind === 'aim');
      expect(split).toBeGreaterThan(0);
      const initial = startAdventure(createNewRun(seed, content, undefined, scenario, hero), content, rules);
      const first = replayClock(initial, inputs.slice(0, split), content);
      if (!first.ok) throw new Error(first.reason);
      const restored = decodeAdventure(encodeAdventure(first.state, 0, 0), content);
      if (!restored) throw new Error('캠페인 저장 복원 실패');
      const second = replayClock(restored.state, [
        { command: 'resume', at: restored.state.timeMs }, ...inputs.slice(split),
      ], content);
      if (!second.ok) throw new Error(second.reason);
      const end = advanceExperimentalClock(second.state, trial.metrics.ms, content);
      if (!end.ok) throw new Error(end.reason);
      expect(end.state.game.status).toBe('victory');
      expect(end.state.timeMs).toBe(trial.metrics.ms);
      expect(end.state.game.rng).toEqual(trial.state.game.rng);
      expect(end.state.publicEvents).toEqual(trial.state.publicEvents);
      const game = end.state.game;
      if (scenario === 'seven_citadels') {
        expect(game.collectedSeals).toHaveLength(4);
        const throne = getCurrentFloorState(game);
        const shrine = throne.encounters.find(
          /** 강화 마왕 제단의 실제 조우를 찾아 상호작용 가능 조건을 검사한다. */
          entry => entry.defId === 'sc_enhanced_demon_shrine');
        if (!shrine) throw new Error('마왕 제단 누락');
        const cleared = createExperimentalClock({ ...game, status: 'playing', player: { ...game.player, pos: shrine.pos } });
        expect(replayClock(cleared, [{ command: 'submit', at: 0, intent: {
          kind: 'field', action: { type: 'interact', choiceId: 'awaken_enhanced_demon' },
        } }], content)).toMatchObject({ ok: false, reason: 'invalid_command' });
        for (const floor of game.floors.filter(/** 군주 처치에 따라 인장을 주는 구역만 대조한다. */ f => f.grantsSealId)) {
          const boss = content.scenarios.get(scenario)?.graph?.nodes.find(
            /** 생성된 구역을 시나리오 그래프의 보스 정의와 연결한다. */
            n => n.id === floor.nodeId)?.bossEnemyId;
          const death = game.eventLog.findIndex(
            /** 해당 보스의 사망 사건 위치를 찾는다. */
            e => e.type === 'actor_died' && e.actorId.endsWith('-boss-' + boss));
          expect(death).toBeGreaterThan(0);
          expect(game.eventLog.findIndex(
            /** 같은 구역의 인장이 사망 사건보다 뒤에 기록됐는지 대조한다. */
            e => e.type === 'relic_collected' && e.relicName.endsWith(String(floor.grantsSealId))))
            .toBeGreaterThan(death);
        }
      }
    },
);

it('편도 관문은 확인 전 거부하고 준비 도중 저장해도 100ms에 한 번 열린다',
  /** 편도 확인 전의 실패와 확인 뒤 전환을 분리해 중간 복원 후에도 100ms에 한 번만 적용되는지 본다. */
  () => {
    const game = createNewRun('audit-0', content, undefined, 'forgotten_kingdom');
    const floor = getCurrentFloorState(game);
    const portal = floor.portals?.find(/** 양방향 연결을 제외해 확인이 필요한 관문을 선택한다. */ p => !p.bidirectional);
    if (!portal) throw new Error('편도 관문 없음');
    const clock = createExperimentalClock({ ...game, player: { ...game.player, pos: portal.pos },
      visible: floor.map.tiles.map(
        /** 편도 관문 판정에 탐색 상태가 영향을 주지 않도록 행을 복제한다. */
        row => row.map(
          /** 검증용 관문 장면의 각 칸을 탐색 완료로 표시한다. */
          () => true)) });
    const action = { type: 'travel_portal', portalId: portal.id };
    const submit = { at: 0, command: 'submit', intent: { kind: 'portal', action } };
    expect(replayClock(clock, clockTrace.parse([submit]), content)).toMatchObject({ ok: false, reason: 'confirmation_required' });
    const pending = replayClock(clock, clockTrace.parse([
      { ...submit, intent: { kind: 'portal', action: { ...action, confirmOneWay: true } } }, { at: 99, command: 'advance' },
    ]), content);
    if (!pending.ok) throw new Error(pending.reason);
    expect(pending.state.game.currentFloor).toBe(1);
    const restored = decodeAdventure(encodeAdventure(pending.state, 0, 0), content);
    if (!restored) throw new Error('관문 이동 복원 실패');
    const result = replayClock(restored.state, [{ at: 99, command: 'resume' }, { at: 100, command: 'advance' }], content);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.game.visitedNodeIds).toEqual([floor.nodeId, portal.targetNodeId]);
    expect(result.state.game.turn).toBe(1);
  });

it('거점 대장간은 조각 보상과 분해를 반영하고 같은 제작 기회를 두 번 쓸 수 없다',
  /** 조각을 얻고 분해·제작한 뒤 같은 대장간 제안을 재사용할 수 없는지 본다. */
  () => {
    const game = createNewRun('audit-0', content, undefined, 'seven_citadels');
    const floor = getCurrentFloorState(game);
    const forge = floor.forge;
    const offer = forge?.offers[0];
    const item = offer?.choices[0];
    if (!forge || !offer || !item) throw new Error('대장간 제작 후보 없음');
    const clock = createExperimentalClock({ ...game, player: { ...game.player, pos: forge.pos },
      floors: [{ ...floor, explored: floor.map.tiles.map(
        /** 제작 조건만 검사할 수 있게 지도 전체와 같은 크기로 탐색 행을 만든다. */
        row => row.map(
          /** 대장간 접근에 필요한 탐색 표시를 모든 칸에 채운다. */
          () => true)) }],
      pendingBossReward: { bossId: 'reward', bossName: '보상', choices: offer.choices, shardAlternative: offer.cost } });
    const craft = { at: 0, command: 'manage', action: { type: 'craft_forge_item', forgeId: forge.id, tier: offer.tier, itemId: item.id } };
    const result = replayClock(clock, clockTrace.parse([
      { at: 0, command: 'manage', action: { type: 'claim_boss_reward_shards' } },
      { at: 0, command: 'pause' }, craft, { at: 0, command: 'manage', action: { type: 'salvage_item', itemId: item.id } },
    ]), content);
    if (!result.ok) throw new Error(result.reason);
    const view = observeExperimentalClock(result.state, content).observation;
    expect(view.forgeHere?.remainingUses).toBe(0);
    expect(view.reforgeShards).toBe(getReforgeShardValue(item));
    expect(view.turn).toBe(0);
    expect(replayClock(result.state, clockTrace.parse([craft]), content).ok).toBe(false);
  });

it('규칙 28 이후 공개 정책은 교전 중 해금한 기술을 안전해진 뒤 학습하고 다음 층으로 간다',
  /** 교전 중 학습 거부를 반복하던 정책이 안전해지면 기술을 배우고 다음 층에 진입하는지 확인한다. */
  () => {
    const trial = simulateAdventure({
      seed: 'audit-0', scenario: 'deep_campaign', hero: 'warrior', policy: 'defensive', delay: 0, rules: 37,
    }, content, 320);
    expect(trial.metrics.learned).toBeGreaterThan(0);
    expect(trial.metrics.floor).toBeGreaterThan(1);
  });

it('사냥꾼이 16층에서 보이는 적과 투사체가 닿는 적을 구별해 보고를 탈출한다',
  { timeout: 30_000 },
  /** 적만 보이고 중간 사선이 끊긴 곳에 조준 사격을 반복하던 공개 정책의 재현이다. */
  () => {
    const { metrics } = simulateAdventure({
      scenario: 'golden_abyss', hero: 'ranger', seed: 'audit-22', policy: 'defensive', delay: 0, rules: 37,
    }, content, 6000);
    expect(metrics.status).toBe('victory');
    expect(metrics.shots).toBeGreaterThan(0);
  });

it('시야 밖의 적을 맞힌 뒤 휴식이 잠겼을 때 공개 수색 시각을 확인하며 진행한다',
  { timeout: 20_000 },
  /** 6층에서 보이는 적이 없어도 원거리 교전으로 휴식이 12번 연속 거부됐던 시드다. */
  () => {
    const { metrics } = simulateAdventure({ scenario: 'deep_campaign', seed: 'journey-13', hero: 'rogue',
      policy: 'defensive', gearPolicy: 'incidental', rules: 38, delay: 0 }, content, 1800);
    expect(metrics.floor).toBeGreaterThan(6);
  });
