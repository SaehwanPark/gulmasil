import { expect, it } from 'vitest';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it('외곽 24개 시드에서 두 길로 성소와 퇴로에 닿고 최초 입장 때만 배치한다', () => {
  const bends = new Set<number>();
  for (let i = 0; i < 24; i++) {
    const initial = createNewRun('pass-' + i, pack, undefined, 'seven_citadels');
    const outside = visit(createExperimentalClock(initial), 'sc_storm_1');
    const floor = getCurrentFloorState(outside.game);
    const { map } = floor;
    const view = observeExperimentalClock(outside, pack).observation;
    const gate = floor.portals?.find(p => p.targetNodeId === 'sc_storm_2');
    if (!gate || !map.ground) throw new Error('성소 관문 누락');
    expect(view.keep).toMatchObject(gate.pos);
    expect(view.tiles[gate.pos.y]?.[gate.pos.x]).toBe('unknown');
    bends.add(map.tiles.findIndex((row, y) => y > 10 && row[3] === 'wall'));
    const paths = [true, false].map(ridge => findPath(map.startPos, gate.pos, map.width, map.height,
      p => p.y < 8 || p.y > 20 || (ridge ? p.x >= 12 : p.x <= 8),
      (a, b) => Boolean(groundWaypoint(map.tiles, map.ground, a, b))));
    const [fast, slow] = paths;
    if (!fast || !slow) throw new Error('도달 불가 ' + initial.seed);
    expect(fast.length).toBeLessThan(slow.length);
    expect(fast.at(-2)).not.toEqual(slow.at(-2));
    const previous = visit(createExperimentalClock(initial, 11), 'sc_storm_1');
    expect(getCurrentFloorState(previous.game).map.ground).toBeUndefined();
    expect(floor.enemies.map(e => e.id)).toEqual(getCurrentFloorState(previous.game).enemies.map(e => e.id));
    const back = visit(visit(outside, 'sc_hub'), 'sc_storm_1');
    expect(back.game.visitedNodeIds).toHaveLength(2);
    expect(getCurrentFloorState(back.game).map).toEqual(map);
  }
  expect(bends.size).toBe(3);
});
