import { rayTile } from './aim.ts';
import type { ClockIntent } from '../application/experimentalClock.ts';
import type { View } from './crypt.ts';

export type Attack = Extract<ClockIntent, { targetId: string }>;

/** 화면 가장자리의 인접 대각선까지 보조한다. 동점은 거리와 ID 순으로 정한다. */
export function pickTarget(view: View, yaw: number, kind: Attack['kind'], skillId?: string) {
  const candidates: Attack[] = kind === 'melee'
    ? view.meleeTargets.map(/** 허용된 근접 대상마다 실행 후보를 구성한다. */ targetId => ({ kind, targetId }))
    : view.rangedChoices.filter(
      /** 요청한 공격 종류와 기술 ID에 해당하는 선택지만 남긴다. */
      choice => choice.kind === kind && (choice.kind !== 'skill' || choice.skillId === skillId));
  const origin = view.player.pos;
  return candidates.flatMap(/** 전방 45도 이내에서 몸통 한쪽이라도 보이는 후보에 정렬 기준을 붙인다. */ intent => {
    const enemy = view.visibleEnemies.find(/** 공개된 적 목록에서만 후보 ID를 좌표로 바꾼다. */ e => e.id === intent.targetId);
    if (!enemy) return [];
    const dx = enemy.pos.x - origin.x, dy = enemy.pos.y - origin.y;
    const distance = Math.hypot(dx, dy);
    const alignment = (dx * Math.sin(yaw) - dy * Math.cos(yaw)) / distance;
    if (alignment < Math.SQRT1_2 - 1e-9) return [];
    // 몸통 좌우가 모두 벽에 가리면 자동 선택하지 않는다.
    const shift = 0.15 / distance;
    if (!rayTile(view, dx + dy * shift, dy - dx * shift) &&
        !rayTile(view, dx - dy * shift, dy + dx * shift)) return [];
    return [{ intent, enemy, alignment, distance }];
  }).sort(
    /** 조준선에 더 가까운 후보를 우선하고 동률은 거리와 ID로 푼다. */
    (a, b) => b.alignment - a.alignment || a.distance - b.distance ||
      (a.enemy.id < b.enemy.id ? -1 : a.enemy.id > b.enemy.id ? 1 : 0))[0];
}
