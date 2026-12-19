import { expect, it } from 'vitest';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { checkSite } from '../src/application/site.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it('외곽에서 성소로 건너가면 가운데 묘비가 해골왕의 시야를 차단하며 퇴각해도 미정복으로 남는다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels', 'ranger');
  const enter = (rules: 72 | 73) => visit(visit(startAdventure(game, pack, rules), 'sc_bone_1'), 'sc_bone_2');
  const before = getCurrentFloorState(enter(72).game);
  const state = enter(73);
  const field = getCurrentFloorState(state.game);
  expect(before.map.ground).toBeUndefined();
  expect(field.enemies.map(e => [e.id, e.kind, e.hp])).toEqual(before.enemies.map(e => [e.id, e.kind, e.hp]));
  const route = checkSite(field);
  // 같은 중심선에서 묘비 양쪽을 관찰한다. 접근할 때까지 군주 체력과 정체가 모두 가려진다.
  for (const y of [14, 11]) {
    const pos = { x: 13, y };
    expect(route.distance(pos)).toBeGreaterThan(0);
    const player = { ...state.game.player, pos };
    const visible = computeFov(field.map, pos, player.fovRadius);
    const view = observeExperimentalClock({ ...state, game: { ...state.game, player, visible }, position: pos }, pack);
    expect(Boolean(view.observation.visibleBoss)).toBe(y === 11);
    expect(view.observation.visibleEnemies.some(e => e.name.includes('해골왕'))).toBe(y === 11);
  }
  const hub = visit(state, 'sc_hub');
  expect(hub.game.collectedSeals).toEqual([]);
  const back = visit(visit(hub, 'sc_bone_1'), 'sc_bone_2');
  expect(getCurrentFloorState(back.game).map).toEqual(field.map);
  expect(back.game.player.pos).toEqual(field.map.startPos);
});
