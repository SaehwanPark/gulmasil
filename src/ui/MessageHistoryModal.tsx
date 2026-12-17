import { tr } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { LogMessage } from './messageLog.ts';

interface MessageHistoryModalProps {
  readonly messages: readonly LogMessage[];
  readonly onClose: () => void;
}

export function MessageHistoryModal({
  messages,
  onClose,
}: MessageHistoryModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = listRef.current;
      if (!el) return;
      if (e.code === 'PageUp') {
        e.preventDefault();
        el.scrollTop -= el.clientHeight * 0.8;
      } else if (e.code === 'PageDown') {
        e.preventDefault();
        el.scrollTop += el.clientHeight * 0.8;
      } else if (e.code === 'Home') {
        e.preventDefault();
        el.scrollTop = 0;
      } else if (e.code === 'End') {
        e.preventDefault();
        el.scrollTop = el.scrollHeight;
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        el.scrollTop -= 36;
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        el.scrollTop += 36;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="message-history-title"
      onClick={onClose}
    >
      <div
        className="modal-card history-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="message-history-title">
            {tr('전체 사건 기록 (')}{messages.length}{tr('건) · [P / Esc 닫기]')}
          </h2>
          <button ref={closeBtnRef} type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>
        {messages.length === 0 ? (
          <p className="muted">{tr('아직 기록된 사건이 없습니다.')}</p>
        ) : (
          <ul ref={listRef} className="history-list">
            {messages.map((m) => (
              <li key={m.id} className={`log-line tone-${m.tone}`}>
                <span className="log-turn">[T{m.turn}]</span> {m.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
