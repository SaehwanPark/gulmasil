import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, setExperimentalPaused, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';

const pack = withAdventureProbe(getNodeContentPack());
/** 지정 영웅과 시드로 충격파 시험 전장을 연다. */
function enter(hero: string, seed = 'pulse-1') {
  return startAdventure(createNewRun(seed, pack, undefined, 'pulse_probe', hero), pack);
}

/**
 * 투사체 시험 입력을 재생한다.
 * @throws 시계가 입력을 거부하면 해당 이유를 전달한다.
 */
function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const run = replayClock(state, inputs, pack);
  if (!run.ok) throw new Error(run.reason);
  return run.state;
}


/** 새 행동을 하지 않고 충돌을 확인할 절대 시각까지 진행한다. */
function advance(state: ExperimentalClockState, at: number) {
  return play(state, [{ command: 'advance', at }]);
}

/** 지정한 시각에 점프를 시작해 10ms 후 키를 놓는다. */
function leap(state: ExperimentalClockState, at: number) {
  return play(state, [{ command: 'jump', down: true, at }, { command: 'jump', down: false, at: at + 10 }]);
}

it('충격파는 정점에서 넘고 마력구는 같은 도약에 맞지만 옆으로 피한다',
  /** 도약 정점과 횡이동에서 충격파·마력구가 입힌 피해를 구분한다. */
  () => {
    const start = enter('ranger');
    const hp = start.game.player.hp;
    expect(observeExperimentalClock(start, pack).observation.pulse?.arrives).toBe(1900);
    expect(advance(start, 1899).game.player.hp).toBe(hp);
    expect(advance(start, 1900).game.player.hp).toBeLessThan(hp);
    const clear = advance(leap(start, 1600), 4000);
    expect(clear.game.player.hp).toBe(hp);
    expect(advance(leap(clear, 4600), 4900).game.player.hp).toBeLessThan(hp);
    const side = play(clear, [{ command: 'steer', yaw: Math.PI / 2, at: 4600 }]);
    expect(advance(side, 5500).game.player.hp).toBe(hp);
  });

it('비행 중 복원과 분할 진행은 착지와 겹친 충격파 피해를 중복하지 않는다',
  /** 점프 도중 복원과 시간 분할 후 공격 횟수 및 옛 규칙의 연출 종료를 확인한다. */
  () => {
    const start = leap(enter('warrior'), 1300);
    const saved = decodeAdventure(encodeAdventure(advance(start, 1673)), pack);
    if (!saved) throw new Error('회피장 복원 실패');
    let state = setExperimentalPaused(saved.state, false);
    for (let at = 1680; at <= 5500; at += 10) state = advance(state, at);
    expect(state.game).toEqual(advance(start, 5500).game);
    expect(state.game.eventLog.filter(/** 중복 피해를 가릴 공격 사건만 센다. */ e => e.type === 'attacked')).toHaveLength(2);
    expect(state.pulse?.kind).toBe('flame');
    expect(advance({ ...start, rules: 20 }, 5500).pulse).toBeUndefined();
  });

it('발사 뒤 비행 경로의 현재 벽만 충돌을 막는다', /** 발사 후 경로를 막거나 다시 열어 충돌 시점의 지형이 적용되는지 본다. */ () => {
  const start = advance(enter('ranger'), 900);
  /** 진행 중인 투사체는 두고 경로 한 칸만 바꾼 상태를 만든다. */
  function barrier(state: ExperimentalClockState, tile: 'floor' | 'wall') {
    const floors = state.game.floors.map(/** 비행 상태를 유지하면서 층별 타일을 교체한다. */ f => ({ ...f, map: { ...f.map,
      tiles: f.map.tiles.map(
        /** 충돌 경로가 지나는 5행만 변경한다. */
        (row, y) => y === 5 ? row.map(
          /** 좌표 (5, 5)를 벽 또는 바닥으로 지정한다. */
          (t, x) => x === 5 ? tile : t) : row),
    } }));
    return { ...state, game: { ...state.game, floors } };
  }
  const wall = barrier(start, 'wall');
  expect(advance(wall, 1900).game.player.hp).toBe(start.game.player.hp);
  const open = barrier(advance(wall, 1000), 'floor');
  expect(advance(open, 1900).game.player.hp).toBeLessThan(start.game.player.hp);
});

it('높은 불기둥을 복원한 뒤 도약은 맞고 횡이동은 피한다', /** 복원한 불기둥은 점프로 넘을 수 없고 옆으로 벗어나야 한다. */ () => {
  const state = advance(enter('warrior'), 7211);
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('불기둥 복원 실패');
  const restored = setExperimentalPaused(saved.state, false);
  const jump = advance(leap(restored, 7600), 7900);
  expect(jump.air?.foot).toBeGreaterThan(.25);
  expect(jump.game.player.hp).toBeLessThan(state.game.player.hp);
  expect(jump.game).toEqual(advance(leap(state, 7600), 7900).game);
  const side = play(restored, [{ command: 'steer', yaw: Math.PI / 2, at: 7600 }]);
  expect(advance(side, 8500).game.player.hp).toBe(state.game.player.hp);
});
