import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import { getReforgeShardValue, type ItemInstance } from '../engine/index.ts';
import {
  getInventoryDisplayItems,
  getInventoryShortcutLabel,
  ItemPresentation,
} from './ItemPresentation.tsx';

interface InventoryModalProps {
  readonly observation: PlayerObservation;
  readonly selectedItemId?: string | undefined;
  readonly onSelectItem: (itemId: string) => void;
  readonly onUseOrEquip: (item: ItemInstance) => void;
  readonly onDrop: (item: ItemInstance) => void;
  readonly salvageConfirmationItemId?: string | null | undefined;
  readonly onSalvage: (item: ItemInstance) => void;
  readonly onClose: () => void;
}

/** 소모품과 장비를 분리해 보여 주되 키보드와 마우스는 같은 물품 ID를 선택한다. */
export function InventoryModal({
  observation,
  selectedItemId,
  onSelectItem,
  onUseOrEquip,
  onDrop,
  salvageConfirmationItemId,
  onSalvage,
  onClose,
}: InventoryModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLLIElement | null>(null);
  const items = observation.player.inventory;
  const displayItems = getInventoryDisplayItems(items);
  const previewByItemId = new Map(
    observation.equipmentPreviews.map(/** 선택 물품의 장착 결과를 ID로 찾도록 준비한다. */ (preview) => [preview.itemId, preview]),
  );
  const sections = [
    { label: tr('소모품'), items: displayItems.filter(
      /** 직접 사용할 수 있는 물품을 첫 구역에 모은다. */
      (item) => item.kind === 'consumable') },
    { label: tr('장비'), items: displayItems.filter(
      /** 착용 가능한 물품을 장비 구역으로 분리한다. */
      (item) => item.kind !== 'consumable') },
  ];
  const activeItem =
    displayItems.find(
      /** 이전 선택이 남아 있으면 가방 정렬 뒤에도 그 개체를 유지한다. */
      (i) => i.id === selectedItemId) ?? displayItems[0] ?? null;

  useEffect(/** 가방을 열 때 목록 탐색을 받을 카드로 초점을 옮긴다. */ () => {
    modalCardRef.current?.focus();
  }, []);

  useEffect(/** 선택한 물품이 달라지면 그 행이 보일 만큼만 스크롤한다. */ () => {
    selectedRowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeItem?.id]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card inventory-modal"
        onClick={/** 목록 선택과 물품 조작이 가방 닫기로 이어지지 않게 한다. */ (e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="inventory-modal-title">
            {tr('가방 (')}{items.length}/{observation.unlimitedInventory ? '∞' : 12}{tr(') · a–l 빠른 선택 / ↑↓ 전체 탐색')}
          </h2>
          <button type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>

        <div className="equipped-summary">
          {observation.reforgeEnabled && (
            <div className="muted" role="status">
              {tr('재련 조각')} {observation.reforgeShards ?? 0}{tr('개 · 무기/방어구 분해는 0턴')}
            </div>
          )}
          <div>
            <span className="muted">{tr('장착 무기:')}</span>{' '}
            <strong>
              {observation.player.equippedWeapon
                ? `${localText(observation.player.equippedWeapon.name)} (${localText(observation.player.equippedWeapon.description)})`
                : tr('없음')}
            </strong>
          </div>
          <div>
            <span className="muted">{tr('장착 방어구:')}</span>{' '}
            <strong>
              {observation.player.equippedArmor
                ? tr('{0} (방어 +{1})', observation.player.equippedArmor.name, observation.player.equippedArmor.defenseBonus ?? 0)
                : tr('없음')}
            </strong>
          </div>
        </div>

        {items.length === 0 && (
          <p className="muted" style={{ padding: '8px 0' }}>
            {tr('가방이 비어 있습니다. 바닥의 아이템 위에서 [G] 키로 주울 수 있습니다.')}
          </p>
        )}
        <ul
          className="modal-item-list"
          role="listbox"
          tabIndex={0}
          aria-label={tr('가방 아이템')}
          aria-activedescendant={
            activeItem ? `inventory-item-${activeItem.id}` : undefined
          }
        >
          {sections.flatMap(/** 구역 제목과 물품 행을 하나의 탐색 목록으로 이어 붙인다. */ (section) => [
            <li
              key={`${section.label}-heading`}
              role="presentation"
              className="item-section-heading"
            >
              <h3>{localText(section.label)} ({section.items.length})</h3>
            </li>,
            ...(section.items.length === 0
              ? [
                  <li
                    key={`${section.label}-empty`}
                    role="presentation"
                    className="item-section-empty muted"
                  >
                    {tr('없음')}
                  </li>,
                ]
              : section.items.map(/** 각 행에 전체 목록 기준의 순번과 선택 상태를 표시한다. */ (item) => {
                  const idx = displayItems.findIndex(
                    /** 구역이 나뉘어도 같은 ID의 전체 목록 위치를 사용한다. */
                    (candidate) => candidate.id === item.id);
                  const shortcutLabel = getInventoryShortcutLabel(idx);
                  const isSelected = activeItem?.id === item.id;
                  return (
                    <li
                      key={item.id}
                      id={`inventory-item-${item.id}`}
                      ref={isSelected ? selectedRowRef : undefined}
                      role="option"
                      aria-selected={isSelected}
                      className={`modal-item-row ${isSelected ? 'selected' : ''}`}
                      onClick={/** 물품을 사용하기 전 해당 행으로 선택만 옮긴다. */ () => onSelectItem(item.id)}
                    >
                      <div className="modal-item-main">
                        <span className="slot-letter">{localText(shortcutLabel)}</span>
                        <strong>{localText(item.name)}</strong>
                      </div>
                      <ItemPresentation
                        item={item}
                        classId={observation.classId}
                        preview={previewByItemId.get(item.id)}
                        showDetails={false}
                      />
                    </li>
                  );
                })),
          ])}
        </ul>

        {activeItem && (
          <div className="modal-action-bar">
            <div className="modal-action-details">
              <strong>{tr('선택:')} {localText(activeItem.name)}</strong>
              <ItemPresentation
                item={activeItem}
                classId={observation.classId}
                preview={previewByItemId.get(activeItem.id)}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={/** 현재 선택한 개체의 종류에 따라 사용 또는 착용을 요청한다. */ () => onUseOrEquip(activeItem)}
              >
                {activeItem.kind === 'consumable'
                  ? tr('사용 (Enter)')
                  : tr('장착 (Enter)')}
              </button>
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={/** 선택한 물품 하나를 버리도록 요청한다. */ () => onDrop(activeItem)}
              >
                {tr('버리기 (Del)')}
              </button>
              {observation.reforgeEnabled && activeItem.kind !== 'consumable' && (
                <button
                  type="button"
                  disabled={observation.status !== 'playing'}
                  aria-label={
                    salvageConfirmationItemId === activeItem.id
                      ? tr('{0} 분해 확인', activeItem.name)
                      : tr('{0} 분해, 재련 조각 {1}개', activeItem.name, getReforgeShardValue(activeItem))
                  }
                  onClick={/** 재련을 지원할 때 선택 장비를 분해 확인 절차에 넘긴다. */ () => onSalvage(activeItem)}
                >
                  {salvageConfirmationItemId === activeItem.id
                    ? tr('분해 확인 (+{0}조각)', getReforgeShardValue(activeItem))
                    : tr('분해 (+{0}조각, S)', getReforgeShardValue(activeItem))}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
