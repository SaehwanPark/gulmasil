import type { ContentPack, SkillDefinition } from '../content/schema.ts';
import { groundHeight } from '../engine/elevation.ts';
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
  const floor = getCurrentFloorState(state.game);
  const { map } = floor;
  const player = state.game.player;
  if (player.stamina < skill.cost.stamina || player.mana < skill.cost.mana || (player.cooldowns[skill.id] ?? 0) > 0) {
    return { state, outcome: 'miss' };
  }

  const origin = state.position ?? player.pos;
  const dx = Math.sin(yaw);
  const dy = -Math.cos(yaw);
  const steps = Math.max(1, Math.ceil(spec.maxDistance / STRIDE_LENGTH));
  const living = floor.enemies.filter(/** 살아 있는 적만 충돌 검사 대상으로 삼는다. */ e => e.hp > 0);

  let pos: Coord = origin;
  let struck: Actor | undefined;
  for (let i = 1; i <= steps; i += 1) {
    const dist = Math.min(spec.maxDistance, i * STRIDE_LENGTH);
    const next: Coord = { x: origin.x + dx * dist, y: origin.y + dy * dist };
    const startTile = cell(pos);
    const nextTile = cell(next);
    if (!inBounds(map, nextTile)) break;
    if (isUnsafeDashTile(map.tiles[nextTile.y]?.[nextTile.x])) break;
    if (!clearPath(map.tiles, pos, next)) break;
    const middle = groundWaypoint(map.tiles, map.ground, startTile, nextTile);
    if (!middle) break;
    const heightDelta = Math.abs(groundHeight(map.ground, startTile) - groundHeight(map.ground, nextTile));
    if (heightDelta > MAX_SAFE_STEP_DELTA) break;

    const blocker = living.find(/** 보폭 끝에서 몸체가 겹치는 첫 적을 찾는다. */ enemy => {
      const center = enemyCenter(state, enemy);
      const gap = bodyRadius + reachRadius(enemy.stature, enemy.form);
      return sameCoord(nextTile, enemy.pos) || Math.hypot(center.x - next.x, center.y - next.y) < gap;
    });
    if (blocker) {
      struck = blocker;
      break;
    }
    pos = next;
  }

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
  const events: GameEvent[] = [{
    type: 'skill_used',
    actorId: player.id,
    skillId: skill.id,
    skillName: skill.name,
    targetPos: endCell,
  }];
  if (!sameCoord(player.pos, endCell)) {
    events.push({ type: 'moved', actorId: player.id, from: player.pos, to: endCell });
  }

  const nextCooldowns = { ...player.cooldowns };
  if (skill.cooldown > 0) nextCooldowns[skill.id] = skill.cooldown;
  const nextPlayer: Actor = {
    ...player,
    pos: endCell,
    stamina: Math.max(0, player.stamina - skill.cost.stamina),
    mana: Math.max(0, player.mana - skill.cost.mana),
    cooldowns: nextCooldowns,
  };

  let enemies = state.enemies;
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

  const visible = computeFov(map, endCell, nextPlayer.fovRadius);
  const explored = mergeExplored(floor.explored, visible);
  const nextFloors = state.game.floors.map(/** 현재 층의 적과 탐색 지도를 갱신한다. */ f =>
    f === floor ? { ...floor, enemies: floorEnemies, explored } : f);
  const game: GameState = {
    ...state.game,
    player: nextPlayer,
    visible,
    turn: state.game.turn + 1,
    floors: nextFloors,
    eventLog: [...state.game.eventLog, ...events],
  };
  return {
    state: {
      ...state,
      game,
      position: pos,
      enemies,
      lastRangedOutcome: { outcome, timeMs: state.timeMs },
      publicEvents: [...state.publicEvents, ...events],
    },
    outcome,
  };
}
