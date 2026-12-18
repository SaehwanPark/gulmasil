import type { Coord } from '../engine/types.ts';
import type { View } from './crypt.ts';
import { stepMs } from '../application/experimentalClock.ts';

interface Walk {
  readonly from: Coord;
  readonly to: Coord;
  readonly start: number;
  readonly duration: number;
}
export type Walks = ReadonlyMap<string, Walk>;

/** 표시 시각(ms)에 확정된 두 칸 사이만 보간한다. */
export function position(walk: Walk, now: number) {
  const t = Math.min(1, Math.max(0, (now - walk.start) / walk.duration));
  return {
    x: walk.from.x + (walk.to.x - walk.from.x) * t,
    y: walk.from.y + (walk.to.y - walk.from.y) * t,
    t,
  };
}

/** 연속 관찰된 인접 이동만 유지한다. 시야 재진입과 순간 이동은 즉시 표시한다. */
export function trackWalks(before: View, after: View, walks: Walks, now: number): Walks {
  const next = new Map<string, Walk>();
  if (before.currentFloor !== after.currentFloor) return next;
  const previous = new Map([before.player, ...before.visibleEnemies].map(
    /** 연속 목격 여부를 대조하도록 직전의 공개 좌표를 ID별로 색인한다. */
    a => [a.id, a.pos]));
  for (const { id, pos } of [after.player, ...after.visibleEnemies]) {
    const old = previous.get(id);
    if (!old) continue;
    const distance = Math.max(Math.abs(pos.x - old.x), Math.abs(pos.y - old.y));
    const active = walks.get(id);
    const player = id === after.player.id;
    if (distance === 1 && (player || after.visible[old.y]?.[old.x])) {
      const from = active ? position(active, now) : old;
      next.set(id, { from, to: pos, start: now, duration: player ? stepMs.player : stepMs.enemy });
    } else if (!distance && active && now < active.start + active.duration &&
      (player || after.visible[Math.round(active.from.y)]?.[Math.round(active.from.x)])) {
      next.set(id, active);
    }
  }
  return next;
}

/** 현재 공개된 적의 등장·공격 시작 시각(ms)만 보존한다. 숨은 경로를 추정하지 않는다. */
export interface Reaction {
  readonly entered?: number | undefined;
  readonly struck?: number | undefined;
  readonly attacked?: number | undefined;
}
export type Reactions = ReadonlyMap<string, Reaction>;

/** 현재 보이는 적의 등장 200ms·공격 360ms 연출을 추적하고 층이 바뀌면 기록을 버린다. */
export function trackReactions(before: View, after: View, prior: Reactions, attackers: ReadonlySet<string>, now: number,
  intercepted?: ReadonlySet<string>): Reactions {
  const next = new Map<string, Reaction>();
  if (before.currentFloor !== after.currentFloor) return next;
  const known = new Set(before.visibleEnemies.map(/** 직전 시야에 있던 ID를 모아 새 등장을 구분한다. */ enemy => enemy.id));
  for (const { id } of after.visibleEnemies) {
    const old = prior.get(id);
    const entered = known.has(id) ? old?.entered : now;
    const attacked = attackers.has(id) ? now : old?.attacked;
    const struck = intercepted?.has(id) ? now : old?.struck;
    if ((struck !== undefined && now - struck < 240) || (entered !== undefined && now - entered < 200) || (attacked !== undefined && now - attacked < 360)) {
      next.set(id, { entered, attacked, struck });
    }
  }
  return next;
}

/** 확정 공격 직후 내밀고 회수한다. 공격 전 AI 의도나 다음 행동은 표시하지 않는다. */
export function reactionPose(reaction: Reaction | undefined, now: number) {
  const t = reaction?.entered === undefined ? 1 : Math.min(1, Math.max(0, (now - reaction.entered) / 200));
  const age = reaction?.attacked === undefined ? 360 : now - reaction.attacked;
  const thrust = age < 0 || age >= 360 ? 0 : age < 75 ? 1 - 0.65 * (1 - age / 75) ** 2
    : (1 + Math.cos(Math.PI * (age - 75) / 285)) / 2;
  const recoil = reaction?.struck === undefined ? 0 : .16 * Math.max(0, 1 - (now - reaction.struck) / 240);
  return { recoil, opacity: 0.08 + 0.92 * t * t * (3 - 2 * t), thrust };
}

/** 한 칸마다 양발을 한 번씩 내딛는다. 정지와 동작 감소 시에는 기본 자세로 돌아간다. */
export function walkingPose(progress: number, reduced: boolean) {
  const swing = reduced || progress <= 0 || progress >= 1 ? 0 : Math.sin(progress * 2 * Math.PI);
  return { swing, bounce: Math.abs(swing) };
}
