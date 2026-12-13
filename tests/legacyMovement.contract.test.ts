import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { placeRooms } from '../src/application/rooms.ts';
import { findKnownPath, GameSession, projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Coord } from '../src/engine/types.ts';

const pack = getNodeContentPack();

it.each([...pack.scenarios.values()].filter(s => s.adventure && !s.adventureCourse).map(s => s.id))('%s에서 이동 사격과 시선은 허용하고 새 점프는 보류한다', id => {
  const start = startAdventure(createNewRun('legacy-1', pack, undefined, id, 'ranger'), pack);
  expect(observeExperimentalClock(start, pack).observation.jumpEnabled).toBeUndefined();
  expect(replayClock(start, [{ command: 'jump', at: 0, down: true }], pack)).toMatchObject({ ok: false, reason: 'unavailable' });
  const run = replayClock(start, [
    { at: 0, command: 'steer', yaw: 0 }, { at: 20, command: 'look', yaw: .4, pitch: .1 },
    { at: 30, command: 'primary', down: true }, { at: 100, command: 'advance' },
  ], pack);
  if (!run.ok) throw new Error(run.reason);
  expect(run.state.shot).toMatchObject({ at: 30, yaw: .4, pitch: .1 });
  expect(run.state.position?.y).toBeLessThan(start.game.player.pos.y);
});

/** 적을 제외하고 지형을 공개한 진단이다. 각 시드의 첫 배치 변형은 순서대로 0, 2, …, 14다. */
it.each([12, 8, 46, 2, 11, 14, 1, 18])('mine-%i 은광의 일반·장화 왕복과 하강 단차 대조', n => {
  const seed = 'mine-' + n;
  const game = createNewRun(seed, pack, 1, 'mist_march');
  const base = getCurrentFloorState(game);
  const field = placeRooms({ ...base, enemies: [], groundItems: [], encounters: [], portals: [], relicPos: undefined },
    ['workshop', 'hall'], seed, true);
  const { map } = field;
  const explored = map.tiles.map(row => row.map(() => true));
  const floor = { ...field, explored };
  const boots = pack.items.get('floating_boots');
  if (!boots) throw new Error('장화 누락');
  const entrance = map.startPos, inside = { x: 10, y: 16 };
  for (const buoyant of [false, true]) {
    const equippedArmor = buoyant ? createBaseItemInstance(boots, 'boots') : null;
    const player = { ...game.player, pos: entrance, equippedArmor };
    const scene = { ...game, floors: [floor], visible: explored, player };
    for (const [pos, goal] of [[entrance, inside], [inside, entrance]] as const) {
      const view = projectObservation({ ...scene, player: { ...player, pos } }, pack);
      expect(findKnownPath(view, goal)).toHaveLength(buoyant ? 3 : 10);
    }
    const run = replayClock(createExperimentalClock(scene), [
      { at: 0, command: 'steer', yaw: 0 }, { at: 900, command: 'advance' },
    ], pack);
    if (!run.ok) throw new Error(run.reason);
    expect(run.state.game.player.pos.y).toBe(buoyant ? 16 : 19);
    expect(run.state.game.player.hp).toBe(player.hp);
  }
  // 모든 변에 장화와 같은 단차 허용폭을 적용한 가상 경로다. 가시는 계속 피한다.
  const ground = map.ground?.map(row => row.map(s => ({ ...s, crossing: true as const })));
  function route(from: Coord, to: Coord, both: boolean) {
    return findPath(from, to, map.width, map.height, p => map.tiles[p.y]?.[p.x] === 'floor',
      (a, b) => Boolean(groundWaypoint(map.tiles, ground, a, b, 0, both ||
        (ground?.[a.y]?.[a.x]?.level ?? 0) > (ground?.[b.y]?.[b.x]?.level ?? 0))));
  }
  expect(route(entrance, inside, false)).toHaveLength(3);
  expect(route(inside, entrance, false)).toHaveLength(10);
  expect(route(inside, entrance, true)).toHaveLength(3);
});

it.each([...pack.scenarios.values()].filter(s => s.classic !== false).map(s => s.id))('%s 클래식은 저장 전후 같은 턴을 진행한다', id => {
  const original = new GameSession('legacy-1', pack, undefined, id, 'ranger');
  const resumed = new GameSession('legacy-2', pack);
  expect(resumed.loadSave(original.exportSave()).ok).toBe(true);
  const wait = { type: 'wait' } as const;
  expect(resumed.act(wait)).toEqual(original.act(wait));
  expect(resumed.observe().turn).toBe(1);
});
