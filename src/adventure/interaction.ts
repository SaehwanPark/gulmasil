import { tr } from '../i18n/presentation.ts';
import type { ClockIntent } from '../application/experimentalClock.ts';
import type { View } from './crypt.ts';
import { lockReason } from './guidance.ts';

type Interaction = { label: string } & (
  | { kind: 'direct'; intent: ClockIntent }
  | { kind: 'oneWay'; intent: Extract<ClockIntent, { kind: 'portal' }> }
  | { kind: 'choices' | 'pack' | 'locked' }
);

/** 종·장치·유물에 맞는 상호작용 동사를 전장별로 고른다. */
function objectiveAction(view: View) {
  if (view.court) return tr('종 울리기');
  if (view.street === 'bridge') return tr('도개교 내리기');
  if (view.hall === 'doors') return tr('중앙 봉인 해제');
  if (view.street === 'market' || view.hall === 'heart' || view.rules >= 82 && view.relicRequired) return tr('{0} 회수', view.relicName);
  return tr('유물 회수');
}

/** HUD와 조사 입력이 같은 대상을 가리킨다. 편도 이동은 경고를 읽고 별도로 확정한다. */
export function interaction(view: View): Interaction {
  if (view.relicHere) return {
    kind: 'direct', label: objectiveAction(view),
    intent: { kind: 'pickup' },
  };
  if (view.encounterHere) {
    const [choice] = view.encounterChoicesHere;
    // 사용 가능 여부로 걸러서 위험을 감수하거나 포기하는 결정을 대신하지 않는다.
    if (choice && view.encounterChoicesHere.length === 1 && !choice.unavailable) {
      const hp = choice.hpCost ? ' · HP −' + choice.hpCost : '';
      const stamina = choice.staminaCost ? ' · ST −' + choice.staminaCost : '';
      return {
        kind: 'direct', label: view.encounterHere.name + ' · ' + choice.label + hp + stamina,
        intent: { kind: 'field', action: { type: 'interact', choiceId: choice.id } },
      };
    }
    return { kind: 'choices', label: tr('조사 ·') + ' ' + view.encounterHere.name };
  }
  if (view.campaign?.guide) return { kind: 'pack', label: tr('대화 ·') + ' ' + view.campaign.guide.speaker };
  if (view.forgeHere) return { kind: 'pack', label: tr('대장간 · 제작 / 출정') };
  if (view.shopHere) return { kind: 'pack', label: tr('상점 · 거래 / 출정') };
  if (view.isHub) return { kind: 'pack', label: tr('관문 선택') };
  if (view.portalHere) {
    const portal = view.visiblePortals.find(
      /** 발밑 관문의 최신 통행 조건을 관찰 목록에서 다시 읽는다. */
      p => p.id === view.portalHere?.id);
    const blocked = portal ? lockReason(view, portal) : tr('관문을 찾을 수 없습니다');
    if (!portal || blocked) return { kind: 'locked', label: view.portalHere.label + ' · ' + blocked };
    if (portal.bidirectional) return {
      kind: 'direct', label: portal.label,
      intent: { kind: 'portal', action: { type: 'travel_portal', portalId: portal.id } },
    };
    return {
      kind: 'oneWay', label: tr('편도 경로 확인 ·') + ' ' + portal.label,
      intent: { kind: 'portal', action: { type: 'travel_portal', portalId: portal.id, confirmOneWay: true } },
    };
  }
  if (view.onStairs) {
    const kind = view.onStairs === 'up' ? 'ascend' : view.onStairs === 'down' ? 'descend' : 'use_exit';
    // 남문이 출발점인 두 전장에서는 회수 전까지 목표를 가리지 않는다. 조사 시 거부 판정은 엔진에 맡긴다.
    if (kind === 'use_exit' && (view.street === 'market' || view.hall === 'heart')) {
      return { kind: 'direct', label: view.relicCollected ? tr('남문으로 탈출') : '', intent: { kind } };
    }
    if (kind === 'use_exit' && view.rules >= 82 && view.relicRequired && !view.relicCollected) {
      return { kind: 'direct', label: tr('먼저 {0} 회수', view.relicName), intent: { kind } };
    }
    return { kind: 'direct', label: tr('계단 이용'), intent: { kind } };
  }
  const item = view.itemsHere[0];
  return { kind: 'direct', label: item ? tr('줍기 ·') + ' ' + item.name : '', intent: { kind: 'pickup' } };
}
