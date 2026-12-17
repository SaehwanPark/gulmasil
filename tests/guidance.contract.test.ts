import { expect, it } from 'vitest';
import { guidance } from '../src/adventure/guidance.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { effectiveDefense, effectiveMeleePower, effectiveRangedPower, effectiveSpellPower } from '../src/engine/tactics.ts';

const pack = getNodeContentPack();

it.each([
  ['warrior', 'melee', effectiveMeleePower],
  ['rogue', 'melee', effectiveMeleePower],
  ['paladin', 'melee', effectiveMeleePower],
  ['ranger', 'ranged', effectiveRangedPower],
  ['pyromancer', 'spell', effectiveSpellPower],
] as const)('%s의 주 공격과 방어는 실제 장비를 반영한다',
  /** 영웅별 관찰의 주 공격과 방어 수치를 실제 착용 효과와 대조한다. */
  (hero, attackKind, power) => {
    const state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march', hero), pack);
    const player = state.game.player;
    expect(observeExperimentalClock(state, pack).observation.combat).toEqual({
      attackKind, power: power(player), defense: effectiveDefense(player, pack),
    });
  });

it('미발견 관문은 연결도와 길 안내를 바꾸지 않는다', /** 미발견 포탈을 지워도 경로와 탐색 안내가 달라지지 않아야 한다. */ () => {
  const state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
  const view = observeExperimentalClock(state, pack).observation;
  const floors = state.game.floors.map(/** 같은 층들에서 포탈만 비운 대조군을 만든다. */ f => ({ ...f, portals: [] }));
  const empty = observeExperimentalClock({ ...state, game: { ...state.game, floors } }, pack).observation;
  expect(view.routes).toEqual(empty.routes);
  expect(guidance(view, undefined)).toEqual(guidance(empty, undefined));
  expect(guidance(view, undefined)?.label).toBe('탐색');
});
