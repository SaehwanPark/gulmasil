import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';

interface PortalModalProps {
  readonly observation: PlayerObservation;
  readonly selectedPortalId?: string | undefined;
  readonly onSelectPortal: (portalId: string) => void;
  readonly onConfirmPortal: (portalId: string) => void;
  readonly onClose: () => void;
}

export function PortalModal({
  observation,
  selectedPortalId,
  onSelectPortal,
  onConfirmPortal,
  onClose,
}: PortalModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  const portals = observation.isHub
    ? observation.visiblePortals
    : observation.portalHere
      ? [observation.portalHere]
      : observation.visiblePortals;

  const activePortal =
    portals.find((p) => p.id === selectedPortalId) ?? portals[0] ?? null;

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activePortal?.id]);

  if (portals.length === 0) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="portal-modal-title">
            {observation.isHub ? tr('연결 관문 선택') : tr('경로 이동 확인')}
          </h2>
          <button type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          {tr('목적지 테마·위험·보상 단서를 확인하고 이동할 경로를 선택하세요.')}
        </p>
        <ul className="modal-list">
          {portals.map((portal, idx) => {
            const selected = activePortal?.id === portal.id;
            const sealsMissing =
              portal.requiredSealCount !== undefined &&
              observation.collectedSeals.length < portal.requiredSealCount;
            return (
              <li
                key={portal.id}
                ref={selected ? selectedRowRef : null}
                className={`modal-list-item ${selected ? 'selected' : ''}`}
                onClick={() => onSelectPortal(portal.id)}
              >
                <div className="modal-item-row">
                  <div>
                    <strong>
                      [{idx + 1}] {localText(portal.label)}
                    </strong>
                    {(portal.themeHint || portal.riskHint || portal.rewardHint) && (
                      <div className="muted" style={{ fontSize: '0.84rem' }}>
                        {[
                          portal.themeHint && tr('테마: {0}', portal.themeHint),
                          portal.riskHint && tr('위험: {0}', portal.riskHint),
                          portal.rewardHint && tr('보상: {0}', portal.rewardHint),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    {!portal.bidirectional && (
                      <div style={{ fontSize: '0.82rem', color: '#f3b366' }}>
                        {localText(portal.oneWayWarning) ?? tr('일방향 경로: 확정 후 이전 지역으로 돌아올 수 없습니다.')}
                      </div>
                    )}
                    {sealsMissing && (
                      <div style={{ fontSize: '0.82rem', color: '#e07a7a' }}>
                        {tr('잠금: 인장')} {portal.requiredSealCount}{tr('개 필요 (현재')} {observation.collectedSeals.length}{tr('개)')}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className={selected ? 'highlight-btn' : ''}
                    onClick={(e) => {
                      e.stopPropagation();
                      onConfirmPortal(portal.id);
                    }}
                  >
                    {tr('이동')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
