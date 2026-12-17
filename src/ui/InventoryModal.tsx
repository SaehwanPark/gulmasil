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
    observation.equipmentPreviews.map((preview) => [preview.itemId, preview]),
  );
  const sections = [
    { label: tr('소모품'), items: displayItems.filter((item) => item.kind === 'consumable') },
    { label: tr('장비'), items: displayItems.filter((item) => item.kind !== 'consumable') },
  ];
  const activeItem =
    displayItems.find((i) => i.id === selectedItemId) ?? displayItems[0] ?? null;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  useEffect(() => {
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
        onClick={(e) => e.stopPropagation()}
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
          {sections.flatMap((section) => [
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
              : section.items.map((item) => {
                  const idx = displayItems.findIndex((candidate) => candidate.id === item.id);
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
                      onClick={() => onSelectItem(item.id)}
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
                onClick={() => onUseOrEquip(activeItem)}
              >
                {activeItem.kind === 'consumable'
                  ? tr('사용 (Enter)')
                  : tr('장착 (Enter)')}
              </button>
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={() => onDrop(activeItem)}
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
                  onClick={() => onSalvage(activeItem)}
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
