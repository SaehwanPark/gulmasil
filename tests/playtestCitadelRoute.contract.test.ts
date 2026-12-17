import { describe, expect, it } from 'vitest';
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
