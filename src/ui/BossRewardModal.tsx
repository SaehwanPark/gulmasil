import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import { itemPerformanceSignature, type ItemInstance } from '../engine/index.ts';
import { ItemPresentation } from './ItemPresentation.tsx';

interface BossRewardModalProps {
  readonly observation: PlayerObservation;
  readonly onClaimReward: (itemId: string) => void;
  readonly onClaimShards: () => void;
  readonly onClose: () => void;
}

/** 보류 중인 보상이 있을 때만 장비 후보와 조각 대안을 제시한다. */
export function BossRewardModal({
  observation,
  onClaimReward,
  onClaimShards,
  onClose,
}: BossRewardModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const reward = observation.pendingBossReward;

  useEffect(/** 보상창이 열리면 카드가 키 입력을 받게 한다. */ () => {
    modalCardRef.current?.focus();
  }, []);

  if (!reward) return null;

  const previewByItemId = new Map(
    observation.equipmentPreviews.map(
      /** 보상 후보 ID로 장착 전후 수치를 조회할 수 있게 한다. */
      (preview) => [preview.itemId, preview]),
  );
  const ownedEquipment = [
    observation.player.equippedWeapon,
    observation.player.equippedArmor,
    ...observation.player.inventory,
  ].filter(
    /** 장착 중이거나 가방에 있는 실물 장비만 중복 비교에 넣는다. */
    (item): item is ItemInstance => item !== null && item.kind !== 'consumable');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="boss-reward-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card"
        onClick={/** 카드 안의 보상 선택이 배경 닫기로 전파되지 않게 한다. */ (e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="boss-reward-title">
            {tr('보스 처치 보상 ·')} {localText(reward.bossName)}
          </h2>
          <button type="button" onClick={onClose}>
            {tr('나중에 (Esc)')}
          </button>
        </div>

        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          {tr('아래 장비 중 하나를 선택해 가방에 획득하세요 (0턴).')}
        </p>

        <ul className="modal-item-list">
          {reward.choices.map(/** 각 후보의 성능과 이미 보유한 동등 장비 여부를 함께 보여 준다. */ (item) => {
            const alreadyOwned = item.kind !== 'consumable' && ownedEquipment.some(
              /** 서로 다른 개체도 성능 서명이 같으면 중복으로 본다. */
              (owned) => itemPerformanceSignature(owned) === itemPerformanceSignature(item),
            );
            return (
              <li key={item.id} className="modal-item-row">
                <div className="modal-item-main" style={{ justifyContent: 'space-between' }}>
                  <strong>{localText(item.name)}</strong>
                  <button
                    type="button"
                    disabled={observation.status !== 'playing'}
                    onClick={/** 화면에 제시된 후보 ID로만 수령을 요청한다. */ () => onClaimReward(item.id)}
                  >
                    {tr('선택 획득')}
                  </button>
                </div>
                <ItemPresentation
                  item={item}
                  classId={observation.classId}
                  preview={previewByItemId.get(item.id)}
                />
                {alreadyOwned && (
                  <small className="muted">{tr('이미 보유한 장비와 같은 효과·옵션입니다.')}</small>
                )}
              </li>
            );
          })}
        </ul>
        {observation.reforgeEnabled && reward.shardAlternative !== undefined && (
          <div className="modal-action-bar">
            <p>
              {tr('장비를 고르지 않고 재련 조각 {0}개를 받을 수 있습니다. 가방 공간을 사용하지 않으며, 이 보상은 한 번만 선택할 수 있습니다.', reward.shardAlternative)}
            </p>
            <button
              type="button"
              disabled={observation.status !== 'playing'}
              onClick={onClaimShards}
            >
              {tr('장비 대신 조각 {0}개 수령', reward.shardAlternative)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
