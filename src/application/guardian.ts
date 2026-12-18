import type { ContentPack } from '../content/schema.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord, GameState } from '../engine/types.ts';
import type { ClockRules } from './clockRules.ts';
import { fieldCompanies } from './stroll.ts';
import { anchor } from './fieldPlan.ts';
import { sentry } from './court.ts';
import { inBlast, contacts } from './direct.ts';

export const sweep = { reach: 3.25, halfAngle: Math.PI * .42 };
export const strikes = {
  sweep: { label: '팔 휩쓸기 · 뒤로', power: 6, radius: 0 },
  crush: { label: '내려찍기 · 옆으로', power: 6, radius: 1.15 },
  fissure: { label: '바닥 균열 · 원 밖으로', power: 7, radius: 1.65 },
} as const;
export type Strike = keyof typeof strikes;

/** 심장과 성소의 수호자에게만 거대 공격 판정을 적용한다. */
export function giant(actor: Actor) {
  return actor.stature === 'heart' || actor.stature === 'shrine';
}

/** 고정된 방향 또는 지면을 공격한다. 단계를 넘어도 이미 보인 예고는 바뀌지 않는다. */
export function guardianAim(actor: Actor, player: Coord, last?: Strike) {
  const dx = player.x - actor.pos.x, dy = player.y - actor.pos.y;
  const phase = actor.bossPhase ?? 1;
  const strike: Strike = phase === 2 && last !== 'fissure' ? 'fissure'
    : Math.hypot(dx, dy) <= sweep.reach && last !== 'sweep' ? 'sweep' : 'crush';
  return { strike, yaw: Math.atan2(dx, -dy), ranged: false,
    duration: phase === 3 ? 760 : strike === 'fissure' ? 1450 : 1150,
    ...(strike !== 'sweep' && { mark: player }) };
}

/** 휩쓸기는 예고한 방향, 다른 타격은 표시한 중심과 반경으로 현재 위치의 피격을 검사한다. */
export function guardianContact(game: GameState, actor: Actor, player: Coord, strike: Strike, yaw: number, mark?: Coord) {
  const { tiles, ground } = getCurrentFloorState(game).map;
  return strike === 'sweep'
    ? contacts(tiles, actor.pos, yaw, sweep, [{ id: game.player.id, pos: player }], ground).length > 0
    : Boolean(mark && inBlast(tiles, mark, strikes[strike].radius, player, ground));
}

/** 한 타격으로 두 경계를 지나도 증원은 한 번뿐이다. 처치한 경우에는 통로만 연다. */
export function fracture(game: GameState, pack: ContentPack, rules: ClockRules) {
  const floor = getCurrentFloorState(game);
  if (!floor.gateBossId) return game;
  const keeper = floor.enemies.find(/** 균열 단계를 바꿀 심장 수호자를 찾는다. */ e => e.stature === 'heart');
  if (!keeper || keeper.hp <= 0) return game;
  const before = keeper.bossPhase ?? 1;
  const phase = keeper.hp * 100 <= keeper.maxHp * 35 ? 3 : keeper.hp * 100 <= keeper.maxHp * 70 ? 2 : 1;
  if (phase <= before) return game;
  const enemies = floor.enemies.map(
    /** 다른 적은 그대로 두고 수호자의 단계만 갱신한다. */
    enemy => enemy === keeper ? { ...enemy, bossPhase: phase } : enemy);
  if (before === 1) {
    const at = anchor(floor.map, { x: 9, y: 19 });
    const free = ({ x, y }: Coord) => floor.map.tiles[y]?.[x] === 'floor' &&
      Math.hypot(x - game.player.pos.x, y - game.player.pos.y) >= 2 &&
      !enemies.some(e => e.pos.x === x && e.pos.y === y);
    // 불길 안쪽으로 나설 자리가 막혔으면 원래 북쪽 진입로를 사용한다.
    const inner = rules >= 50 && fieldCompanies(game.scenarioId, rules) && free(at(11, 11));
    const wave: readonly [number, number, 'scout' | 'soldier'][] = [
      [5, 8, 'scout'], [13, 8, 'scout'], inner ? [11, 11, 'soldier'] : [9, 7, 'scout'],
    ];
    for (const [column, row, rank] of wave) {
      const pos = at(column, row);
      if (!free(pos)) continue;
      enemies.push({ ...sentry(pack, rank, pos, 'breach-' + column, 'breach'), isSummoned: true, fovRadius: 9 });
    }
  }
  return { ...game, floors: game.floors.map(
    /** 현재 층에만 단계와 증원 결과를 반영한다. */
    f => f === floor ? { ...floor, enemies } : f) };
}
