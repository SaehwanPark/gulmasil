import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { advanceExperimentalClock, createExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';

const content = getNodeContentPack();

it('층 밖에서 적 준비·화상·재출현은 동결되고 플레이어 효과는 계속된다', () => {
  const game = createNewRun('clock-return', content, undefined, 'deep_campaign');
  const floor = getCurrentFloorState(game);
  const stairs = floor.map.stairsDownPos;
  const enemy = floor.enemies[0];
  if (!stairs || !enemy) throw new Error('계단과 적이 필요합니다');
  const burning = [{ statusId: 'burning', remainingTurns: 2 }];
  const initial = createExperimentalClock({
    ...game, player: { ...game.player, pos: stairs, statuses: burning },
    floors: [{ ...floor, enemies: [{ ...enemy, hp: 20, maxHp: 20, eliteTrait: undefined, statuses: burning }] },
      ...game.floors.slice(1).map((other) => ({ ...other, enemies: [] }))],
  });
  function advance(state: typeof initial, time: number) {
    const result = advanceExperimentalClock(state, time, content);
    if (!result.ok) throw new Error(result.reason);
    return result.state;
  }
  const pursuing = { ...initial, enemies: initial.enemies.map(entry => ({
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
  expect(back.enemies[0]?.at).toBe(2100);
  expect(back.enemies[0]?.sighting).toEqual({ pos: stairs, at: 1500 });
  expect(back.respawnTickAt).toBe(2100);
  expect(getCurrentFloorState(back.game).enemies[0]?.hp).toBe(20);
  const tick = advance(back, 2100);
  expect(getCurrentFloorState(tick.game).enemies[0]?.hp).toBe(17);
  expect(tick.enemies[0]?.phase).toBe('impact');
  expect(getCurrentFloorState(tick.game).respawnTurnCounter).toBe(1);
});
