import type { ContentPack, EnemyDefinition } from '../content/schema.ts';
import { clearPath } from './direct.ts';
import { groundWaypoint } from './ground.ts';
import { findPath } from '../engine/pathfinding.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { sameCoord, type Actor, type Coord, type GameState } from '../engine/types.ts';

/** 일반 적의 전리품·경험치 예산과 개체 키는 유지하고 전투 속성만 교체한다. */
export function transformEnemy(actor: Actor, def: EnemyDefinition, pos: Coord): Actor {
  return { ...actor, kind: def.id, name: def.name, form: def.adventureForm, pos,
    hp: def.maxHp, maxHp: def.maxHp, attack: def.attack, defense: def.defense, fovRadius: def.fovRadius,
    rangedRange: def.rangedRange, rangedDamage: def.rangedDamage,
    inflictStatusId: def.inflictStatusId, inflictDuration: def.inflictDuration };
}

/** 첫 출발 때 한 번만 계단 방향의 빈 바닥에 배치한다. 생성 RNG와 층 재진입에는 영향이 없다. */
export function introduce(game: GameState, pack: ContentPack, rules: number): GameState {
  const intro = pack.scenarios.get(game.scenarioId)?.adventureIntro;
  const def = intro && pack.enemies.get(intro);
  if (!def || rules < (def.adventureForm === 'hound' ? 39 : 40)) return game;
  const floor = getCurrentFloorState(game);
  const { map, enemies } = floor;
  if (rules >= 59 && enemies.some(e => e.kind === intro && e.form)) return game;
  const goal = map.stairsDownPos ?? floor.portals?.[0]?.pos;
  if (!goal) return game;
  const wide = (p: Coord) => def.adventureForm === 'hound' || [-1, 1].every(d =>
    map.tiles[p.y]?.[p.x + d] === 'floor' && map.tiles[p.y + d]?.[p.x] === 'floor');
  const route = findPath(map.startPos, goal, map.width, map.height,
    p => map.tiles[p.y]?.[p.x] !== 'wall', (a, b) => Boolean(groundWaypoint(map.tiles, map.ground, a, b, 0)));
  const distance = (p: Coord) => Math.hypot(p.x - map.startPos.x, p.y - map.startPos.y);
  const slot = enemies.filter(e => e.tier === 'minion' && !e.isBoss && !e.eliteTrait)
    .sort((a, b) => distance(a.pos) - distance(b.pos))[0];
  const free = (p: Coord) => map.tiles[p.y]?.[p.x] === 'floor' && wide(p) &&
    ![...enemies, ...floor.groundItems, ...floor.encounters].some(e => sameCoord(p, e.pos));
  const visible = (p: Coord) => game.visible[p.y]?.[p.x] && clearPath(map.tiles, map.startPos, p);
  const byRange = (a: Coord, b: Coord) => Math.abs(distance(a) - 4) - Math.abs(distance(b) - 4);
  const path = route?.slice(1, 6).filter(p => free(p) && visible(p)).sort(byRange);
  const open = () => map.tiles.flatMap((row, y) => row.flatMap((tile, x) =>
    tile === 'floor' && distance({ x, y }) >= 2 && free({ x, y }) ? [{ x, y }] : []));
  const aligned = (p: Coord) => {
    const dx = Math.abs(p.x - map.startPos.x), dy = Math.abs(p.y - map.startPos.y);
    return !dx || !dy || dx === dy;
  };
  const nearby = () => open().filter(p => visible(p) && distance(p) <= def.fovRadius).sort(byRange);
  const lane = def.adventureForm === 'beetle' ? nearby().find(aligned) : undefined;
  const pos = lane ?? path?.[0] ?? nearby()[0] ?? route?.find(p => distance(p) >= 2 && free(p));
  if (!slot || !pos) return game;
  // 출발 방에서 함께 보인 잔여 병력은 가장 가까운 시야 밖 바닥으로 옮긴다.
  const occupied = new Set<string>();
  const next = enemies.map(e => {
    if (e === slot) return transformEnemy(e, def, pos);
    if (!game.visible[e.pos.y]?.[e.pos.x] || e.isBoss) return e;
    const gap = (p: Coord) => Math.hypot(p.x - e.pos.x, p.y - e.pos.y);
    const behind = open().filter(p => !game.visible[p.y]?.[p.x] && !sameCoord(p, pos) && distance(p) > e.fovRadius + 1 &&
      !occupied.has(p.x + ',' + p.y)).sort((a, b) => gap(a) - gap(b))[0];
    if (!behind) return e;
    occupied.add(behind.x + ',' + behind.y);
    return { ...e, pos: behind };
  });
  return { ...game, floors: game.floors.map(f => f === floor ? { ...f, enemies: next } : f) };
}
