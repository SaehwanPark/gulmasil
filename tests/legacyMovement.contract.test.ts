import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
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

const campaigns = [...pack.scenarios.values()].filter(
  /** 전용 코스가 아닌 모험 시나리오를 고른다. */
  s => s.adventure && !s.adventureCourse).map(
  /** 이전 방식의 이동을 확인할 시나리오 ID를 수집한다. */
  s => s.id);

it.each(campaigns)('%s 규칙 55에서 이동 사격과 시선은 허용하고 점프는 거부한다',
  /** 기존 모험에서 이동하며 시선을 바꾸고 사격할 수 있지만 새 점프는 제한돼야 한다. */
  id => {
    const start = startAdventure(createNewRun('legacy-1', pack, undefined, id, 'ranger'), pack, 55);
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

it.each(campaigns)('%s 새 원정에서 제자리 도약 중 저장해도 같은 시각에 착지한다',
  /** 같은 시각의 이동 거절은 공격·점프에 쓸 자원이나 시계를 바꾸지 않는다. */
  id => {
    const start = startAdventure(createNewRun('legacy-1', pack, undefined, id, 'ranger'), pack);
    expect(observeExperimentalClock(start, pack).observation.jumpEnabled).toBe(true);
    const jump = replayClock(start, [{ command: 'jump', at: 0, down: true }, { command: 'advance', at: 100 }], pack);
    if (!jump.ok) throw new Error(jump.reason);
    expect(jump.state.air?.speed).toBeCloseTo(2.8);
    for (const intent of [{ kind: 'descend' }, { kind: 'pickup' }, { kind: 'field', action: { type: 'interact', choiceId: 'read' } }] as const) {
      expect(replayClock(jump.state, [{ at: 100, command: 'submit', intent }], pack))
        .toMatchObject({ ok: false, index: 0, reason: 'unavailable' });
    }
    const restored = decodeAdventure(encodeAdventure(jump.state), pack);
    if (!restored) throw new Error('공중 복원 실패');
    const landed = replayClock(restored.state, [{ command: 'resume', at: 100 }, { command: 'advance', at: 600 }], pack);
    if (!landed.ok) throw new Error(landed.reason);
    expect(landed.state.air).toBeUndefined();
    expect(landed.state.jumpHeld).toBeFalsy();
    expect(landed.state.game.player.pos).toEqual(start.game.player.pos);
  });

/** 적을 제외하고 지형을 공개한 진단이다. 각 시드의 첫 배치 변형은 순서대로 0, 2, …, 14다. */
it.each([12, 8, 46, 2, 11, 14, 1, 18])('mine-%i 은광의 일반·장화 왕복과 하강 단차 대조',
  /** 은광 시드별 장화 유무에 따른 왕복 이동과 하강만 허용한 가상 경로를 비교한다. */
  n => {
    const seed = 'mine-' + n;
    const game = createNewRun(seed, pack, 1, 'mist_march');
    const base = getCurrentFloorState(game);
    const field = placeRooms({ ...base, enemies: [], groundItems: [], encounters: [], portals: [], relicPos: undefined },
      ['workshop', 'hall'], seed, true);
    const { map } = field;
    const explored = map.tiles.map(
      /** 경로 비교용 탐색 격자를 행별로 만든다. */
      row => row.map(
        /** 해당 칸을 모두 탐색한 것으로 둔다. */
        () => true));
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
      const run = replayClock(createExperimentalClock(scene, 55), [
        { at: 0, command: 'steer', yaw: 0 }, { at: 900, command: 'advance' },
      ], pack);
      if (!run.ok) throw new Error(run.reason);
      expect(run.state.game.player.pos.y).toBe(buoyant ? 16 : 19);
      expect(run.state.game.player.hp).toBe(player.hp);
    }
    // 같은 건널목을 수동 조향한다. 가시를 피한 뒤 돌아올 때는 두 번째 점프로 턱을 잡는다.
    for (const back of [false, true]) {
      const yaw = back ? Math.PI : 0;
      for (const mode of ['walk', 'boots', 'jump']) {
        const equippedArmor = mode === 'boots' ? createBaseItemInstance(boots, 'boots') : null;
        const player = { ...game.player, pos: back ? inside : entrance, equippedArmor };
        const scene = createExperimentalClock({ ...game, floors: [floor], visible: explored, player });
        const run = replayClock(scene, [
          { command: 'look', at: 0, yaw, pitch: 0 }, { command: 'steer', at: 0, yaw },
          ...(mode === 'jump' ? [{ at: 0, command: 'jump', down: true }] as const : []),
          ...(mode === 'jump' && back ? [
            { at: 600, command: 'jump', down: false }, { at: 600, command: 'jump', down: true },
          ] as const : []),
          { command: 'advance', at: mode === 'jump' && back ? 1200 : 900 },
        ], pack);
        if (!run.ok) throw new Error(run.reason);
        expect(run.state.game.player.pos.y).toBe(mode === 'walk' ? 17 : back ? 19 : 16);
        expect(run.state.game.player.hp).toBe(player.hp - (mode === 'walk' ? 4 : 0));
        expect(run.state.air).toBeUndefined();
      }
    }
    // 모든 변에 장화와 같은 단차 허용폭을 적용한 가상 경로다. 가시는 계속 피한다.
    const ground = map.ground?.map(
      /** 단차 허용 방향을 비교할 가상 지면을 만든다. */
      row => row.map(
        /** 모든 칸을 건널목으로 설정한다. */
        s => ({ ...s, crossing: true as const })));
    /** 장화의 단차 허용폭을 내리막에만 쓰거나 양방향에 써서 경로를 구한다. */
    function route(from: Coord, to: Coord, both: boolean) {
      return findPath(from, to, map.width, map.height,
        /** 가시와 장애물을 제외한 바닥만 후보로 둔다. */
        p => map.tiles[p.y]?.[p.x] === 'floor',
        /** 양방향 허용 여부와 출발·도착 높이로 보행을 판정한다. */
        (a, b) => Boolean(groundWaypoint(map.tiles, ground, a, b, 0, both ||
          (ground?.[a.y]?.[a.x]?.level ?? 0) > (ground?.[b.y]?.[b.x]?.level ?? 0))));
    }
    expect(route(entrance, inside, false)).toHaveLength(3);
    expect(route(inside, entrance, false)).toHaveLength(10);
    expect(route(inside, entrance, true)).toHaveLength(3);
  });

it.each([...pack.scenarios.values()].filter(
  /** 클래식에서 시작할 수 있는 시나리오를 추린다. */
  s => s.classic !== false).map(
  /** 턴 비교에 사용할 시나리오 ID를 얻는다. */
  s => s.id))('%s 클래식은 저장 전후 같은 턴을 진행한다',
  /** 클래식 저장을 불러온 뒤 같은 행동으로 같은 턴을 소비해야 한다. */
  id => {
    const original = new GameSession('legacy-1', pack, undefined, id, 'ranger');
    const resumed = new GameSession('legacy-2', pack);
    expect(resumed.loadSave(original.exportSave()).ok).toBe(true);
    const wait = { type: 'wait' } as const;
    expect(resumed.act(wait)).toEqual(original.act(wait));
    expect(resumed.observe().turn).toBe(1);
  });
