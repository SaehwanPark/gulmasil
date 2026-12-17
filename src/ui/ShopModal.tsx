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

/** 가방과 상점 재고를 나란히 보여 주고 전투·소지금·가방 한도에 따라 거래를 제한한다. */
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

  useEffect(/** 상점을 열면 개별 구매 버튼보다 거래창이 먼저 초점을 받는다. */ () => {
    modalCardRef.current?.focus();
  }, []);

  useEffect(/** 거래 후 바뀐 목록에서 미리 지정한 인접 버튼이나 닫기로 초점을 되돌린다. */ () => {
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
      /** 예정한 거래 버튼이 남아 있고 여전히 실행 가능한지 확인한다. */
      (button) =>
        button.dataset.shopActionId === pendingActionId && !button.disabled,
    );
    (nextAction ?? closeButtonRef.current)?.focus();
  }, [observation.player.inventory, observation.gold, shop?.stock]);

  if (!shop) return null;

  /** 목록이 바뀌기 전 다음 또는 이전 버튼 ID를 기억한 뒤 거래를 실행한다. */
  const runShopAction = (button: HTMLButtonElement, action: () => void) => {
    const actions = Array.from(
      modalCardRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[data-shop-action-id]',
      ) ?? [],
    ).filter(/** 현재 비활성인 거래는 초점 이동 후보에서 뺀다. */ (entry) => !entry.disabled);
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
    observation.equipmentPreviews.map(
      /** 가방과 상점의 장비를 개체별 미리보기와 연결한다. */
      (preview) => [preview.itemId, preview]),
  );
  const stockSections = [
    { label: tr('소모품'), items: shop.stock.filter(
      /** 구매 재고 중 사용할 물품을 따로 모은다. */
      (entry) => entry.item.kind === 'consumable') },
    { label: tr('장비'), items: shop.stock.filter(
      /** 구매할 장비를 소모품과 구별한다. */
      (entry) => entry.item.kind !== 'consumable') },
  ];
  const inventorySections = [
    { label: tr('소모품'), items: observation.player.inventory.filter(
      /** 가방에서 판매 목록의 소모품 구역을 구성한다. */
      (item) => item.kind === 'consumable') },
    { label: tr('장비'), items: observation.player.inventory.filter(
      /** 보유 장비를 판매 구역에 배치한다. */
      (item) => item.kind !== 'consumable') },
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
        onClick={/** 거래창 안의 버튼 조작을 배경 닫기와 분리한다. */ (e) => e.stopPropagation()}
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
            {stockSections.map(/** 구매할 품목을 종류별 구역으로 나눈다. */ (section) => (
              <section key={section.label} className="shop-item-section">
                <h4>{localText(section.label)} ({section.items.length})</h4>
                {section.items.length === 0 ? (
                  <p className="muted item-section-empty">{tr('없음')}</p>
                ) : (
                  <ul className="modal-item-list">
                    {section.items.map(/** 재고별 가격을 소지금과 비교해 구매 가능 여부를 표시한다. */ (entry) => {
                      const affordable = observation.gold >= entry.price;
                      return (
                        <li key={entry.item.id} className="modal-item-row">
                          <div className="modal-item-main shop-item-main">
                            <strong>{localText(entry.item.name)}</strong>
                            <button
                              type="button"
                              data-shop-action-id={`buy-${entry.item.id}`}
                              disabled={!canTrade || entry.sold || !affordable || bagFull}
                              onClick={/** 누른 구매 버튼을 기준으로 거래 뒤 초점 이동을 준비한다. */ (event) =>
                                runShopAction(event.currentTarget, /** 해당 재고의 개체 ID로 구매를 요청한다. */ () =>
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
            {inventorySections.map(/** 가방의 판매 구역에 종류별 목록을 붙인다. */ (section) => (
              <section key={section.label} className="shop-item-section">
                <h4>{localText(section.label)} ({section.items.length})</h4>
                {section.items.length === 0 ? (
                  <p className="muted item-section-empty">{tr('없음')}</p>
                ) : (
                  <ul className="modal-item-list">
                    {section.items.map(/** 팔 물품의 가격과 효과를 확인할 행을 만든다. */ (item) => (
                      <li key={item.id} className="modal-item-row">
                        <div className="modal-item-main shop-item-main">
                          <strong>{localText(item.name)}</strong>
                          <button
                            type="button"
                            data-shop-action-id={`sell-${item.id}`}
                            disabled={!canTrade}
                            onClick={/** 판매 후 사라질 버튼을 기준으로 인접 초점 대상을 고른다. */ (event) =>
                              runShopAction(event.currentTarget, /** 누른 행의 가방 개체만 판매하도록 요청한다. */ () =>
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
