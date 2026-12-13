import { expect, it } from 'vitest';
import { previewSkill } from '../src/application/skillPreview.ts';
import { aimFloor } from '../src/adventure/aim.ts';
import { dangerTiles, threatened } from '../src/adventure/threats.ts';
import { arcs, contacts } from '../src/application/direct.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { terrace } from './fixtures/terrace.ts';

const pack = getNodeContentPack();
const state = terrace(4, true);
const view = observeExperimentalClock(state, pack).observation;
const east = Math.PI / 2;
const shot = { kind: 'aim', attack: 'shoot', yaw: east } as const;

it('단상 아래로 쏜 화살은 절벽에서 막히고 노출된 몸체에만 맞는다', () => {
  const shooter = { ...view, shootRange: 8 };
  const blocked = projectilePath(shooter, shot);
  expect(blocked?.distance).toBeCloseTo(1.5);
  expect(blocked?.targets).toEqual([]);
  expect(projectilePath(shooter, { ...shot, pitch: Math.atan(.3) })?.targets).toEqual(view.visibleEnemies);
  expect(projectilePath(shooter, { ...shot, pitch: Math.atan(.8) })?.targets).toEqual([]);
  const edge = { x: 5, y: 4 };
  const target = { id: 'guard', pos: { x: 6, y: 4 } };
  expect(contacts(view.tiles, edge, east, arcs.dagger, [target], view.ground)).toEqual([]);
});

it('언덕이 양방향 시야와 광역 위험을 함께 가린다', () => {
  const map = getCurrentFloorState(state.game).map;
  if (!map.ground) throw new Error('검증용 단상 필요');
  const ground = map.ground.map(row => row.map((s, x) => x === 5 ? { ...s, level: 3 } : s));
  const targetPos = { x: 7, y: 4 };
  expect(computeFov({ ...map, ground }, view.position, 6)[4]?.[7]).toBe(false);
  expect(computeFov({ ...map, ground }, targetPos, 6)[4]?.[4]).toBe(false);
  const warning = { actorId: 'guard', actorName: '경비', damage: 3, targetPos, radius: 4, label: '위험', earliestImpactAt: 500 };
  const hidden = { ...view, ground, visibleTelegraphs: [warning] };
  expect(threatened(hidden, view.position)).toBe(false);
  expect(dangerTiles(hidden)).not.toContainEqual(view.position);
  expect(dangerTiles(hidden)).toContainEqual(targetPos);
});

it('경사 교점이 평면보다 앞에 있고 벽 너머 바닥을 선택하지 않는다', () => {
  const ramp = observeExperimentalClock(terrace(3), pack).observation;
  const pitch = -Math.atan(.36);
  expect(aimFloor(ramp, east, pitch)?.x).toBeCloseTo(5);
  const tiles = ramp.tiles.map(row => row.map((t, x) => x === 5 ? 'wall' as const : t));
  expect(aimFloor({ ...ramp, tiles }, east, pitch)).toBeUndefined();
});

it.each([0, .3, .8])('사냥꾼의 기울기 %s 사격 미리보기와 300ms 실제 명중이 일치한다', slope => {
  const ranger = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', 'ranger');
  const game = { ...state.game, classId: ranger.classId, player: { ...ranger.player, pos: view.position } };
  const start = createExperimentalClock(game);
  const intent = { ...shot, pitch: Math.atan(slope) };
  const predicted = projectilePath(observeExperimentalClock(start, pack).observation, intent);
  const result = replayClock(start, [
    { command: 'submit', at: 0, intent }, { command: 'advance', at: 300 },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  const hits = result.state.publicEvents.flatMap(e => e.type === 'attacked' ? [e.targetId] : []);
  expect(hits).toEqual(slope === .3 ? ['guard'] : []);
  expect(hits).toEqual(predicted?.targets.map(e => e.id));
});

it('능선 뒤의 적 유무가 조준 후보·거부 사유·공개 사건을 바꾸지 않는다', () => {
  function behindRidge(guard: boolean) {
    const initial = terrace(4, guard);
    const floor = getCurrentFloorState(initial.game);
    if (!floor.map.ground) throw new Error('검증용 단상 필요');
    const ground = floor.map.ground.map(row => row.map((s, x) => x === 5 ? { ...s, level: 3 } : s));
    const map = { ...floor.map, ground };
    const visible = computeFov(map, view.position, 6);
    const game = { ...initial.game, visible, floors: [{ ...floor, map, explored: visible }, ...initial.game.floors.slice(1)] };
    const start = createExperimentalClock(game);
    const before = observeExperimentalClock(start, pack).observation;
    const rejected = replayClock(start, [{ command: 'submit', at: 0, intent: { kind: 'melee', targetId: 'guard' } }], pack);
    const after = replayClock(start, [{ command: 'advance', at: 1200 }], pack);
    if (!after.ok) throw new Error(after.reason);
    return { before, rejected, events: after.state.publicEvents };
  }
  expect(behindRidge(true)).toEqual(behindRidge(false));
});

it('도약 정점에서 바닥 조준과 전술 지도가 같은 단상 위의 지점을 허용한다', () => {
  const scene = terrace(4, true, 'pyromancer');
  const lifted = { ...scene, air: { foot: .63, speed: 0, at: 10, launch: null } };
  const view = observeExperimentalClock(lifted, pack).observation;
  const skill = view.skills.find(entry => entry.id === 'flame_nova');
  if (!skill) throw new Error('지점 기술 누락');
  const aimed = aimFloor(view, east, -Math.atan(.49 / 3));
  expect(aimed?.x).toBeCloseTo(7);
  for (const target of [aimed, { x: 7, y: 4 }]) {
    if (!target) throw new Error('조준 지점 누락');
    expect(previewSkill(view, skill, target)).toMatchObject({ error: '', targets: ['guard'] });
    expect(replayClock(lifted, [{ command: 'submit', at: 0, intent: { kind: 'cast', skillId: skill.id, target } }], pack).ok).toBe(true);
  }
});
