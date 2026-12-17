import { sentry } from '../../src/application/court.ts';
import { createExperimentalClock, startAdventure } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../../src/engine/step.ts';

/** 실제 중정 입구에서 북쪽 한 칸에 방패병을 놓는다. 긴 연타와 동시 처치에만 체력을 지정한다. */
export function shieldLine(hero: string, back = 'open', hp = 25) {
  const pack = getNodeContentPack();
  const { game } = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', hero), pack);
  const floor = getCurrentFloorState(game);
  const { x, y } = game.player.pos;
  const spot = { x, y: y - 2 };
  const rank = back === 'leader' ? 'captain' : 'shield';
  const front = sentry(pack, rank, { x, y: y - 1 }, 'front', 'test');
  const enemies = [{ ...front, hp, maxHp: hp }];
  if (back === 'ally') enemies.push(sentry(pack, 'soldier', spot, 'back', 'test'));
  const tiles = floor.map.tiles.map((row, j) => row.map((t, i) =>
    back === 'wall' && j === spot.y && i === spot.x ? 'wall' as const : t));
  const ground = floor.map.ground?.map((row, j) => row.map((s, i) =>
    back === 'ledge' && j === spot.y && i === spot.x ? { ...s, level: s.level - 2 } : s));
  return createExperimentalClock({ ...game, floors: [{ ...floor, enemies, map: { ...floor.map, ground, tiles } }] });
}
