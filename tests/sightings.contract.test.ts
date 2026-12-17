import { expect, it } from 'vitest';
import { identified, remember } from '../src/adventure/sightings.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, steer } from '../src/application/experimentalClock.ts';

const player = { x: 0, y: 0 };
const enemy = { id: 'guard', pos: { x: 0, y: -3 }, reaction: '추격' } as const;
const seen = remember([], [enemy], player, 0, []);

it('직접 처치와 가려진 처치를 구별하고 다시 볼 때만 좌표와 반응을 바꾼다',
  /** 처치를 본 경우에만 기억에서 지우고 다시 보일 때만 위치와 반응을 갱신한다. */
  () => {
    expect(remember(seen, [], player, 100, [enemy.id])).toEqual([]);
    const lost = remember(seen, [], player, 100, []);
    expect(lost).toMatchObject([{ current: false, pos: enemy.pos }]);
    expect(lost[0]).not.toHaveProperty('reaction');
    expect(remember(lost, [], player, 200, [enemy.id])).toEqual(remember(lost, [], player, 200, []));
    const found = { ...enemy, pos: { x: 1, y: -2 }, reaction: '수색' } as const;
    expect(remember(lost, [found], player, 300, [])).toEqual([{ ...found, current: true, at: 300 }]);
  });

it('2초부터 흐려져 5초에 지우며 멀어졌다 돌아와도 수명을 연장하지 않는다',
  /** 2초 뒤 감쇠와 5초 만료, 거리 변화로 짧아지는 기억 수명을 검사한다. */
  () => {
    /** 재목격 없이 밀리초 시각과 플레이어 거리만 바꿔 표식을 읽는다. */
    const at = (now: number, y = 0) => remember(seen, [], { x: 0, y }, now, []);
    expect(at(2000)).toMatchObject([{ opacity: .9 }]);
    expect(at(3000)).toMatchObject([{ opacity: .65 }]);
    expect(at(4999)).toHaveLength(1);
    expect(at(5000)).toEqual([]);
    expect(at(3000, 5)).toEqual([]);
    const away = at(3000, 3);
    expect(away).toMatchObject([{ opacity: .4 }]);
    expect(remember(away, [], player, 4000, [])).toEqual([]);
  });

it('같은 공개 적도 등 뒤·수직 시야 밖·벽 뒤에서는 목격하지 않는다',
  /** 공개된 적도 시점과 가림을 통과한 대상만 목격으로 기록해야 한다. */
  () => {
    const pack = getNodeContentPack();
    const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'orc'), pack, 36);
    const result = advanceExperimentalClock(steer(start, .55, true), 3200, pack);
    if (!result.ok) throw new Error(result.reason);
    const view = observeExperimentalClock(result.state, pack).observation;
    const camera = { yaw: .55, pitch: -.11, fov: 72, aspect: 800 / 540 };
    expect(identified(view, camera)).toHaveLength(3);
    expect(identified(view, { ...camera, yaw: .55 + Math.PI })).toEqual([]);
    expect(identified(view, { ...camera, pitch: 1.25 })).toEqual([]);
    const [front, back] = view.visibleEnemies;
    if (!front || !back) throw new Error('공개된 두 몸체 필요');
    const pos = view.position;
    const line = [{ ...front, pos: { x: pos.x, y: pos.y - 1 } }, { ...back, pos: { x: pos.x, y: pos.y - 2 } }];
    const { ground: _ground, ...flat } = view;
    expect(identified({ ...flat, visibleEnemies: line }, { ...camera, yaw: 0 })
      .map(/** 한 줄로 선 두 적 중 식별된 ID만 대조한다. */ e => e.id)).toEqual([front.id]);
    const tiles = view.tiles.map(
      /** 목격을 차단할 56행의 가림막을 만든다. */
      (row, y) => y === 56 ? row.map(
        /** 해당 행 전체를 벽으로 바꾼다. */
        () => 'wall' as const) : row);
    const hidden = { ...view, tiles };
    const shifted = { ...hidden, visibleEnemies: view.visibleEnemies.map(
      /** 보이지 않는 적을 동쪽 한 칸씩 옮긴다. */
      e => ({ ...e, pos: { ...e.pos, x: e.pos.x + 1 } })) };
    const last = remember([], identified(view, camera), view.position, 3200, []);
    /** 기존 목격을 기준으로 3400ms 시점에 갱신된 표식을 읽는다. */
    const marks = (v: typeof hidden) => remember(last, identified(v, camera), v.position, 3400, []);
    expect(marks(hidden)).toEqual(marks(shifted));
    expect(marks(hidden).every(/** 벽 뒤의 적이 현재 목격으로 표시되지 않는지 본다. */ m => !m.current)).toBe(true);
  });
