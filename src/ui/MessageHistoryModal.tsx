import { tr } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { LogMessage } from './messageLog.ts';

interface MessageHistoryModalProps {
  readonly messages: readonly LogMessage[];
  readonly onClose: () => void;
}

/** 탐험 중 쌓인 턴별 메시지를 게임 진행 없이 탐색하게 한다. */
export function MessageHistoryModal({
  messages,
  onClose,
}: MessageHistoryModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(/** 열릴 때 닫기 버튼에 초점을 주고 가장 최근 사건부터 보이게 한다. */ () => {
    closeBtnRef.current?.focus();
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useEffect(/** 기록창을 보는 동안 창 전체에서 목록 이동 키를 받는다. */ () => {
    /** 페이지 키는 보이는 높이의 80%, 방향키는 36픽셀씩 이동하고 양 끝 이동도 지원한다. */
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
    return /** 기록창이 사라지면 스크롤 단축키를 해제한다. */ () => window.removeEventListener('keydown', onKeyDown);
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
        onClick={/** 메시지 영역 조작을 배경 닫기와 분리한다. */ (e) => e.stopPropagation()}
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
            {messages.map(/** 메시지 종류별 강조색과 발생 턴을 보존해 표시한다. */ (m) => (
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
