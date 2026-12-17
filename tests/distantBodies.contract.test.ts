import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, turnView } from '../src/application/experimentalClock.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { makeEnemy } from './fixtures/openArena.ts';
import { corridor, pass } from './fixtures/pass.ts';

const pack = getNodeContentPack();
const shot = { kind: 'aim', attack: 'shoot', yaw: 0 } as const;

/**
 * 폭풍 고개에서 지정한 행에 궁수를 마주 보게 놓고 시야를 다시 계산한다.
 * @throws 기준 궁수가 없으면 중단한다.
 */
function ridge(seed: string, y: number) {
  const start = startAdventure(createNewRun(seed, pack, undefined, 'seven_citadels', 'ranger'), pack);
  const { game } = visit(start, 'sc_storm_1');
  const floor = getCurrentFloorState(game);
  const guard = floor.enemies.find(/** 좌표 (14, 16)의 표적을 찾는다. */ e => e.pos.x === 14 && e.pos.y === 16);
  if (!guard) throw new Error('고개 궁수 없음');
  const pos = { x: 14, y };
  const visible = computeFov(floor.map, pos, game.player.fovRadius);
  return { ...game, visible, player: { ...game.player, pos },
    floors: game.floors.map(
      /** 현재 층에 새 시야와 기준 경비만 남긴다. */
      f => f === floor ? { ...f, explored: visible, enemies: [guard] } : f) };
}

it.each(['storm-1', 'storm-3', 'storm-8'])('%s 고개의 8→7→8→9칸에서 공개된 몸체에 같은 직선이 닿는다',
  /** 거리 경계를 왕복하며 공개된 몸체와 직선 공격의 일치를 확인한다. */
  seed => {
    for (const y of [24, 23, 24, 25]) {
      const game = ridge(seed, y);
      const state = createExperimentalClock(game);
      const view = observeExperimentalClock(state, pack).observation;
      const previous = observeExperimentalClock(createExperimentalClock(game, 15), pack).observation;
      expect(view.tiles).toEqual(previous.tiles);
      expect(view.visibleEnemies).toHaveLength(y === 23 ? 1 : 0);
      if (y !== 23) expect(view.outlines).toEqual([{ pos: { x: 14, y: 16 }, foot: 2, scale: expect.any(Number) }]);
      expect(projectilePath(previous, shot)?.targets).toHaveLength(y === 23 ? 1 : 0);
      expect(projectilePath(view, shot)?.impacts).toHaveLength(1);
      const result = replayClock(state, [
        { command: 'submit', at: 0, intent: shot },
        { command: 'look', at: 100, yaw: Math.PI, pitch: 0 },
        { command: 'advance', at: 300 },
      ], pack);
      if (!result.ok) throw new Error(result.reason);
      expect(result.state.lastRangedOutcome?.outcome).toBe('hit');
      expect(observeExperimentalClock(result.state, pack).observation.outlines).toBeUndefined();
    }
  });

it('가려진 경비병과 빈 골짜기는 공개 관찰과 미리보기가 같다',
  /** 골짜기의 가려진 적을 제거해도 공개 시야와 미리보기는 그대로여야 한다. */
  () => {
    const state = pass(5);
    const empty = createExperimentalClock({ ...state.game,
      floors: state.game.floors.map(/** 같은 골짜기에서 적만 제거한 대조군을 만든다. */ f => ({ ...f, enemies: [] })) });
    expect(observeExperimentalClock(state, pack)).toEqual(observeExperimentalClock(empty, pack));
    const ridge = pass(10);
    expect(observeExperimentalClock(turnView(ridge, Math.PI, 0), pack).observation.outlines).toBeUndefined();
  });

it('능선 위로 보인 머리에만 닿고 능선 뒤의 지도 기억은 그대로다',
  /** 머리만 노출됐을 때 사선은 허용하되 숨은 지면과 대상 지정은 제한해야 한다. */
  () => {
    const { game } = pass(10);
    const floor = getCurrentFloorState(game);
    /** 능선 높이와 규칙 버전을 지정해 경비가 있거나 없는 시계를 만든다. */
    function rise(level: number, rules: 17 | 18, hidden = false) {
      const ground = floor.map.ground?.map(
        /** 시야를 가릴 높이를 행별로 적용한다. */
        (row, y) => row.map(
          /** 14행의 능선만 지정한 만큼 올린다. */
          s => y === 14 ? { ...s, level } : s));
      const map = { ...floor.map, ground };
      const enemies = hidden ? [] : floor.enemies;
      return createExperimentalClock({ ...game, floors: [{ ...floor, map, enemies }, ...game.floors.slice(1)] }, rules);
    }
    const high = { ...shot, pitch: Math.atan(.021) };
    const before = observeExperimentalClock(rise(1, 17), pack).observation;
    const state = rise(1, 18);
    const view = observeExperimentalClock(state, pack).observation;
    expect(projectilePath(before, high)?.distance).toBeCloseTo(10.5);
    expect(view.tiles).toEqual(before.tiles);
    expect(projectilePath(view, shot)?.impacts).toHaveLength(0);
    expect(projectilePath(view, high)?.distance).toBeCloseTo(18.63);
    const result = replayClock(state, [
      { command: 'submit', at: 0, intent: high }, { command: 'advance', at: 300 },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.lastRangedOutcome?.outcome).toBe('hit');
    const hidden = rise(1.5, 18), empty = rise(1.5, 18, true);
    expect(observeExperimentalClock(hidden, pack)).toEqual(observeExperimentalClock(empty, pack));
    for (const initial of [hidden, empty]) {
      expect(replayClock(initial, [{ command: 'submit', at: 0, intent: { kind: 'shoot', targetId: 'guard' } }], pack))
        .toMatchObject({ ok: false, reason: 'no_target' });
    }
  });

it('닫힌 복도 뒤의 적과 전리품은 복원·회전·사격 뒤에도 공개 기록을 바꾸지 않는다',
  /** 닫힌 복도 안쪽 배치가 복원 후 조준·사격의 공개 결과에 영향을 주지 않아야 한다. */
  () => {
    const empty = corridor(true);
    const floor = getCurrentFloorState(empty.game);
    const potion = pack.items.get('healing_potion');
    if (!potion) throw new Error('물약 누락');
    const item = createBaseItemInstance(potion, 'hidden');
    const hidden = createExperimentalClock({ ...empty.game, floors: [{ ...floor, enemies: [makeEnemy('guard', 3, 9)],
      groundItems: [{ pos: { x: 3, y: 8 }, item }] }, ...empty.game.floors.slice(1)] });
    const views = [empty, hidden].map(/** 복원한 뒤 같은 움직임과 사격을 재생해 관찰·사선·사건을 모은다. */ state => {
      const restored = decodeAdventure(encodeAdventure(state), pack);
      if (!restored) throw new Error('복도 복원 실패');
      const result = replayClock(restored.state, [
        { at: 0, command: 'resume' }, { at: 0, command: 'steer', yaw: Math.PI / 2 },
        { at: 60, command: 'look', yaw: .1, pitch: 0 }, { at: 100, command: 'steer', yaw: null },
        { at: 150, command: 'look', yaw: 0, pitch: 0 }, { at: 150, command: 'primary', down: true },
        { at: 300, command: 'advance' },
      ], pack);
      if (!result.ok) throw new Error(result.reason);
      const snapshot = observeExperimentalClock(result.state, pack);
      return { snapshot, path: projectilePath(snapshot.observation, shot), events: result.state.publicEvents };
    });
    expect(views[1]).toEqual(views[0]);
  });

it.each([38, 43, 44] as const)('규칙 %i의 감옥에서 미탐색 높이를 가로지르는 사수 식별 시점을 보존한다', rules => {
  const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_03', 'warrior'), pack, rules);
  const result = replayClock(initial, [
    { at: 120, command: 'steer', yaw: -Math.PI / 4 },
    { at: 540, command: 'steer', yaw: 0 },
    { at: 1650, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  const view = observeExperimentalClock(result.state, pack).observation;
  const archer = ({ pos }: { pos: { x: number; y: number } }) => pos.x === 39 && pos.y === 34;
  expect(view.visibleEnemies.some(archer)).toBe(rules >= 44);
  expect(Boolean(view.outlines?.some(archer))).toBe(rules < 44);
});
