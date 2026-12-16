import { expect, it } from 'vitest';
import { identified, remember } from '../src/adventure/sightings.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, steer } from '../src/application/experimentalClock.ts';

const player = { x: 0, y: 0 };
const enemy = { id: 'guard', pos: { x: 0, y: -3 }, reaction: '추격' } as const;
const seen = remember([], [enemy], player, 0, []);

it('직접 처치와 가려진 처치를 구별하고 다시 볼 때만 좌표와 반응을 바꾼다', () => {
  expect(remember(seen, [], player, 100, [enemy.id])).toEqual([]);
  const lost = remember(seen, [], player, 100, []);
  expect(lost).toMatchObject([{ current: false, pos: enemy.pos }]);
  expect(lost[0]).not.toHaveProperty('reaction');
  expect(remember(lost, [], player, 200, [enemy.id])).toEqual(remember(lost, [], player, 200, []));
  const found = { ...enemy, pos: { x: 1, y: -2 }, reaction: '수색' } as const;
  expect(remember(lost, [found], player, 300, [])).toEqual([{ ...found, current: true, at: 300 }]);
});

it('2초부터 흐려져 5초에 지우며 멀어졌다 돌아와도 수명을 연장하지 않는다', () => {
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

it('같은 공개 적도 등 뒤·수직 시야 밖·벽 뒤에서는 목격하지 않는다', () => {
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
    .map(e => e.id)).toEqual([front.id]);
  const tiles = view.tiles.map((row, y) => y === 56 ? row.map(() => 'wall' as const) : row);
  const hidden = { ...view, tiles };
  const shifted = { ...hidden, visibleEnemies: view.visibleEnemies.map(e => ({ ...e, pos: { ...e.pos, x: e.pos.x + 1 } })) };
  const last = remember([], identified(view, camera), view.position, 3200, []);
  const marks = (v: typeof hidden) => remember(last, identified(v, camera), v.position, 3400, []);
  expect(marks(hidden)).toEqual(marks(shifted));
  expect(marks(hidden).every(m => !m.current)).toBe(true);
});
