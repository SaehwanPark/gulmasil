import { expect, it } from 'vitest';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it('외곽 24개 시드에서 두 길로 성소와 퇴로에 닿고 최초 입장 때만 배치한다',
  /** 폭풍 외곽의 두 진입로와 굽이 변형, 이전 버전의 적 구성 및 재방문 지형을 대조한다. */
  () => {
    const bends = new Set<number>();
    for (let i = 0; i < 24; i++) {
      const initial = createNewRun('pass-' + i, pack, undefined, 'seven_citadels');
      const outside = visit(createExperimentalClock(initial), 'sc_storm_1');
      const floor = getCurrentFloorState(outside.game);
      const { map } = floor;
      const view = observeExperimentalClock(outside, pack).observation;
      const gate = floor.portals?.find(
        /** 목적지 표시와 실제 성소 입구를 비교할 관문을 고른다. */
        p => p.targetNodeId === 'sc_storm_2');
      if (!gate || !map.ground) throw new Error('성소 관문 누락');
      expect(view.keep).toMatchObject(gate.pos);
      expect(view.tiles[gate.pos.y]?.[gate.pos.x]).toBe('unknown');
      bends.add(map.tiles.findIndex(/** 서쪽 벽이 꺾이는 첫 행으로 변형을 구분한다. */ (row, y) => y > 10 && row[3] === 'wall'));
      const paths = [true, false].map(
        /** 능선과 우회로의 경로를 따로 구한다. */
        ridge => findPath(map.startPos, gate.pos, map.width, map.height,
          /** 중간 구간에서는 지정한 쪽 통로만 허용한다. */
          p => p.y < 8 || p.y > 20 || (ridge ? p.x >= 12 : p.x <= 8),
          /** 지형 사이를 실제로 걸어갈 수 있는 간선만 허용한다. */
          (a, b) => Boolean(groundWaypoint(map.tiles, map.ground, a, b))));
      const [fast, slow] = paths;
      if (!fast || !slow) throw new Error('도달 불가 ' + initial.seed);
      expect(fast.length).toBeLessThan(slow.length);
      expect(fast.at(-2)).not.toEqual(slow.at(-2));
      const previous = visit(createExperimentalClock(initial, 11), 'sc_storm_1');
      expect(getCurrentFloorState(previous.game).map.ground).toBeUndefined();
      const mixed = getCurrentFloorState(visit(createExperimentalClock(initial, 44), 'sc_storm_1').game);
      expect(mixed.enemies.map(
        /** 새 외곽에 놓인 적의 순서를 기록한다. */
        e => e.id)).toEqual(getCurrentFloorState(previous.game).enemies.map(
        /** 이전 버전에서 생성한 적 ID와 대조한다. */
        e => e.id));
      expect(floor.enemies.slice(0, -1)).toEqual(mixed.enemies);
      expect(floor.enemies.at(-1)).toMatchObject({ form: 'wyvern', pos: { x: 31, y: 15 } });
      const prior = getCurrentFloorState(visit(createExperimentalClock(initial, 59), 'sc_storm_1').game).map;
      expect(mixed.map.tiles.every((row, y) => row.every((tile, x) => tile === 'wall' ||
        tile === prior.tiles[y]?.[x] && prior.ground?.[y]?.[x]?.level === mixed.map.ground?.[y]?.[x]?.level))).toBe(true);
      expect(map.tiles).toEqual(prior.tiles);
      const steps = map.ground.flatMap((row, y) => row.flatMap((surface, x) =>
        surface.level !== prior.ground?.[y]?.[x]?.level ? [{ x, y, level: surface.level }] : []));
      expect(steps).toEqual([{ x: 15, y: 12, level: 2.2 }, { x: 15, y: 13, level: 2.4 }]);
      const back = visit(visit(outside, 'sc_hub'), 'sc_storm_1');
      expect(getCurrentFloorState(back.game).enemies.filter(e => e.form === 'wyvern')).toHaveLength(1);
      expect(back.game.visitedNodeIds).toHaveLength(2);
      expect(getCurrentFloorState(back.game).map).toEqual(map);
    }
    expect(bends.size).toBe(3);
  });
