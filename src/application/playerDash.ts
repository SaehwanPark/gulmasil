import type { ContentPack, SkillDefinition } from '../content/schema.ts';
import { groundHeight, type Ground } from '../engine/elevation.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import { effectiveDefense, effectiveMeleePower, isActorStunned } from '../engine/tactics.ts';
import { inBounds, sameCoord, type Actor, type Coord, type GameEvent, type GameState } from '../engine/types.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { groundWaypoint } from './ground.ts';
import { isStrongEnemy } from './guard.ts';
import { bodyRadius, cell, reachRadius } from './motion.ts';

export interface DashSpec {
  readonly maxDistance: number;
  readonly windupMs: number;
  readonly staggerMs: number;
}

const STRIDE_LENGTH = 0.2;
const MAX_SAFE_STEP_DELTA = 0.5;
const DASH_BLADE_REACH = 1.05;

/** 스킬 데이터에서 돌진 사양을 읽는다. 일반 기술은 undefined다. */
export function dashSpecOf(skill: Pick<SkillDefinition, 'effects'> | undefined): DashSpec | undefined {
  if (!skill) return undefined;
  const effect = skill.effects.find(/** 데이터로 선언한 dash 효과만 추출한다. */ entry => entry.type === 'dash');
  return effect?.type === 'dash'
    ? { maxDistance: effect.maxDistance, windupMs: effect.windupMs, staggerMs: effect.staggerMs }
    : undefined;
}

/** 벽·미확인·독구름·함정 타일은 발도 돌진으로 자동 진입하지 않는다. */
export function isUnsafeDashTile(tile: string | undefined): boolean {
  return !tile || tile === 'wall' || tile === 'unknown' ||
    tile === 'poison_cloud' || tile === 'fire_trap' || tile === 'spike_trap';
}

/**
 * 돌진 출발점부터 안전 보폭 검사를 수행해 실제 정지 좌표와 첫 충돌 적을 반환한다.
 * 미리보기에서는 공개된 가시 적 목록만 넘겨 숨은 정보를 노출하지 않는다.
 */
function traceDashStop<T extends Pick<Actor, 'id' | 'pos' | 'stature' | 'form'>>(
  tiles: readonly (readonly string[])[],
  ground: Ground | undefined,
  width: number,
  height: number,
  origin: Coord,
  yaw: number,
  maxDistance: number,
  living: readonly T[],
  enemyCenter: (enemy: T) => Coord,
): { readonly pos: Coord; readonly blockerIndex: number } {
  const dx = Math.sin(yaw);
  const dy = -Math.cos(yaw);
  const steps = Math.max(1, Math.ceil(maxDistance / STRIDE_LENGTH));
  const map = { tiles, ground, width, height };
  let pos: Coord = origin;
  for (let i = 1; i <= steps; i += 1) {
    const dist = Math.min(maxDistance, i * STRIDE_LENGTH);
    const next: Coord = { x: origin.x + dx * dist, y: origin.y + dy * dist };
    const startTile = cell(pos);
    const nextTile = cell(next);
    if (!inBounds(map, nextTile)) break;
    if (isUnsafeDashTile(tiles[nextTile.y]?.[nextTile.x])) break;
    if (!clearPath(tiles, pos, next)) break;
    const middle = groundWaypoint(tiles, ground, startTile, nextTile);
    if (!middle) break;
    const heightDelta = Math.abs(groundHeight(ground, startTile) - groundHeight(ground, nextTile));
    if (heightDelta > MAX_SAFE_STEP_DELTA) break;

    const blockerIndex = living.findIndex(/** 보폭 끝에서 몸체가 겹치는 첫 적을 찾는다. */ enemy => {
      const center = enemyCenter(enemy);
      const gap = bodyRadius + reachRadius(enemy.stature, enemy.form);
      return sameCoord(nextTile, enemy.pos) || Math.hypot(center.x - next.x, center.y - next.y) < gap;
    });
    if (blockerIndex >= 0) {
      return { pos, blockerIndex };
    }
    pos = next;
  }
  return { pos, blockerIndex: -1 };
}

/** 공개 관찰 정보만으로 돌진 예고 경로의 안전한 정지 좌표를 계산한다. */
export function previewDashEndpoint(
  view: {
    readonly tiles: readonly (readonly string[])[];
    readonly ground?: Ground | undefined;
    readonly position: Coord;
    readonly visibleEnemies: readonly Pick<Actor, 'id' | 'pos' | 'stature' | 'form'>[];
  },
  maxDistance: number,
  yaw: number,
): Coord {
  const width = view.tiles[0]?.length ?? 0;
  const height = view.tiles.length;
  return traceDashStop(
    view.tiles, view.ground, width, height, view.position, yaw, maxDistance,
    view.visibleEnemies, /** 관찰 좌표는 이미 현재 표시 위치다. */ enemy => enemy.pos,
  ).pos;
}

/**
 * 돌진 이동만 안전하게 수행해 위치·시야·탐색 지도를 갱신하고 첫 충돌 적을 반환한다.
 * 단일 타격(resolvePlayerDash)과 복합 돌진(storm_flurry/sky_pierce)이 같은 이동·안전 규칙을 공유한다.
 */
export function movePlayerDash(
  state: ExperimentalClockState,
  spec: DashSpec,
  yaw: number,
  enemyCenter: (s: ExperimentalClockState, actor: Actor) => Coord,
): {
  readonly state: ExperimentalClockState;
  readonly pos: Coord;
  readonly endCell: Coord;
  readonly struck: Actor | undefined;
  readonly movedEvent: GameEvent | undefined;
} {
  const floor = getCurrentFloorState(state.game);
  const { map } = floor;
  const player = state.game.player;
  const origin = state.position ?? player.pos;
  const dx = Math.sin(yaw);
  const dy = -Math.cos(yaw);
  const living = floor.enemies.filter(/** 살아 있는 적만 충돌 검사 대상으로 삼는다. */ e => e.hp > 0);
  const traced = traceDashStop(
    map.tiles, map.ground, map.width, map.height, origin, yaw, spec.maxDistance, living,
    /** 권위 엔진의 적 중심 좌표를 반환한다. */ enemy => enemyCenter(state, enemy),
  );
  const pos = traced.pos;
  let struck: Actor | undefined = traced.blockerIndex >= 0 ? living[traced.blockerIndex] : undefined;

  // 적 몸체 앞에서 정지한 경우 바로 앞 칼끝 사거리 안의 첫 적도 명중시킨다.
  if (!struck) {
    const tip: Coord = { x: pos.x + dx * DASH_BLADE_REACH, y: pos.y + dy * DASH_BLADE_REACH };
    struck = living.find(/** 정지 지점 바로 앞의 적을 칼끝으로 확인한다. */ enemy => {
      const center = enemyCenter(state, enemy);
      const gap = bodyRadius + reachRadius(enemy.stature, enemy.form);
      return Math.hypot(center.x - tip.x, center.y - tip.y) <= gap + 0.15 && clearPath(map.tiles, pos, center);
    });
  }

  const endCell = cell(pos);
  const movedEvent: GameEvent | undefined = sameCoord(player.pos, endCell)
    ? undefined
    : { type: 'moved', actorId: player.id, from: player.pos, to: endCell };
  const visible = computeFov(map, endCell, player.fovRadius);
  const explored = mergeExplored(floor.explored, visible);
  const nextFloors = state.game.floors.map(/** 이동 후 시야와 탐색 지도를 현재 층에 반영한다. */ f =>
    f === floor ? { ...floor, explored } : f);
  const game: GameState = {
    ...state.game,
    player: { ...player, pos: endCell },
    visible,
    floors: nextFloors,
  };
  return {
    state: { ...state, game, position: pos },
    pos,
    endCell,
    struck,
    movedEvent,
  };
}

/** 비강적 피격 대상을 짧게 경직시키고 공개 melee_response 사건을 덧붙인다. */
export function staggerDashTargets(
  state: ExperimentalClockState,
  targetIds: readonly string[],
  staggerMs: number,
): ExperimentalClockState {
  if (!targetIds.length) return state;
  const floor = getCurrentFloorState(state.game);
  let enemies = state.enemies;
  const extraEvents: GameEvent[] = [];
  for (const id of targetIds) {
    const target = floor.enemies.find(/** 살아 있는 피격 적만 경직 판정한다. */ e => e.id === id && e.hp > 0);
    if (!target) continue;
    const entry = enemies.find(/** 대상 적의 경직 가능 여부를 확인한다. */ step => step.id === id);
    const strong = isStrongEnemy(target, entry);
    extraEvents.push({
      type: 'melee_response',
      targetId: target.id,
      targetName: target.name,
      interrupted: !strong,
      pushed: false,
    });
    if (!strong && entry) {
      enemies = enemies.map(/** 비강적 피격 대상을 짧게 경직시킨다. */ step =>
        step.id !== id ? step : {
          ...step, phase: 'ready', at: state.timeMs + staggerMs, staggerAt: state.timeMs, windup: undefined,
        });
    }
  }
  if (!extraEvents.length) return state;
  return {
    ...state,
    enemies,
    game: { ...state.game, eventLog: [...state.game.eventLog, ...extraEvents] },
    publicEvents: [...state.publicEvents, ...extraEvents],
  };
}

/**
 * 백철 검사(draw.ts)의 보폭 검사를 플레이어용으로 일반화해 벽·적·절벽·독구름·함정·천장 경계에서 안전하게 정지한다.
 */
export function resolvePlayerDash(
  state: ExperimentalClockState,
  skill: SkillDefinition,
  yaw: number,
  content: ContentPack,
  enemyCenter: (s: ExperimentalClockState, actor: Actor) => Coord,
): { readonly state: ExperimentalClockState; readonly outcome: 'hit' | 'miss' | 'interrupted' } {
  const spec = dashSpecOf(skill);
  if (!spec || isActorStunned(state.game.player, content)) {
    return { state, outcome: 'interrupted' };
  }
  const player = state.game.player;
  if (player.stamina < skill.cost.stamina || player.mana < skill.cost.mana || (player.cooldowns[skill.id] ?? 0) > 0) {
    return { state, outcome: 'miss' };
  }

  const moved = movePlayerDash(state, spec, yaw, enemyCenter);
  const floor = getCurrentFloorState(moved.state.game);
  const endCell = moved.endCell;
  const struck = moved.struck;
  const events: GameEvent[] = [{
    type: 'skill_used',
    actorId: player.id,
    skillId: skill.id,
    skillName: skill.name,
    targetPos: endCell,
  }];
  if (moved.movedEvent) events.push(moved.movedEvent);

  const nextCooldowns = { ...player.cooldowns };
  if (skill.cooldown > 0) nextCooldowns[skill.id] = skill.cooldown;
  const nextPlayer: Actor = {
    ...moved.state.game.player,
    stamina: Math.max(0, player.stamina - skill.cost.stamina),
    mana: Math.max(0, player.mana - skill.cost.mana),
    cooldowns: nextCooldowns,
  };

  let enemies = moved.state.enemies;
  let floorEnemies = floor.enemies;
  let outcome: 'hit' | 'miss' = 'miss';

  if (struck) {
    outcome = 'hit';
    const dmgEffect = skill.effects.find(/** 돌진 피해 배율을 데이터에서 읽는다. */ e => e.type === 'damage');
    const mult = dmgEffect?.type === 'damage' ? (dmgEffect.powerMultiplier ?? 1) : 1.25;
    const raw = Math.round(effectiveMeleePower(nextPlayer) * mult);
    const dmg = Math.max(1, raw - effectiveDefense(struck, content));
    const hp = Math.max(0, struck.hp - dmg);
    events.push({
      type: 'attacked',
      attackerId: nextPlayer.id,
      attackerName: nextPlayer.name,
      targetId: struck.id,
      targetName: struck.name,
      damage: dmg,
      targetHpAfter: hp,
    });
    const entry = enemies.find(/** 대상 적의 경직 가능 여부를 확인한다. */ step => step.id === struck.id);
    const strong = isStrongEnemy(struck, entry);
    if (hp > 0) {
      events.push({
        type: 'melee_response',
        targetId: struck.id,
        targetName: struck.name,
        interrupted: !strong,
        pushed: false,
      });
      if (!strong && entry) {
        enemies = enemies.map(/** 비강적 피격 대상을 짧게 경직시킨다. */ step =>
          step.id !== struck.id ? step : {
            ...step, phase: 'ready', at: state.timeMs + spec.staggerMs, staggerAt: state.timeMs, windup: undefined,
          });
      }
    } else {
      events.push({ type: 'actor_died', actorId: struck.id, actorName: struck.name, byActorId: nextPlayer.id });
    }
    floorEnemies = floorEnemies.map(/** 피격 적의 체력을 반영한다. */ e => e.id === struck.id ? { ...e, hp } : e);
  }

  const nextFloors = moved.state.game.floors.map(/** 현재 층의 적 상태를 반영한다. */ f =>
    f === floor ? { ...floor, enemies: floorEnemies } : f);
  const game: GameState = {
    ...moved.state.game,
    player: nextPlayer,
    turn: moved.state.game.turn + 1,
    floors: nextFloors,
    eventLog: [...moved.state.game.eventLog, ...events],
  };
  return {
    state: {
      ...moved.state,
      game,
      enemies,
      lastRangedOutcome: { outcome, timeMs: state.timeMs },
      publicEvents: [...moved.state.publicEvents, ...events],
    },
    outcome,
  };
}
