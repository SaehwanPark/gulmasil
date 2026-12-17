import { createExperimentalClock } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { createNewRun } from '../../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './openArena.ts';

const content = getNodeContentPack();

/** 동쪽 단상으로 북쪽 경사 또는 남쪽 네 계단을 거쳐 오른다. */
export function terrace(y: number, pursuit = false, hero = 'warrior') {
  const base = createNewRun('travel-1', content, undefined, 'deep_gauntlet', hero);
  const room = makeOpenArena(base, { x: 4, y }, pursuit ? [makeEnemy('guard', 7, 4)] : []);
  const floors = room.floors.map(/** 평평한 시험장에 높이와 천장 정보를 덧붙인다. */ floor => {
    const ground = floor.map.tiles.map(
      /** 북쪽과 남쪽 진입로를 구분할 지면 행을 만든다. */
      (row, j) => row.map(
        /** 동쪽 단상·경사·계단과 서쪽의 낮은 천장을 좌표로 지정한다. */
        (_, x) => ({
          level: x >= 6 ? 1 : j === 3 && x === 5 ? 0.5 : j === 6 ? Math.max(0, x - 2) / 4 : 0,
          riseX: j === 3 && x === 5 ? 1 : 0, riseY: 0,
          ceiling: x === 3 && j === 4 ? 1.2 : null,
        })));
    return { ...floor, map: { ...floor.map, ground } };
  });
  return createExperimentalClock({ ...room, floors: [...floors, ...base.floors.slice(1)] });
}
