import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef, useState } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import {
  formatDeathCause,
  type RunHistoryStore,
  type RunRecord,
} from '../engine/index.ts';
import { formatPlayerEvent } from './messageLog.ts';
import type { RunHistoryView } from './runHistoryView.ts';

interface RunHistoryModalProps {
  readonly observation: PlayerObservation;
  readonly historyStore: RunHistoryStore;
  readonly historyError: string | null;
  readonly view: RunHistoryView;
  readonly onSelectRankingGroup: (group: string) => void;
  readonly selectedRunId?: string | undefined;
  readonly showDetail: boolean;
  readonly onSelectRunId: (runId: string) => void;
  readonly onToggleDetail: (show: boolean) => void;
  readonly onStartNewRun: () => void;
  readonly onClearHistory: () => void;
  readonly onClose: () => void;
}

function outcomeBadge(outcome: RunRecord['outcome']): string {
  if (outcome === 'victory') return tr('승리');
  if (outcome === 'defeat') return tr('사망');
  return tr('포기');
}

export function RunHistoryModal({
  observation,
  historyStore,
  historyError,
  view,
  onSelectRankingGroup,
  selectedRunId,
  showDetail,
  onSelectRunId,
  onToggleDetail,
  onStartNewRun,
  onClearHistory,
  onClose,
}: RunHistoryModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmNewRun, setConfirmNewRun] = useState(false);
  const [copiedSeed, setCopiedSeed] = useState<string | null>(null);

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  const { rankingGroup, groups, topTen, abandonedRuns, currentSummary, selectableRuns } = view;
  const currentInTopTen = Boolean(
    currentSummary && topTen.some((record) => record.runId === currentSummary.runId),
  );

  const activeRecord =
    selectableRuns.find((r) => r.runId === selectedRunId) ??
    currentSummary ??
    selectableRuns[0] ??
    null;

  const handleCopySeed = async (seed: string) => {
    try {
      await navigator.clipboard.writeText(seed);
      setCopiedSeed(seed);
    } catch {
      setCopiedSeed(seed);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="run-history-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card run-history-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="run-history-title">
            {showDetail && activeRecord
              ? tr('상세 탐험 기록 (Morgue) · {0}', activeRecord.className)
              : tr('탐험 기록 · {0} TOP 10', observation.scenarioName)}
          </h2>
          <div style={{ display: 'flex', gap: 6 }}>
            {activeRecord && (
              <button
                type="button"
                onClick={() => onToggleDetail(!showDetail)}
              >
                {showDetail ? tr('목록으로 (Esc)') : tr('상세 보기 (Enter)')}
              </button>
            )}
            <button type="button" onClick={onClose}>
              {tr('닫기 (Esc)')}
            </button>
          </div>
        </div>

        {historyError && (
          <div className="history-error-banner" role="alert">
            {localText(historyError)}
          </div>
        )}

        {currentSummary && !showDetail && (
          <div
            className={`run-result-banner ${currentSummary.outcome}`}
            data-testid="current-run-summary"
          >
            <div className="run-result-headline">
              <strong>
                {currentSummary.outcome === 'victory'
                  ? currentSummary.conquestTier === 'enhanced_conquest'
                    ? tr('강화 마왕 정복!')
                    : currentSummary.conquestTier === 'full_conquest'
                      ? tr('완전 정복 달성!')
                      : tr('생환 성공!')
                  : currentSummary.outcome === 'defeat'
                    ? tr('탐험 실패 (사망)')
                    : tr('탐험 포기 (순위 제외)')}
              </strong>
              <span>
                {localText(currentSummary.className)} Lv.{currentSummary.level} {tr('· 최대')}{' '}
                {currentSummary.maxFloorReached}/{currentSummary.totalFloors}{tr('층 ·')}{' '}
                {tr('{0}턴', currentSummary.turn)}
                {currentSummary.collectedSealsCount !== undefined
                  ? tr(' · 인장 {0}개', currentSummary.collectedSealsCount)
                  : ''}
              </span>
            </div>
            <div className="run-result-detail">
              {currentSummary.outcome === 'defeat' && (
                <span>{tr('사인:')} {localText(formatDeathCause(currentSummary.deathCause))}</span>
              )}
              {currentSummary.observedBoss && (
                <span>
                  {tr('관측 보스 [')}{localText(currentSummary.observedBoss.name)}{tr('] 잔여 HP:')}{' '}
                  {currentSummary.observedBoss.hp}/
                  {currentSummary.observedBoss.maxHp}
                </span>
              )}
              {currentSummary.outcome !== 'abandoned' && (
                <span className="muted">
                  {currentInTopTen
                    ? tr('TOP 10 순위에 진입했습니다!')
                    : tr('이번 탐험은 TOP 10 순위 밖입니다.')}
                </span>
              )}
            </div>
          </div>
        )}

        {observation.status === 'playing' && !showDetail && (
          <div className="in-progress-banner">
            <span>
              {tr('진행 중 (순위 미포함):')} {localText(observation.className)} Lv.
              {observation.player.level} {tr('· 현재')} {observation.currentFloor}/
              {observation.totalFloors}{tr('층 (최대')} {observation.maxFloorReached}{tr('층) ·')}{' '}
              {tr('{0}턴', observation.turn)}
            </span>
          </div>
        )}

        {showDetail && activeRecord ? (
          <div className="morgue-detail" data-testid="morgue-detail">
            <div className="morgue-grid">
              <div className="morgue-card">
                <h3>{tr('탐험 개요')}</h3>
                <p>
                  {tr('결과:')} <strong>{localText(outcomeBadge(activeRecord.outcome))}</strong> ·{' '}
                  {localText(activeRecord.className)} Lv.{activeRecord.level}
                </p>
                <p>
                  {tr('시나리오:')} {localText(activeRecord.scenarioName)} {tr('· 최대')}{' '}
                  {activeRecord.maxFloorReached}/{activeRecord.totalFloors}{tr('층 (종료')}{' '}
                  {activeRecord.endFloor}{tr('층) ·')} {tr('{0}턴', activeRecord.turn)}
                </p>
                {activeRecord.outcome === 'defeat' && (
                  <p className="danger-text">
                    {tr('사인:')} {localText(formatDeathCause(activeRecord.deathCause))}
                  </p>
                )}
                {activeRecord.observedBoss && (
                  <p>
                    {tr('관측 보스 [')}{localText(activeRecord.observedBoss.name)}]: HP{' '}
                    {activeRecord.observedBoss.hp}/{activeRecord.observedBoss.maxHp}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                  <code>{tr('시드:')} {activeRecord.seed}</code>
                  <button
                    type="button"
                    onClick={() => handleCopySeed(activeRecord.seed)}
                  >
                    {copiedSeed === activeRecord.seed ? tr('복사됨') : tr('시드 복사')}
                  </button>
                </div>
              </div>

              <div className="morgue-card">
                <h3>{tr('최종 장비 및 스킬')}</h3>
                <p>
                  {tr('무기:')}{' '}
                  {activeRecord.finalWeapon
                    ? tr('{0} (+{1} 공격)', activeRecord.finalWeapon.name, activeRecord.finalWeapon.attackBonus ?? 0)
                    : tr('맨손')}
                </p>
                <p>
                  {tr('방어구:')}{' '}
                  {activeRecord.finalArmor
                    ? tr('{0} (+{1} 방어)', activeRecord.finalArmor.name, activeRecord.finalArmor.defenseBonus ?? 0)
                    : tr('없음')}
                </p>
                <p>
                  {tr('스킬:')}{' '}
                  {activeRecord.finalSkills.map((s) => localText(s.name)).join(', ') || tr('없음')}
                </p>
                {activeRecord.milestones.length > 0 && (
                  <p className="muted">
                    {tr('주요 이력:')} {activeRecord.milestones.slice(-5).map(localText).join(' → ')}
                  </p>
                )}
              </div>
            </div>

            <div className="morgue-card" style={{ marginTop: 10 }}>
              <h3>{tr('마지막 사건 (')}{activeRecord.recentEvents.length})</h3>
              <ul className="morgue-events">
                {activeRecord.recentEvents.map((ev, idx) => {
                  const desc = formatPlayerEvent(ev, new Set(['player']));
                  return (
                    <li key={idx}>
                      {desc ? desc.text : ev.type === 'moved' ? tr('이동') : tr('시야 밖 사건')}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <div className="history-list-section">
            {groups.length > 1 && (
              <div className="history-group-picker" role="group" aria-label={tr('순위 규칙')}>
                {groups.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={id === rankingGroup}
                    onClick={() => onSelectRankingGroup(id)}
                  >
                    {localText(label)}
                  </button>
                ))}
              </div>
            )}
            {topTen.length === 0 ? (
              <p className="muted" style={{ margin: '12px 0' }}>
                {tr('아직 기록된 완료/사망 탐험이 없습니다.')}
              </p>
            ) : (
              <table className="history-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{tr('결과')}</th>
                    <th>{tr('직업')}</th>
                    <th>{tr('최대층')}</th>
                    <th>{tr('턴')}</th>
                    <th>{tr('요약')}</th>
                  </tr>
                </thead>
                <tbody>
                  {topTen.map((rec, idx) => {
                    const isCurrent =
                      currentSummary?.runId === rec.runId;
                    const isSelected = activeRecord?.runId === rec.runId;
                    return (
                      <tr
                        key={rec.runId}
                        className={`${isCurrent ? 'current-run-row' : ''} ${isSelected ? 'selected-run-row' : ''}`}
                        onClick={() => onSelectRunId(rec.runId)}
                        onDoubleClick={() => {
                          onSelectRunId(rec.runId);
                          onToggleDetail(true);
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>{idx + 1}</td>
                        <td>{localText(outcomeBadge(rec.outcome))}</td>
                        <td>
                          {localText(rec.className)} Lv.{rec.level}
                        </td>
                        <td>
                          {rec.maxFloorReached}/{rec.totalFloors}{tr('층')}
                        </td>
                        <td>{rec.turn}</td>
                        <td>
                          {rec.outcome === 'victory'
                            ? tr('유물 회수 생환')
                            : localText(formatDeathCause(rec.deathCause))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {abandonedRuns.length > 0 && (
              <div className="muted" style={{ fontSize: '0.8rem', marginTop: 8 }}>
                {tr('최근 포기 기록 (')}{abandonedRuns.length}{tr('건, 순위 제외):')}{' '}
                {abandonedRuns
                  .map((r) => tr('{0} {1}층({2}턴)', r.className, r.maxFloorReached, r.turn))
                  .join(' · ')}
              </div>
            )}
          </div>
        )}

        <div className="modal-footer-actions">
          <div style={{ display: 'flex', gap: 8 }}>
            {!confirmNewRun ? (
              <button
                type="button"
                className="primary-btn"
                onClick={() => setConfirmNewRun(true)}
              >
                {tr('새 탐험 시작')}
              </button>
            ) : (
              <button
                type="button"
                className="danger-btn"
                onClick={() => {
                  setConfirmNewRun(false);
                  onStartNewRun();
                }}
              >
                {tr('확인: 새 탐험 시작')}
              </button>
            )}
            {activeRecord && !showDetail && (
              <button
                type="button"
                onClick={() => onToggleDetail(true)}
              >
                {tr('상세 기록 보기')}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={historyStore.records.length === 0}
              >
                {tr('기록 초기화')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="danger-btn"
                  onClick={() => {
                    setConfirmClear(false);
                    onClearHistory();
                  }}
                >
                  {tr('확인: 전체 기록 삭제')}
                </button>
                <button type="button" onClick={() => setConfirmClear(false)}>
                  {tr('취소')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
