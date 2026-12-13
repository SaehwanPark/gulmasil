import { expect, it } from 'vitest';
import { distantScenery } from '../src/application/scenery.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { corridor, pass } from './fixtures/pass.ts';

it.each([29.49, 29.51, 30, 31])('복도 y=%s에서 문 너머 끝 벽까지 이어지고 계단 정보는 숨긴다', y => {
  const { map, explored } = getCurrentFloorState(corridor().game);
  const cells = distantScenery(map, { x: 3, y }, explored);
  for (let row = 0; row <= 22; row++) {
    expect(cells.find(cell => cell.x === 3 && cell.y === row)).toEqual({
      x: 3, y: row, wall: row === 0, surface: undefined,
    });
  }
  expect(cells.filter(cell => cell.y === 18 && cell.wall).map(cell => cell.x)).toEqual([0, 6]);
  expect(explored[2]?.[3]).toBe(false);
  const closed = getCurrentFloorState(corridor(true).game);
  expect(distantScenery(closed.map, { x: 3, y }, closed.explored).some(cell => cell.y < 15)).toBe(false);
});

it('고개에서 관문 아래 바닥이 보이고 골짜기에서는 능선 뒤가 가려진다', () => {
  for (const x of [5, 10]) {
    const { map, explored } = getCurrentFloorState(pass(x).game);
    const cells = distantScenery(map, { x, y: 24 }, explored);
    expect(cells.some(cell => cell.x === 10 && cell.y === 3)).toBe(x === 10);
    expect(explored[3]?.[10]).toBe(false);
  }
});
