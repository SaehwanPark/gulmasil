import { currentClockRules, type ClockRules } from '../../src/application/clockRules.ts';
import { createExperimentalClock, startAdventure } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { computeFov } from '../../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../../src/engine/step.ts';
import { visit } from './expedition.ts';

/** 권한 있는 조우 진단. 외곽의 기존 비행 적 하나를 평탄한 능선에 분리한다. */
export function dive(hero = 'warrior', withArcher = false, rules: ClockRules = currentClockRules) {
  const pack = getNodeContentPack();
  const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', hero), pack, rules);
  const { game } = visit(start, 'sc_storm_1');
  const floor = getCurrentFloorState(game);
  const enemy = floor.enemies.find(/** 폭풍 외곽의 기존 급강하 적을 고른다. */ e => e.flight === 'dive');
  if (!enemy) throw new Error('급강하 망령 누락');
  const pos = { x: 14, y: 21 };
  const visible = computeFov(floor.map, pos, game.player.fovRadius);
  const enemies = [{ ...enemy, pos: { x: 14, y: 18 } }];
  if (withArcher) {
    const archer = floor.enemies.find(/** 비행 적과 함께 둘 별도 원거리 공격자를 찾는다. */ e => e.rangedRange && e.id !== enemy.id);
    if (!archer) throw new Error('궁수 누락');
    enemies.push({ ...archer, pos: { x: 13, y: 18 } });
  }
  const arena = { ...floor, explored: visible, enemies };
  const clock = createExperimentalClock({ ...game, player: { ...game.player, pos }, visible,
    floors: game.floors.map(/** 현재 외곽만 격리한 시험장으로 교체한다. */ f => f === floor ? arena : f) }, rules);
  // 궁수의 첫 준비를 100ms 늦춰 800ms 저장 시점에 두 예고를 겹친다.
  return withArcher ? { ...clock, enemies: clock.enemies.map(/** 망령의 일정을 유지하고 궁수의 예고를 100ms 늦춘다. */ e =>
    e.id === enemy.id ? e : { ...e, at: e.at + 100 }) } : clock;
}
