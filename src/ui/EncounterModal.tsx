import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import { encounterCostError } from '../engine/index.ts';
import type { PlayerObservation } from '../application/session.ts';

interface EncounterModalProps {
  readonly observation: PlayerObservation;
  readonly selectedChoiceId?: string | undefined;
  readonly onSelectChoice: (choiceId: string) => void;
  readonly onConfirmChoice: (choiceId: string) => void;
  readonly onClose: () => void;
}

/** 현재 칸의 조우에서 선택 행과 실제 확정을 구분한다. */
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

  useEffect(/** 조우를 열면 개별 선택지를 실행하지 않고 카드에 초점을 둔다. */ () => {
    modalCardRef.current?.focus();
  }, []);

  const choices = observation.encounterChoicesHere;
  const activeChoice =
    choices.find(/** 지정한 선택지가 여전히 제시된 목록에 있는지 찾는다. */ (c) => c.id === selectedChoiceId) ?? choices[0] ?? null;

  useEffect(/** 키보드 선택이 바뀌면 필요한 만큼만 목록을 스크롤한다. */ () => {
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
        onClick={/** 선택지를 눌러도 배경 닫기가 동작하지 않게 한다. */ (e) => e.stopPropagation()}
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
          {choices.map(/** 각 선택지의 순번과 강조 상태를 현재 선택 ID에 맞춘다. */ (ch, idx) => {
            const isSelected = activeChoice?.id === ch.id;
            const reason = encounterCostError(observation.player, ch);
            return (
              <li
                key={ch.id}
                id={`encounter-choice-${ch.id}`}
                ref={isSelected ? selectedRowRef : undefined}
                role="option"
                aria-selected={isSelected}
                aria-disabled={Boolean(reason)}
                className={`modal-item-row ${isSelected ? 'selected' : ''}`}
                onClick={/** 한 번 누르면 적용하지 않고 선택 ID만 바꾼다. */ () => onSelectChoice(ch.id)}
                onDoubleClick={/** 진행 중인 탐험에서만 두 번 누른 선택지를 확정한다. */ () => {
                  if (!reason && observation.status === 'playing') {
                    onConfirmChoice(ch.id);
                  }
                }}
              >
                <div className="modal-item-main">
                  <span className="slot-letter">[{idx + 1}]</span>
                  <strong>{localText(ch.label)}</strong>
                </div>
                {reason && <small>{localText(reason)}</small>}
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
              disabled={observation.status !== 'playing' || Boolean(encounterCostError(observation.player, activeChoice))}
              onClick={/** 확인 버튼은 현재 강조된 선택지 ID를 보낸다. */ () => onConfirmChoice(activeChoice.id)}
            >
              {tr('선택 확정 (Enter)')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
