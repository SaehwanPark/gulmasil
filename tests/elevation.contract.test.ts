import { expect, it } from 'vitest';
import { aimFloor } from '../src/adventure/aim.ts';
import { dangerTiles, threatened } from '../src/adventure/threats.ts';
import { arcs, contacts } from '../src/application/direct.ts';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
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
