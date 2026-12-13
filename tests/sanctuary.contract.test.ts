import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createExperimentalClock } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it.each(['storm-1', 'storm-2', 'audit-0'])('%s 성소의 군주와 두 퇴로가 양쪽 진입로에 연결되고 퇴각으로 인장이 생기지 않는다', seed => {
  const game = createNewRun(seed, pack, undefined, 'seven_citadels');
  const first = visit(createExperimentalClock(game), 'sc_storm_1');
  const shrine = visit(first, 'sc_storm_2');
  const floor = getCurrentFloorState(shrine.game);
  const { map } = floor;
  const boss = floor.enemies.find(e => e.isBoss);
  if (!boss || !map.ground) throw new Error('단상 또는 군주 누락');
  expect(map.ground[boss.pos.y]?.[boss.pos.x]?.level).toBe(1);
  const legacy = visit(visit(createExperimentalClock(game, 10), 'sc_storm_1'), 'sc_storm_2');
  const original = getCurrentFloorState(legacy.game);
  expect(original.map.ground).toBeUndefined();
  expect(floor.enemies.map(e => e.id)).toEqual(original.enemies.map(e => e.id));
  expect(floor.groundItems.map(e => e.item)).toEqual(original.groundItems.map(e => e.item));
  expect(floor.portals).toHaveLength(2);
  for (const portal of floor.portals ?? []) {
    for (const left of [true, false]) {
      const path = findPath(portal.pos, boss.pos, map.width, map.height,
        p => p.y !== 7 || (left ? p.x < 10 : p.x > 10),
        (a, b) => Boolean(groundWaypoint(map.tiles, map.ground, a, b)));
      expect(path?.length).toBeGreaterThan(0);
    }
    const retreat = visit(shrine, portal.targetNodeId);
    expect(retreat.game.collectedSeals).toEqual([]);
  }
  const back = visit(visit(shrine, 'sc_storm_1'), 'sc_storm_2');
  expect(getCurrentFloorState(back.game).map).toEqual(map);
  expect(back.game.visitedNodeIds).toHaveLength(3);
});

it('단상에서 실제 근접 타격으로 군주를 처치한 뒤 재방문하면 인장과 보상이 한 번만 남는다', () => {
  const initial = createExperimentalClock(createNewRun('storm-1', pack, undefined, 'seven_citadels'));
  const shrine = visit(visit(initial, 'sc_storm_1'), 'sc_storm_2');
  const floor = getCurrentFloorState(shrine.game);
  const boss = floor.enemies.find(e => e.isBoss);
  if (!boss) throw new Error('군주 누락');
  // 마지막 일격만 분리하는 특권 진단. 이동과 실제 전투 난이도는 별도로 측정한다.
  const pos = { x: boss.pos.x, y: boss.pos.y + 1 };
  const visible = computeFov(floor.map, pos, shrine.game.player.fovRadius);
  const game = { ...shrine.game, player: { ...shrine.game.player, pos }, visible,
    floors: shrine.game.floors.map(f => f === floor ? { ...f, explored: visible, enemies: [{ ...boss, hp: 1 }] } : f) };
  const duel = createExperimentalClock(game);
  const result = replayClock(duel, [
    { at: 0, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: 0 } },
    { at: 200, command: 'advance' }, { at: 200, command: 'claim', index: 0 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  expect(result.state.game.collectedSeals).toEqual(['seal_storm']);
  const back = visit(visit(visit(result.state, 'sc_hub'), 'sc_storm_1'), 'sc_storm_2');
  expect(back.game.collectedSeals).toEqual(['seal_storm']);
  expect(back.game.pendingBossReward).toBeFalsy();
  expect(getCurrentFloorState(back.game).enemies).toEqual([]);
  expect(back.game.eventLog.filter(e => e.type === 'relic_collected')).toHaveLength(1);
});
