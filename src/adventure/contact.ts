import { tr } from '../i18n/presentation.ts';
import type { observeExperimentalClock } from '../application/experimentalClock.ts';
import { cell } from '../application/motion.ts';

type Frame = ReturnType<typeof observeExperimentalClock>;

/** 즉발 궤적이 끝나는 경계의 바로 다음 칸이 실제 공개 벽일 때만 차단으로 표시한다. */
function stoppedAtWall(frame: Frame) {
  const { shot, observation: view } = frame;
  if (!shot) return false;
  const d = shot.distance + 1e-6;
  const { x, y } = cell({
    x: shot.origin.x + Math.sin(shot.yaw) * d,
    y: shot.origin.y - Math.cos(shot.yaw) * d,
  });
  return view.visible[y]?.[x] && view.tiles[y]?.[x] === 'wall';
}

/** 공개 판정과 같은 사건 구간만 읽는다. 시야 밖 명중에는 이름이나 남은 HP를 추정하지 않는다. */
export function contact(before: Frame, after: Frame) {
  const { observation: view, eventCount } = after;
  if (before.combat === after.combat) return;
  const row = after.combat?.slice().reverse().find(
    /** 두 관찰 사이의 마지막 공격을 찾고 같은 시각에 새로 발사한 즉발 사격도 인정한다. */
    r => r.attack && (r.at > before.timeMs ||
      r.at === after.shot?.at && after.shot?.at !== before.shot?.at));
  if (!row?.attack) return;
  const offset = eventCount - view.recentEvents.length;
  const events = view.recentEvents.slice(Math.max(0, row.from - offset), Math.max(0, row.to - offset));
  const hits = events.filter(
    /** 전투 사건 구간에서 직접 공격 기록만 추린다. */
    e => e.type === 'attacked').filter(
    /** 플레이어가 가한 공격만 명중 알림에 포함한다. */
    e => e.attackerId === view.player.id);
  const kill = events.find(
    /** 플레이어가 처치한 경우에만 완료 표시를 붙인다. */
    e => e.type === 'actor_died' && e.byActorId === view.player.id);
  const hit = hits.find(/** 여러 명중 중 체력이 0이 된 대상을 대표로 우선 표시한다. */ e => e.targetHpAfter === 0) ?? hits[0];
  if (hit) {
    const label = kill ? ' ' + tr('· 처치 완료') : events.some(
      /** 처치가 아니면 밀치기 결과를 우선 안내한다. */
      e => e.type === 'knocked_back') ? ' ' + tr('· 밀침')
      : events.some(
        /** 다른 대표 결과가 없을 때 공개된 화상을 알려 준다. */
        e => e.type === 'status_applied' && e.statusId === 'burning') ? ' ' + tr('· 화상') : '';
    const others = hits.length > 1 ? ' ' + tr('외 {0}명', hits.length - 1) : '';
    const response = events.find(e => e.type === 'melee_response' && e.targetId === hit.targetId);
    const pause = response?.type !== 'melee_response' ? '' : response.interrupted ? ' ' + tr('· 준비 중단')
      : response.pushed ? '' : ' ' + tr('· 버팀');
    const reduced = hit.attenuated ? ' ' + tr('· 거리 감쇠') : '';
    return { text: hit.targetName + ' · ' + hit.damage + ' ' + tr('피해') + reduced + pause + label + others, killed: Boolean(kill) };
  }
  const { outcome } = row.attack;
  const blocked = row.at === after.shot?.at && stoppedAtWall(after);
  const text = outcome === 'miss' ? blocked ? tr('벽에 막힘') : tr('빗나감')
    : outcome === 'interrupted' ? tr('중단됨') : outcome === 'hit' ? tr('명중') : tr('시전 완료');
  return { text, killed: false };
}
