import type { ContentPack } from '../content/schema.ts';
import { tickActorStatusesDetailed, tickSelectedCooldowns } from './tactics.ts';
import type { Actor, GameEvent } from './types.ts';

/** 균사 여왕의 재생은 상태 피해가 처리된 뒤 화상과 중독을 검사한다. */
export function queenRegeneration(actor: Actor) {
  if (actor.kind !== 'fungal_queen' || (actor.bossPhase ?? 1) < 2 || actor.hp <= 0) return undefined;
  return actor.statuses.some(
    /** 화상과 중독은 하나만 남아도 재생을 억제한다. */
    (status) => status.statusId === 'burning' || status.statusId === 'poisoned')
    ? 'suppressed' as const : 'active' as const;
}

/** 생존한 2단계 이상 여왕만 최대 HP를 넘지 않게 2 회복한다. 억제 중에는 원본을 돌려준다. */
export function regenerateFungalQueen(actor: Actor): Actor {
  if (queenRegeneration(actor) !== 'active') return actor;
  return { ...actor, hp: Math.min(actor.maxHp, actor.hp + 2) };
}

/** 정예 재생은 상태 피해 전에 적용한다. 여왕 재생과 기절 면역 갱신은 피해 후 생존한 적에만 적용한다. */
export function tickEnemyEffects(
  actor: Actor,
  content: ContentPack,
  statusIds: ReadonlySet<string>,
  cooldownIds: ReadonlySet<string>,
  effects: { readonly regenerate: boolean; readonly queenRegenerate: boolean; readonly stunImmunity: boolean; readonly barrier?: boolean },
): { readonly actor: Actor; readonly events: readonly GameEvent[] } {
  const cooled = tickSelectedCooldowns(actor, cooldownIds);
  const prepared = {
    ...cooled,
    hp: effects.regenerate && actor.eliteTrait === 'regenerating'
      ? Math.min(actor.maxHp, actor.hp + 1)
      : actor.hp,
  };
  const events: GameEvent[] = [];
  const outcome = tickActorStatusesDetailed(prepared, content, events, statusIds, effects.barrier);
  let updated = outcome.actor;
  if (updated.hp > 0 && effects.queenRegenerate) updated = regenerateFungalQueen(updated);
  if (updated.hp > 0 && effects.stunImmunity && (updated.stunCooldown ?? 0) > 0) {
    updated = { ...updated, stunCooldown: Math.max(0, (updated.stunCooldown ?? 0) - 1) };
  }
  return { actor: updated, events };
}

/** 클래식 적 행동에 맞춰 상태와 재사용 시간을 한 번 진행한다. 여왕 재생과 기절 면역은 별도로 처리한다. */
export function tickEnemyTurn(actor: Actor, content: ContentPack) {
  return tickEnemyEffects(
    actor,
    content,
    new Set(actor.statuses.map(/** 클래식 적 턴 시작 시 존재하는 상태만 이번 틱에 포함한다. */ (status) => status.statusId)),
    new Set(Object.keys(actor.cooldowns)),
    { regenerate: true, queenRegenerate: false, stunImmunity: false },
  );
}
