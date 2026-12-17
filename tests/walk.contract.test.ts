import { expect, it } from 'vitest';
import { position, reactionPose, trackReactions, trackWalks } from '../src/adventure/walk.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/index.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const arena = makeOpenArena(createNewRun('walk', pack), { x: 5, y: 4 }, [makeEnemy('near', 5, 2, 60)]);
const view = observeExperimentalClock(createExperimentalClock(arena), pack).observation;
const moved = {
  ...view, player: { ...view.player, pos: { x: 6, y: 4 } },
  visibleEnemies: view.visibleEnemies.map(
    /** 보이는 적을 동쪽 한 칸 옮긴 다음 관찰을 구성한다. */
    e => ({ ...e, pos: { x: 6, y: 2 } })),
};

it.each([[view.player.id, 300], ['near', 600]] as const)('%s 보행은 다음 이동까지 일정하게 이어진다',
  /** 영웅과 적의 서로 다른 이동 시간에 맞춰 위치가 고르게 바뀌는지 확인한다. */
  (id, duration) => {
    const walks = trackWalks(view, moved, new Map(), 100);
    const walk = walks.get(id);
    if (!walk) throw new Error('이동 누락');
    expect([0, 1, 2, 3, 4, 5].map(
      /** 한 걸음 시간의 4분의 1 간격으로 가로 위치를 읽는다. */
      i => position(walk, 100 + i * duration / 4).x))
      .toEqual([5, 5.25, 5.5, 5.75, 6, 6]);
    const reverse = trackWalks(moved, view, walks, 200).get(id);
    if (!reverse) throw new Error('방향 전환 누락');
    expect(position(reverse, 200).x).toEqual(position(walk, 200).x);
  });

it('시야 이탈과 층 변경은 이전 이동을 지운다', /** 시야를 잃거나 층을 바꾸면 이동 보간이 남지 않아야 한다. */ () => {
  const walks = trackWalks(view, moved, new Map(), 100);
  const hidden = { ...moved, visibleEnemies: [] };
  const left = trackWalks(moved, hidden, walks, 120);
  expect(left.has('near')).toBe(false);
  expect(trackWalks(hidden, view, left, 140).has('near')).toBe(false);
  expect(trackWalks(moved, { ...view, currentFloor: 2 }, walks, 150).size).toBe(0);
});

it('시야 재진입은 현재 칸에서 밝아지고 공격 자세는 공개된 적만 유지한다',
  /** 시야 복귀와 공격 자세가 공개된 적에만 나타나고 사라지는지 본다. */
  () => {
    const hidden = { ...view, visibleEnemies: [] };
    const entered = trackReactions(hidden, view, new Map(), new Set(), 100);
    const opacity = [100, 200, 300].map(
      /** 다시 보인 시점부터 밝아지는 불투명도를 측정한다. */
      now => reactionPose(entered.get('near'), now).opacity);
    expect(opacity).toEqual([0.08, 0.54, 1]);
    const attack = trackReactions(view, view, entered, new Set(['near', 'unknown']), 300);
    expect([...attack.keys()]).toEqual(['near']);
    expect([299, 375, 660].map(
      /** 공격 전·정점·종료 시각의 몸체 전진량을 읽는다. */
      now => reactionPose(attack.get('near'), now).thrust)).toEqual([0, 1, 0]);
    for (const next of [hidden, { ...view, currentFloor: 2 }]) {
      expect(trackReactions(view, next, attack, new Set(), 350).size).toBe(0);
    }
    expect(trackReactions(view, view, attack, new Set(), 660).size).toBe(0);
  });
