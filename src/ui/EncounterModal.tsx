import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';

interface EncounterModalProps {
  readonly observation: PlayerObservation;
  readonly selectedChoiceId?: string | undefined;
  readonly onSelectChoice: (choiceId: string) => void;
  readonly onConfirmChoice: (choiceId: string) => void;
  readonly onClose: () => void;
}

export function EncounterModal({
  observation,
  selectedChoiceId,
  onSelectChoice,
  onConfirmChoice,
  onClose,
}: EncounterModalProps) {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLLIElement | null>(null);
  const enc = observation.encounterHere;

  useEffect(() => {
    modalCardRef.current?.focus();
  }, []);

  const choices = observation.encounterChoicesHere;
  const activeChoice =
    choices.find((c) => c.id === selectedChoiceId) ?? choices[0] ?? null;

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeChoice?.id]);

  if (!enc) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="encounter-modal-title"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="encounter-modal-title">{tr('조우:')} {localText(enc.name)}</h2>
          <button type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          {localText(enc.description)}
        </p>
        {(enc.rewardCategory || enc.riskHint) && (
          <div className="muted" style={{ fontSize: '0.88rem', marginBottom: '0.75rem' }}>
            {enc.rewardCategory && <span>{tr('보상:')} {localText(enc.rewardCategory)}</span>}
            {enc.rewardCategory && enc.riskHint && <span> · </span>}
            {enc.riskHint && <span>{tr('위험:')} {localText(enc.riskHint)}</span>}
          </div>
        )}
        <ul
          className="modal-item-list"
          role="listbox"
          aria-label={tr('조우 선택지')}
          aria-activedescendant={
            activeChoice ? `encounter-choice-${activeChoice.id}` : undefined
          }
        >
          {choices.map((ch, idx) => {
            const isSelected = activeChoice?.id === ch.id;
            return (
              <li
                key={ch.id}
                id={`encounter-choice-${ch.id}`}
                ref={isSelected ? selectedRowRef : undefined}
                role="option"
                aria-selected={isSelected}
                className={`modal-item-row ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectChoice(ch.id)}
                onDoubleClick={() => {
                  if (observation.status === 'playing') {
                    onConfirmChoice(ch.id);
                  }
                }}
              >
                <div className="modal-item-main">
                  <span className="slot-letter">[{idx + 1}]</span>
                  <strong>{localText(ch.label)}</strong>
                </div>
              </li>
            );
          })}
        </ul>
        {activeChoice && (
          <div className="modal-action-bar">
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              {tr('방향키 + Enter 또는 [1~9] 키로 선택 확정 (닫기는 0턴)')}
            </span>
            <button
              type="button"
              disabled={observation.status !== 'playing'}
              onClick={() => onConfirmChoice(activeChoice.id)}
            >
              {tr('선택 확정 (Enter)')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
