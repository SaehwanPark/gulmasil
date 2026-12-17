import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, setExperimentalPaused, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { dive } from './fixtures/dive.ts';

const pack = getNodeContentPack();

/**
 * 동쪽으로 급강하를 피한 뒤 착지한 적을 서쪽 근접 공격으로 맞힌다.
 * @throws 회피나 반격 입력이 거부되면 중단한다.
 */
function counter(start: ExperimentalClockState) {
  const dodge = replayClock(start, [
    { at: 850, command: 'submit', intent: { kind: 'move', dir: 'e' } },
    { at: 1400, command: 'advance' },
  ], pack);
  if (!dodge.ok) throw new Error(dodge.reason);
  const view = observeExperimentalClock(dodge.state, pack).observation;
  expect(view.player.hp).toBe(start.game.player.hp);
  expect(view.visibleEnemies[0]).toMatchObject({ lift: 0, pos: { x: 14, y: 21 } });
  expect(view.meleeTargets).toContain(view.visibleEnemies[0]?.id);
  const hit = replayClock(dodge.state, [
    { at: 1450, command: 'submit', intent: { kind: 'aim', attack: 'melee', yaw: -Math.PI / 2 } },
    { at: 1650, command: 'advance' },
  ], pack);
  if (!hit.ok) throw new Error(hit.reason);
  expect(hit.state.publicEvents.at(-1)).toMatchObject({ type: 'attacked', attackerId: 'player' });
  return hit.state;
}

it('예고 중 복원해도 급강하가 회피를 따라가지 않으며 전사가 기본 공격으로 반격한다',
  /** 공개 예고 도중 저장을 복원한 뒤 회피·반격한 결과를 연속 진행과 비교한다. */
  () => {
    const pending = replayClock(dive(), [{ at: 800, command: 'advance' }], pack);
    if (!pending.ok) throw new Error(pending.reason);
    const view = observeExperimentalClock(pending.state, pack).observation;
    expect(view.visibleTelegraphs[0]).toMatchObject({ targetPos: view.player.pos, earliestImpactAt: 1400 });
    const saved = decodeAdventure(encodeAdventure(pending.state), pack);
    if (!saved) throw new Error('급강하 복원 실패');
    expect(counter(setExperimentalPaused(saved.state, false))).toEqual(counter(pending.state));
  });

it('사냥꾼은 공중 몸체를 올려 겨냥해야 한다', /** 궁수의 수평 사격과 위로 겨눈 사격에서 공중 표적 포함 여부를 비교한다. */ () => {
  const view = observeExperimentalClock(dive('ranger'), pack).observation;
  const shot = { kind: 'aim', attack: 'shoot', yaw: 0 } as const;
  expect(projectilePath(view, shot)?.targets).toEqual([]);
  expect(projectilePath(view, { ...shot, pitch: .4 })?.targets).toEqual(view.visibleEnemies);
});

it('저공 부유는 낮은 단차만 넘고 벽과 낮은 천장에 막힌다', /** 저공 이동의 허용 단차와 벽·천장 충돌 경계를 확인한다. */ () => {
  const a = { x: 0, y: 0 }, b = { x: 1, y: 0 };
  const low = { level: 0, riseX: 0, riseY: 0, ceiling: null };
  const high = { ...low, level: .5 };
  const tiles = [['floor', 'floor']];
  const ground = [[low, high]];
  expect(groundWaypoint(tiles, ground, a, b)).toBeUndefined();
  expect(groundWaypoint(tiles, ground, a, b, .4)).toBeDefined();
  expect(groundWaypoint([['floor', 'wall']], ground, a, b, .4)).toBeUndefined();
  expect(groundWaypoint(tiles, [[low, { ...high, ceiling: 2 }]], a, b, .4)).toBeUndefined();
});

it('술사는 회피 후 예고된 착지점에 광역기를 터뜨린다', /** 술사가 착지 지점을 조준해 회피 직후 광역기로 적을 맞혀야 한다. */ () => {
  const result = replayClock(dive('pyromancer'), [
    { at: 850, command: 'submit', intent: { kind: 'move', dir: 'e' } },
    { at: 1400, command: 'submit', intent: { kind: 'cast', skillId: 'flame_nova', target: { x: 14, y: 21 } } },
    { at: 2100, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  expect(result.state.publicEvents.some(
    /** 공개 사건에서 플레이어에게 귀속된 타격을 찾는다. */
    e => e.type === 'attacked' && e.attackerId === 'player')).toBe(true);
});
