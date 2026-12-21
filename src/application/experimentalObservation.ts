import type { GameEvent, GameState } from '../engine/types.ts';
import { getCurrentFloorState } from '../engine/step.ts';

/** 현재 층에서 공개할 생존 적의 ID를 구한다. */
function visibleIds(game: GameState): readonly string[] {
  return getCurrentFloorState(game).enemies
    .filter(
      /** 현재 시야에 들어온 살아 있는 적만 인정한다. */
      (enemy) => enemy.hp > 0 && Boolean(game.visible[enemy.pos.y]?.[enemy.pos.x]))
    .map(/** 비공개 전투 수치 없이 가시성 대조에 쓸 ID만 남긴다. */ (enemy) => enemy.id);
}

/** 사건 발생 시점의 가시성만 사용해 숨은 액터의 식별자를 제거한다. */
export function publicExperimentalEvents(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  identified?: ReadonlySet<string>,
): readonly GameEvent[] {
  const known = identified ?? new Set([before.player.id, ...visibleIds(before), ...visibleIds(after)]);
  const publicEvents: GameEvent[] = [];
  for (const event of events) {
    if (event.type === 'moved' && event.actorId !== before.player.id) continue;
    if ('itemId' in event) continue;
    if (event.type === 'attacked') {
      if (!known.has(event.targetId)) continue;
      if (!known.has(event.attackerId)) {
        publicEvents.push({ ...event, attackerId: 'unknown', attackerName: '알 수 없는 적' });
      } else {
        publicEvents.push(event);
      }
      continue;
    }
    if (event.type === 'guard_resolved') {
      if (!known.has(event.attackerId)) {
        publicEvents.push({ ...event, attackerId: 'unknown', attackerName: '알 수 없는 적' });
      } else {
        publicEvents.push(event);
      }
      continue;
    }
    if ('targetId' in event && !known.has(event.targetId)) continue;
    if ('actorId' in event && !known.has(event.actorId)) continue;
    if (event.type === 'actor_died') {
      const allowed = known.has(event.byActorId) || ['status', 'terrain', 'hazard', 'unknown'].includes(event.byActorId);
      publicEvents.push(allowed ? event : { ...event, byActorId: 'unknown' });
      continue;
    }
    if (event.type === 'boss_reward_offered' && !known.has(event.bossId)) {
      publicEvents.push({ ...event, bossId: 'unknown', bossName: '알 수 없는 보스' });
      continue;
    }
    if (event.type === 'boss_reward_converted' && !known.has(event.bossId)) {
      publicEvents.push({ ...event, bossId: 'unknown' });
      continue;
    }
    if ('bossId' in event && !known.has(event.bossId)) continue;
    publicEvents.push(event);
  }
  return publicEvents;
}
