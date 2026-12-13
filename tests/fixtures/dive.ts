import { createExperimentalClock, startAdventure } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { computeFov } from '../../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../../src/engine/step.ts';
import { visit } from './expedition.ts';

/** 권한 있는 조우 진단. 외곽의 기존 비행 적 하나를 평탄한 능선에 분리한다. */
export function dive(hero = 'warrior') {
  const pack = getNodeContentPack();
  const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', hero), pack);
  const { game } = visit(start, 'sc_storm_1');
  const floor = getCurrentFloorState(game);
  const enemy = floor.enemies.find(e => e.flight === 'dive');
  if (!enemy) throw new Error('급강하 망령 누락');
  const pos = { x: 14, y: 21 };
  const visible = computeFov(floor.map, pos, game.player.fovRadius);
  const arena = { ...floor, explored: visible, enemies: [{ ...enemy, pos: { x: 14, y: 18 } }] };
  return createExperimentalClock({ ...game, player: { ...game.player, pos }, visible,
    floors: game.floors.map(f => f === floor ? arena : f) });
}
