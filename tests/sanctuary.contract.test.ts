import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it.each(['storm-1', 'storm-2', 'audit-0'])('%s 성소의 군주와 두 퇴로가 양쪽 진입로에 연결되고 퇴각으로 인장이 생기지 않는다',
  /** 성소별 단상 높이, 양쪽 길, 기존 생성 예산과 빈손 퇴각을 확인한다. */
  seed => {
    const game = createNewRun(seed, pack, undefined, 'seven_citadels');
    const first = visit(createExperimentalClock(game), 'sc_storm_1');
    const shrine = visit(first, 'sc_storm_2');
    const floor = getCurrentFloorState(shrine.game);
    const { map } = floor;
    const boss = floor.enemies.find(/** 단상 높이와 길의 종점을 정할 군주를 찾는다. */ e => e.isBoss);
    if (!boss || !map.ground) throw new Error('단상 또는 군주 누락');
    expect(map.ground[boss.pos.y]?.[boss.pos.x]?.level).toBe(1);
    const legacy = visit(visit(createExperimentalClock(game, 10), 'sc_storm_1'), 'sc_storm_2');
    const original = getCurrentFloorState(legacy.game);
    expect(original.map.ground).toBeUndefined();
    expect(floor.enemies.map(
      /** 성소의 적을 생성 순서대로 식별한다. */
      e => e.id)).toEqual(original.enemies.map(
      /** 이전 규칙의 적 배치를 비교 기준으로 삼는다. */
      e => e.id));
    expect(floor.groundItems.map(
      /** 재배치한 물품에서 위치를 제외한다. */
      e => e.item)).toEqual(original.groundItems.map(
      /** 구버전 물품의 속성과 대조한다. */
      e => e.item));
    expect(floor.portals).toHaveLength(2);
    for (const portal of floor.portals ?? []) {
      for (const left of [true, false]) {
        const path = findPath(portal.pos, boss.pos, map.width, map.height,
          /** 7행에서 중앙을 피해 선택한 방향만 통과시킨다. */
          p => p.y !== 7 || (left ? p.x < 10 : p.x > 10),
          /** 보행 경유점이 생기는 이웃만 연결한다. */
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

it('단상에서 실제 근접 타격으로 군주를 처치한 뒤 재방문하면 인장과 보상이 한 번만 남는다',
  /** 군주에게 마지막 일격을 가한 뒤 재방문 시 중복 지급이 없는지 확인한다. */
  () => {
    const initial = createExperimentalClock(createNewRun('storm-1', pack, undefined, 'seven_citadels'));
    const shrine = visit(visit(initial, 'sc_storm_1'), 'sc_storm_2');
    const floor = getCurrentFloorState(shrine.game);
    const boss = floor.enemies.find(/** 타격 대상이 될 군주를 찾는다. */ e => e.isBoss);
    if (!boss) throw new Error('군주 누락');
    // 마지막 일격만 분리하는 특권 진단. 이동과 실제 전투 난이도는 별도로 측정한다.
    const pos = { x: boss.pos.x, y: boss.pos.y + 1 };
    const visible = computeFov(floor.map, pos, shrine.game.player.fovRadius);
    const game = { ...shrine.game, player: { ...shrine.game.player, pos }, visible,
      floors: shrine.game.floors.map(
        /** 현재 층에 결투용 적과 시야만 설정한다. */
        f => f === floor ? { ...f, explored: visible, enemies: [{ ...boss, hp: 1 }] } : f) };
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
    expect(back.game.eventLog.filter(/** 수집 사건이 한 번만 발생했는지 센다. */ e => e.type === 'relic_collected')).toHaveLength(1);
  });

it('성소의 첫 급강하는 예고한 칸에 착지하고 능선에서 두 칸 비키면 피한다', () => {
  const game = createNewRun('siege-0', pack, undefined, 'seven_citadels');
  const enter = (rules: 75 | 76) => visit(visit(createExperimentalClock(game, rules), 'sc_storm_1'), 'sc_storm_2');
  const previous = getCurrentFloorState(enter(75).game);
  expect(previous.enemies.some(e => e.flight)).toBe(false);
  const shrine = enter(76);
  const at = shrine.timeMs + 2600;
  const before = replayClock(shrine, [{ command: 'advance', at }], pack);
  if (!before.ok) throw new Error(before.reason);
  const warning = observeExperimentalClock(before.state, pack).observation.visibleTelegraphs[0];
  expect(warning).toMatchObject({ targetPos: shrine.game.player.pos, earliestImpactAt: at + 600 });
  for (const dodge of [true, false]) {
    const result = replayClock(before.state, [
      { command: 'steer', at, yaw: dodge ? Math.PI / 2 : null }, { command: 'advance', at: at + 600 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    const view = observeExperimentalClock(result.state, pack).observation;
    expect(view.visibleEnemies.find(e => e.id === warning?.actorId)).toMatchObject({ flight: 'dive', lift: 0 });
    expect(view.player.hp < shrine.game.player.hp).toBe(!dodge);
  }
});
