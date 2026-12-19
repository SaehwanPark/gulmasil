import { expect, it } from 'vitest';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const base = createNewRun('court-1', pack, undefined, 'practice_02', 'warrior');
const guard = makeEnemy('guard', 4, 3);

it.each(['longbow', 'duelist', 'mage'] as const)('%s 회복 방향 0과 빈틈의 공개 조건을 구별한다', form => {
  const game = makeOpenArena(base, { x: 4, y: 4 }, [{ ...guard, form }]);
  const state = createExperimentalClock(game);
  for (const recoveryYaw of [undefined, 0]) {
    const enemies = state.enemies.map(step => ({ ...step, at: 800, facing: 1.5, recoveryYaw }));
    const [enemy] = observeExperimentalClock({ ...state, enemies }, pack).observation.visibleEnemies;
    if (!enemy) throw new Error('식별한 적이 없습니다.');
    const recovering = form !== 'mage' && recoveryYaw === 0;
    expect(enemy.facing).toBe(recovering ? 0 : 1.5);
    expect(enemy.recovering).toBe(recovering);
    expect(enemy).toHaveProperty('openingUntil', recovering ? 800 : undefined);
    expect(Object.hasOwn(enemy, 'cut')).toBe(form === 'duelist');
    expect(Object.hasOwn(enemy, 'barrier')).toBe(form === 'mage');
    expect(enemy).not.toHaveProperty('retaliation');
  }
});

it('보복 방향이 회복 방향에 우선하며 숨은 상대를 바꿔도 공개 관찰과 행동이 같다', () => {
  function frame(id: string, visible: boolean) {
    const rival = makeEnemy(id, 4, 2);
    const arena = makeOpenArena(base, { x: 4, y: 4 }, [{ ...guard, form: 'longbow' }, rival]);
    const state = createExperimentalClock({
      ...arena, visible: arena.visible.map((row, y) => row.map(v => v && (visible || y !== rival.pos.y))),
    });
    const enemies = state.enemies.map(step => step.id === guard.id
      ? { ...step, facing: 1.5, recoveryYaw: 0, at: 800, feud: { target: id, until: 600 } }
      : step);
    return observeExperimentalClock({ ...state, enemies }, pack);
  }

  const hidden = frame('hidden-a', false);
  expect(hidden).toStrictEqual(frame('hidden-b', false));
  const enemy = hidden.observation.visibleEnemies.find(e => e.id === guard.id);
  expect(enemy?.facing).toBe(1.5);
  expect(enemy?.retaliation).toStrictEqual({ until: 600, committed: false });
  expect(enemy).not.toHaveProperty('reaction');
  const revealed = frame('rival', true).observation.visibleEnemies.find(e => e.id === guard.id);
  expect(revealed?.retaliation?.target).toStrictEqual({ id: 'rival', name: '고블린-rival' });
});
