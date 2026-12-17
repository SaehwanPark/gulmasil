import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { ForgeTier, ItemInstance } from '../engine/index.ts';
import { ItemPresentation } from './ItemPresentation.tsx';

interface ForgeModalProps {
  readonly observation: PlayerObservation;
  readonly onCraft: (tier: ForgeTier, itemId: string) => void;
  readonly onClose: () => void;
}

const TIER_LABELS: Readonly<Record<ForgeTier, string>> = {
  magic: tr('마법 장비'),
  rare: tr('희귀 장비'),
  unique: tr('대장간 고유 장비'),
};

function alreadyOwnUnique(observation: PlayerObservation, item: ItemInstance): boolean {
  return item.rarity === 'unique' && [
    ...observation.player.inventory,
    observation.player.equippedWeapon,
    observation.player.equippedArmor,
  ].some((owned) => owned?.defId === item.defId);
}

export function ForgeModal({ observation, onCraft, onClose }: ForgeModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const forge = observation.forgeHere;
  const previews = new Map(
    observation.equipmentPreviews.map((preview) => [preview.itemId, preview]),
  );
  const inventoryFull =
    !observation.unlimitedInventory &&
    observation.player.inventory.length >= 12;
  const danger = observation.visibleEnemies.length > 0;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  if (!forge) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forge-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card forge-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="forge-modal-title">{tr('대장간 · 단계')} {forge.stage}</h2>
          <button type="button" onClick={onClose}>{tr('닫기 (Esc)')}</button>
        </div>
        <p className="muted" role="status">
          {tr('재련 조각')} {observation.reforgeShards ?? 0}{tr('개 · 남은 제작')} {forge.remainingUses}{tr('회 · 제작/취소는 0턴')}
        </p>
        <p className="muted">
          {tr('제안은 이 대장간에 고정됩니다. 제작하면 선택한 장비가 가방에 들어갑니다.')}
        </p>
        {danger && <p role="alert">{tr('적이 보여 대장간을 사용할 수 없습니다.')}</p>}
        {inventoryFull && <p role="alert">{tr('가방이 가득 찼습니다. 제작 전에 공간을 비우세요.')}</p>}
        <div className="forge-offers">
          {forge.offers.map((offer) => (
            <section key={offer.tier} aria-labelledby={`forge-tier-${offer.tier}`}>
              <h3 id={`forge-tier-${offer.tier}`}>
                {localText(TIER_LABELS[offer.tier])} · {offer.cost}{tr('조각')}
              </h3>
              <ul className="modal-item-list">
                {offer.choices.map((item) => {
                  const duplicateUnique = alreadyOwnUnique(observation, item);
                  const disabled =
                    observation.status !== 'playing' ||
                    forge.remainingUses <= 0 ||
                    (observation.reforgeShards ?? 0) < offer.cost ||
                    inventoryFull ||
                    danger ||
                    duplicateUnique;
                  return (
                    <li key={item.id} className="modal-item-row">
                      <div className="modal-item-main" style={{ justifyContent: 'space-between' }}>
                        <strong>{localText(item.name)}</strong>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onCraft(offer.tier, item.id)}
                          aria-label={tr('{0} 제작, {1} 재련 조각', item.name, offer.cost)}
                        >
                          {tr('제작')}
                        </button>
                      </div>
                      <ItemPresentation
                        item={item}
                        classId={observation.classId}
                        preview={previews.get(item.id)}
                      />
                      {duplicateUnique && <small>{tr('이미 보유한 고유 장비입니다.')}</small>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
