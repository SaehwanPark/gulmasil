import { MeshLambertMaterial } from 'three';
import { stoneFaces } from '../src/adventure/stone.ts';
import { expect, it } from 'vitest';
import { distantScenery } from '../src/application/scenery.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { corridor, pass } from './fixtures/pass.ts';

it.each([29.49, 29.51, 30, 31])('복도 y=%s에서 문 너머 끝 벽까지 이어지고 계단 정보는 숨긴다',
  /** 시점의 소수 좌표가 바뀌어도 열린 문과 닫힌 문 너머의 원경을 구분한다. */
  y => {
    const { map, explored } = getCurrentFloorState(corridor().game);
    const cells = distantScenery(map, { x: 3, y }, explored);
    for (let row = 0; row <= 22; row++) {
      expect(cells.find(/** 복도 중앙선에서 검사할 행의 표면을 찾는다. */ cell => cell.x === 3 && cell.y === row)).toEqual({
        x: 3, y: row, wall: row === 0, surface: undefined,
      });
    }
    expect(cells.filter(
      /** 18행에 보이는 벽만 남긴다. */
      cell => cell.y === 18 && cell.wall).map(
      /** 양쪽 벽의 가로 위치를 읽는다. */
      cell => cell.x)).toEqual([0, 6]);
    expect(explored[2]?.[3]).toBe(false);
    const closed = getCurrentFloorState(corridor(true).game);
    expect(distantScenery(closed.map, { x: 3, y }, closed.explored).some(
      /** 닫힌 문보다 북쪽인 원경이 새어 나왔는지 본다. */
      cell => cell.y < 15)).toBe(false);
  });

it('고개에서 관문 아래 바닥이 보이고 골짜기에서는 능선 뒤가 가려진다',
  /** 고개와 골짜기의 원경 차이가 탐색 기억을 바꾸지 않는지 확인한다. */
  () => {
    for (const x of [5, 10]) {
      const { map, explored } = getCurrentFloorState(pass(x).game);
      const cells = distantScenery(map, { x, y: 24 }, explored);
      expect(cells.some(/** 원경에 관문 아래 칸이 포함됐는지 검사한다. */ cell => cell.x === 10 && cell.y === 3)).toBe(x === 10);
      expect(explored[3]?.[10]).toBe(false);
    }
  });

it('같은 벽면은 입체가 시작되는 경계를 왕복해도 한 번만 바뀌고 멀어지면 평면으로 돌아온다', () => {
  const stone = new MeshLambertMaterial();
  const panels = stoneFaces(stone, () => true);
  try {
    const groups = [8.6, 8.01, 7.99, 8.01, 7.99, 8.01, 8.6].map(distance => {
      panels.reset(false, 2, 15 + distance);
      panels.add(2, 0, 15, 0, 1, 0x746d74, distance);
      expect(panels.raised.count + panels.flat.count).toBe(1);
      return panels.raised.count;
    });
    expect(groups).toEqual([0, 0, 1, 1, 1, 1, 0]);
    panels.reset(false, 2, 23);
    expect(panels.raised.count + panels.flat.count).toBe(0);
  } finally {
    panels.dispose();
    stone.dispose();
  }
});
