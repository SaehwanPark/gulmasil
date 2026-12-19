import { expect, it } from 'vitest';
import { decideAuto } from '../src/application/clockAuto.ts';
import {
  clockMovement, findKnownPath, findNearestExplorationTarget, projectObservation, type PlayerObservation,
} from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import { createNewRun } from '../src/engine/step.ts';
import type { Coord } from '../src/engine/types.ts';

const pack = getNodeContentPack();
const base = projectObservation(createNewRun('travel-1', pack, undefined, 'deep_gauntlet'), pack);
const explore = { mode: 'explore', steps: 0 } as const;
const start = { x: 0, y: 0 };
const east = { x: 1, y: 0 };
const goal = { x: 2, y: 0 };

/** 탐색 판단에 쓰이는 공개 격자만 축소한다. 경계 너머의 실제 지형은 주지 않는다. */
function grid(tiles: PlayerObservation['tiles'], pos: Coord = start): PlayerObservation {
  return {
    ...base, tiles, mapWidth: tiles[0]?.length ?? 0, mapHeight: tiles.length,
    player: { ...base.player, pos, equippedArmor: null },
    visibleEnemies: [], visibleGroundItems: [], visibleTelegraphs: [], relicHere: false,
  };
}

it('가시 적은 명시한 도착점에만 허용하고 탐색 경계와 경유지에서 제외한다', () => {
  const obs = grid([['floor', 'floor', 'floor', 'unknown']]);
  const enemy = projectObservation(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet'), pack).visibleEnemies[0];
  if (!enemy) throw new Error('가시 적이 필요합니다.');
  const occupied = { ...obs, visibleEnemies: [{ ...enemy, pos: east }] };
  expect(findKnownPath(occupied, east)).toEqual([east]);
  expect(findKnownPath(occupied, goal)).toBeNull();
  expect(findNearestExplorationTarget(occupied)).toBeNull();
  expect(findNearestExplorationTarget({ ...occupied, visibleEnemies: [{ pos: goal }] })).toBeNull();
  expect(decideAuto(occupied, explore)).toEqual({ stop: '위협 발견' });
});

it('경로의 동률은 위쪽 행, 같은 거리의 탐색 경계는 서쪽보다 동쪽을 먼저 선택한다', () => {
  const detour = grid([
    ['floor', 'floor', 'floor'],
    ['floor', 'wall', 'floor'],
    ['floor', 'floor', 'floor'],
  ], { x: 0, y: 1 });
  const target = { x: 2, y: 1 };
  expect(findKnownPath(detour, target)).toEqual([east, target]);
  const fork = grid([['unknown', 'floor', 'floor', 'floor', 'unknown']], goal);
  const next = { x: 3, y: 0 };
  expect(findNearestExplorationTarget(fork)).toEqual(next);
  expect(decideAuto(fork, explore)).toEqual({
    plan: { mode: 'explore', steps: 1, destination: next }, intent: { kind: 'move', dir: 'e' },
  });
});

it('지면 정보가 없고 양옆이 막힌 모서리는 규칙 5까지만 통과한다', () => {
  const obs = grid([['floor', 'wall', 'wall'], ['wall', 'floor', 'unknown']]);
  const diagonal = { x: 1, y: 1 };
  for (const rules of [5, 6]) {
    const movement = clockMovement(rules);
    expect(findKnownPath(obs, diagonal, movement)).toEqual(rules === 5 ? [diagonal] : null);
    expect(findNearestExplorationTarget(obs, movement)).toEqual(rules === 5 ? diagonal : null);
    expect(decideAuto(obs, explore, undefined, movement)).toEqual(rules === 5
      ? { plan: { mode: 'explore', steps: 1, destination: diagonal }, intent: { kind: 'move', dir: 'se' } }
      : { stop: '안전한 탐색 경로 없음' });
  }
});

it.each([
  { boots: false, crossing: true, level: 0, pass: false },
  { boots: true, crossing: false, level: 0, pass: false },
  { boots: true, crossing: true, level: .75, pass: true },
  { boots: true, crossing: true, level: 1, pass: false },
])('가시 함정의 부력 횡단과 단차 $boots / $crossing / $level', ({ boots, crossing, level, pass }) => {
  const def = pack.items.get('floating_boots');
  if (!def) throw new Error('부유 장화 누락');
  const equippedArmor = boots ? createBaseItemInstance(def, 'boots') : null;
  const obs = grid([['floor', 'spike_trap', 'floor', 'unknown']]);
  const flat = { level: 0, ceiling: null, riseX: 0, riseY: 0 };
  const bridge = { ...flat, level, ...(crossing && { crossing: true as const }) };
  const view = { ...obs, player: { ...obs.player, equippedArmor }, ground: [[flat, bridge, flat, null]] };
  for (const movement of ['grid', 'body'] as const) {
    expect(findKnownPath(view, goal, movement)).toEqual(pass ? [east, goal] : null);
    expect(findNearestExplorationTarget(view, movement)).toEqual(pass ? goal : null);
    expect(decideAuto(view, explore, undefined, movement)).toEqual(pass
      ? { plan: { mode: 'explore', steps: 1, destination: east }, intent: { kind: 'move', dir: 'e' } }
      : { stop: '안전한 탐색 경로 없음' });
  }
});
