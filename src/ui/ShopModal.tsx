import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import {
  getItemSellPrice,
  MAX_INVENTORY_SIZE,
} from '../engine/index.ts';
import { ItemPresentation } from './ItemPresentation.tsx';

interface ShopModalProps {
  readonly observation: PlayerObservation;
  readonly onBuyItem: (itemId: string) => void;
  readonly onSellItem: (itemId: string) => void;
  readonly onClose: () => void;
}

export function ShopModal({
  observation,
  onBuyItem,
  onSellItem,
  onClose,
}: ShopModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const pendingFocusActionIdRef = useRef<string | null>(null);
  const shop = observation.shopHere;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  useEffect(() => {
    const pendingActionId = pendingFocusActionIdRef.current;
    if (!pendingActionId) return;
    pendingFocusActionIdRef.current = null;
    if (pendingActionId === 'close') {
      closeButtonRef.current?.focus();
      return;
    }
    const actions = Array.from(
      modalCardRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[data-shop-action-id]',
      ) ?? [],
    );
    const nextAction = actions.find(
      (button) =>
        button.dataset.shopActionId === pendingActionId && !button.disabled,
    );
    (nextAction ?? closeButtonRef.current)?.focus();
  }, [observation.player.inventory, observation.gold, shop?.stock]);

  if (!shop) return null;

  const runShopAction = (button: HTMLButtonElement, action: () => void) => {
    const actions = Array.from(
      modalCardRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[data-shop-action-id]',
      ) ?? [],
    ).filter((entry) => !entry.disabled);
    const currentIndex = actions.indexOf(button);
    const nextAction =
      currentIndex >= 0
        ? actions[currentIndex + 1] ?? actions[currentIndex - 1]
        : actions[0];
    pendingFocusActionIdRef.current = nextAction?.dataset.shopActionId ?? 'close';
    action();
  };

  const canTrade =
    observation.status === 'playing' && observation.visibleEnemies.length === 0;
  const bagFull =
    !observation.unlimitedInventory &&
    observation.player.inventory.length >= MAX_INVENTORY_SIZE;
  const previewByItemId = new Map(
    observation.equipmentPreviews.map((preview) => [preview.itemId, preview]),
  );
  const stockSections = [
    { label: tr('소모품'), items: shop.stock.filter((entry) => entry.item.kind === 'consumable') },
    { label: tr('장비'), items: shop.stock.filter((entry) => entry.item.kind !== 'consumable') },
  ];
  const inventorySections = [
    { label: tr('소모품'), items: observation.player.inventory.filter((item) => item.kind === 'consumable') },
    { label: tr('장비'), items: observation.player.inventory.filter((item) => item.kind !== 'consumable') },
  ];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card run-history-modal shop-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="shop-modal-title">
            {localText(shop.name)} {tr('· 보유 골드:')} {observation.gold}G
          </h2>
          <button ref={closeButtonRef} type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>

        {!canTrade && (
          <div className="history-error-banner" role="alert">
            {tr('적이 시야에 있을 때는 상점 거래를 할 수 없습니다.')}
          </div>
        )}

        <div className="morgue-grid">
          <div className="morgue-card">
            <h3>{tr('판매 상품')}</h3>
            {stockSections.map((section) => (
              <section key={section.label} className="shop-item-section">
                <h4>{localText(section.label)} ({section.items.length})</h4>
                {section.items.length === 0 ? (
                  <p className="muted item-section-empty">{tr('없음')}</p>
                ) : (
                  <ul className="modal-item-list">
                    {section.items.map((entry) => {
                      const affordable = observation.gold >= entry.price;
                      return (
                        <li key={entry.item.id} className="modal-item-row">
                          <div className="modal-item-main shop-item-main">
                            <strong>{localText(entry.item.name)}</strong>
                            <button
                              type="button"
                              data-shop-action-id={`buy-${entry.item.id}`}
                              disabled={!canTrade || entry.sold || !affordable || bagFull}
                              onClick={(event) =>
                                runShopAction(event.currentTarget, () =>
                                  onBuyItem(entry.item.id),
                                )
                              }
                            >
                              {entry.sold
                                ? tr('품절')
                                : !affordable
                                  ? tr('{0}G (부족)', entry.price)
                                  : bagFull
                                    ? tr('{0}G (가득)', entry.price)
                                    : tr('구매 ({0}G)', entry.price)}
                            </button>
                          </div>
                          <ItemPresentation
                            item={entry.item}
                            classId={observation.classId}
                            preview={previewByItemId.get(entry.item.id)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <div className="morgue-card">
            <h3>
              {tr('내 가방 (')}{observation.player.inventory.length}/
              {observation.unlimitedInventory ? '∞' : MAX_INVENTORY_SIZE})
            </h3>
            {observation.player.inventory.length === 0 && (
              <p className="muted">{tr('판매할 아이템이 없습니다.')}</p>
            )}
            {inventorySections.map((section) => (
              <section key={section.label} className="shop-item-section">
                <h4>{localText(section.label)} ({section.items.length})</h4>
                {section.items.length === 0 ? (
                  <p className="muted item-section-empty">{tr('없음')}</p>
                ) : (
                  <ul className="modal-item-list">
                    {section.items.map((item) => (
                      <li key={item.id} className="modal-item-row">
                        <div className="modal-item-main shop-item-main">
                          <strong>{localText(item.name)}</strong>
                          <button
                            type="button"
                            data-shop-action-id={`sell-${item.id}`}
                            disabled={!canTrade}
                            onClick={(event) =>
                              runShopAction(event.currentTarget, () =>
                                onSellItem(item.id),
                              )
                            }
                          >
                            {tr('판매 (+')}{getItemSellPrice(item)}G)
                          </button>
                        </div>
                        <ItemPresentation
                          item={item}
                          classId={observation.classId}
                          preview={previewByItemId.get(item.id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
