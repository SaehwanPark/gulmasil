import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { advanceExperimentalClock, createExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';

const content = getNodeContentPack();

it.each([57, 58] as const)('규칙 %i · 층 밖에서 적 준비·화상·재출현은 동결되고 플레이어 효과는 계속된다',
  /** 계단 왕복 중 플레이어 화상만 계속되고 떠난 층의 적 일정과 재출현은 멈춰야 한다. */
  rules => {
    const game = createNewRun('clock-return', content, undefined, 'deep_campaign');
    const floor = getCurrentFloorState(game);
    const stairs = floor.map.stairsDownPos;
    const enemy = floor.enemies[0];
    if (!stairs || !enemy) throw new Error('계단과 적이 필요합니다');
    const burning = [{ statusId: 'burning', remainingTurns: 2 }];
    const initial = createExperimentalClock({
      ...game, player: { ...game.player, pos: stairs, statuses: burning },
      floors: [{ ...floor, enemies: [{ ...enemy, hp: 20, maxHp: 20, eliteTrait: undefined, statuses: burning }] },
        ...game.floors.slice(1).map(/** 다른 층의 적을 비워 층간 효과를 분리한다. */ (other) => ({ ...other, enemies: [] }))],
    }, rules);
    /**
     * 이동 효과가 발생할 시각까지 시계를 진행한다.
     * @throws 진행 불가 시 거부 사유를 알린다.
     */
    function advance(state: typeof initial, time: number) {
      const result = advanceExperimentalClock(state, time, content);
      if (!result.ok) throw new Error(result.reason);
      return result.state;
    }
    const pursuing = { ...initial, trail: [{ depth: 1, ...game.player.pos }, { depth: 1, ...stairs }], enemies: initial.enemies.map(/** 적이 시각 0에 계단 위 플레이어를 본 상태로 설정한다. */ entry => ({
      ...entry, sighting: { pos: stairs, at: 0 },
    })) };
    const down = submitClockIntent(pursuing, { kind: 'descend' }, content);
    if (!down.ok) throw new Error(down.reason);
    expect(advance(down.state, 99).game.currentFloor).toBe(1);
    const away = advance(down.state, 1500);
    expect(away.game.currentFloor).toBe(2);
    expect(away.game.player.hp).toBe(game.player.hp - 6);
    const up = submitClockIntent(away, { kind: 'ascend' }, content);
    if (!up.ok) throw new Error(up.reason);
    const back = advance(up.state, 2099);
    expect(back.game.currentFloor).toBe(1);
    expect(back.trail?.filter(/** 돌아온 계단이 첫 표식이 되고 이전 입구의 발자취도 남는다. */
      p => p.depth === 1)).toEqual([{ depth: 1, ...stairs }, { depth: 1, ...game.player.pos }]);
    expect(back.enemies[0]?.at).toBe(2100);
    expect(back.enemies[0]?.sighting).toEqual({ pos: stairs, at: 1500, ...(rules >= 58 && { lostAt: 1600 }) });
    expect(back.respawnTickAt).toBe(2100);
    expect(getCurrentFloorState(back.game).enemies[0]?.hp).toBe(20);
    const tick = advance(back, 2100);
    expect(getCurrentFloorState(tick.game).enemies[0]?.hp).toBe(17);
    expect(tick.enemies[0]?.phase).toBe('impact');
    expect(getCurrentFloorState(tick.game).respawnTurnCounter).toBe(1);
  });
