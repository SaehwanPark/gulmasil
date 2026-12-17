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

/** 허브에서는 공개 관문 목록을 제시하고 그 밖에서는 발밑의 관문을 우선한다. */
export function PortalModal({
  observation,
  selectedPortalId,
  onSelectPortal,
  onConfirmPortal,
  onClose,
}: PortalModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLLIElement | null>(null);

  useEffect(/** 관문을 즉시 실행하지 않고 목록이 있는 카드에 초점을 둔다. */ () => {
    modalCardRef.current?.focus();
  }, []);

  const portals = observation.isHub
    ? observation.visiblePortals
    : observation.portalHere
      ? [observation.portalHere]
      : observation.visiblePortals;

  const activePortal =
    portals.find(
      /** 이전 관문 선택을 ID로 복원하고 없으면 첫 행을 사용한다. */
      (p) => p.id === selectedPortalId) ?? portals[0] ?? null;

  useEffect(/** 키보드로 고른 관문이 화면에 남도록 최소한만 스크롤한다. */ () => {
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
        onClick={/** 목적지를 고르는 동안 배경 클릭으로 창이 닫히지 않게 한다. */ (e) => e.stopPropagation()}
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
          {portals.map(/** 관문별 선택 상태와 단서, 통행 조건과 확인 절차를 표시한다. */ (portal, idx) => {
            const selected = activePortal?.id === portal.id;
            const sealsMissing =
              portal.requiredSealCount !== undefined &&
              observation.collectedSeals.length < portal.requiredSealCount;
            return (
              <li
                key={portal.id}
                ref={selected ? selectedRowRef : null}
                className={`modal-list-item ${selected ? 'selected' : ''}`}
                onClick={/** 이동을 시도하기 전에 행 선택만 갱신한다. */ () => onSelectPortal(portal.id)}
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
                    onClick={/** 버튼 조작이 행 선택으로 전파되지 않게 하고 해당 관문을 확인한다. */ (e) => {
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
