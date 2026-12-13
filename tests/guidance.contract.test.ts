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
] as const)('%s의 주 공격과 방어는 실제 장비를 반영한다', (hero, attackKind, power) => {
  const state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march', hero), pack);
  const player = state.game.player;
  expect(observeExperimentalClock(state, pack).observation.combat).toEqual({
    attackKind, power: power(player), defense: effectiveDefense(player, pack),
  });
});

it('미발견 관문은 연결도와 길 안내를 바꾸지 않는다', () => {
  const state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
  const view = observeExperimentalClock(state, pack).observation;
  const floors = state.game.floors.map(f => ({ ...f, portals: [] }));
  const empty = observeExperimentalClock({ ...state, game: { ...state.game, floors } }, pack).observation;
  expect(view.routes).toEqual(empty.routes);
  expect(guidance(view, undefined)).toEqual(guidance(empty, undefined));
  expect(guidance(view, undefined)?.label).toBe('탐색');
});
