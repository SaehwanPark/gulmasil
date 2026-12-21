import { describe, expect, it } from 'vitest';
import { currentClockRules } from '../src/application/clockRules.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';
import { simulateRun } from '../tools/playtest.ts';

describe('헤드리스 잊힌 왕국 분기', /** 잊힌 왕국의 첫 분기 선택과 곁길 복귀 후 정책을 검사한다. */ () => {
  it('수몰 사원에서 복귀한 뒤 같은 입구로 반복해서 들어가지 않는다',
    /** 수몰 사원 복귀 후 방문 순서를 관문 진입까지 비교해 반복 왕복을 잡아낸다. */
    () => {
      const run = simulateRun(
        'forgotten_kingdom-issue136-search-3',
        'warrior',
        'aggressive',
        1600,
        'forgotten_kingdom',
        undefined,
        { firstRouteNodeId: 'fk_mine_1' },
      );
      expect(run.visitedNodeIds.slice(3, 6)).toEqual([
        'fk_lake',
        'fk_sunken_temple',
        'fk_royal_gate',
      ]);
    });

  it.each(['fk_mine_1', 'fk_crypt_1'])('같은 시드에서 지정한 첫 분기 %s를 따른다',
    /** 시드를 고정하고 요청한 첫 경로만 바꿔 실제 방문 순서를 비교한다. */
    (firstRouteNodeId) => {
      const run = simulateRun(
        'forgotten_kingdom-qa-p-eval-1',
        'warrior',
        'defensive',
        220,
        'forgotten_kingdom',
        undefined,
        { firstRouteNodeId },
      );

      expect(run.visitedNodeIds[1]).toBe(firstRouteNodeId);
    });
});

describe('헤드리스 일곱 성채 경로', /** 일곱 성채에서 봉인 해제 뒤 정책의 다음 목적지를 점검한다. */ () => {
  it('클래식에서 독사 성채의 적을 한 칸마다 놓쳐도 같은 두 칸만 왕복하지 않는다',
    /** 첫 군주 구역에 들어가는지 확인한다. 승패와 처치 순서는 고정하지 않는다. */
    () => {
      const run = simulateRun('siege-1', 'warrior', 'defensive', 500, 'seven_citadels', undefined,
        { citadelOrder: ['sc_viper_1'] });
      expect(run.visitedNodeIds).toContain('sc_viper_2');
    });

  it.each([
    { hero: 'warrior', seed: 'siege-4', order: ['storm', 'flame', 'gold', 'steel'], target: 'sc_demon_gate' },
    { hero: 'warrior', seed: 'siege-2', order: ['gold', 'bone', 'steel', 'storm'], target: 'sc_steel_1' },
    { hero: 'ranger', seed: 'siege-0', order: ['bone', 'storm', 'flame', 'gold'], target: 'sc_gold_2' },
  ])('모험 $seed에서 마지막으로 본 군주나 벽 너머의 적에게 길을 찾아 $target에 도달한다',
    { timeout: 20_000 },
    /** 가려진 군주와 막힌 대각선 양쪽에서 실제 공개 입력으로 다음 지역까지 진행한다. */
    ({ hero, seed, order, target }) => {
      const citadelOrder = order.map(/** 공개 관문을 고르는 순서만 지정한다. */ name => 'sc_' + name + '_1');
      const { state } = simulateAdventure({
        seed, hero, scenario: 'seven_citadels', policy: 'defensive', rules: currentClockRules, delay: 0, citadelOrder,
      }, getNodeContentPack(), 1800);
      expect(state.game.visitedNodeIds).toContain(target);
    });

  it('긴 묘랑을 돌다가 적을 놓쳐도 같은 네 칸을 되밟지 않고 성소에 도착한다', () => {
    const { state } = simulateAdventure({
      seed: 'sites-31', hero: 'warrior', scenario: 'seven_citadels', rules: 60, delay: 0, policy: 'defensive',
    }, getNodeContentPack(), 450);
    expect(state.game.visitedNodeIds).toContain('sc_bone_2');
  });

  it('모험에서 벽 너머로 번갈아 보이는 적을 따라 같은 복도를 왕복하지 않는다',
    /** 두 적 사이에서 우회를 취소하던 시드다. 전투의 승패와 무관하게 결정 상한까지 정체하지 않는다. */
    () => {
      const { metrics } = simulateAdventure({
        seed: 'audit-23', hero: 'pyromancer', scenario: 'seven_citadels', policy: 'defensive',
        rules: currentClockRules, delay: 0, citadelOrder: ['sc_viper_1', 'sc_flame_1'],
      }, getNodeContentPack(), 1400);
      expect(metrics.status).not.toBe('playing');
    });

  it('인장 넷을 모은 뒤 외성에서 거점으로 즉시 돌아가지 않고 옥좌를 탐색한다',
    /** 인장을 모은 뒤 외성에서 거점으로 되돌아가지 않고 마지막 옥좌로 향하는지 검사한다. */
    () => {
      const run = simulateRun(
        'seven_citadels-issue136-search-1',
        'warrior',
        'defensive',
        1300,
        'seven_citadels',
      );

      expect(run.collectedSealCount).toBeGreaterThanOrEqual(4);
      expect(run.visitedNodeIds.slice(-2)).toEqual(['sc_demon_gate', 'sc_demon_throne']);
    });
});

it('적을 놓친 클래식 정책이 상점과 계단 쪽으로만 되돌아가지 않는다',
  /** 황금의 심연 2층에서 방패병과 상점 사이의 무한 왕복을 재현한다. */
  () => {
    const result = simulateRun('detour-17', 'paladin', 'aggressive', 1200, 'golden_abyss', undefined,
      { skipSideRewards: true });
    expect(result.maxFloorReached).toBeGreaterThan(2);
  });
