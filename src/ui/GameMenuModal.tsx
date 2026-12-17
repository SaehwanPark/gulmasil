import { scenarios } from '../i18n/launch.ts';
import { inEnglish, tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef, useState } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { ClassDefinition, ScenarioDefinition } from '../content/schema.ts';
import type { AnimationSpeed } from '../renderer/DungeonCanvas.tsx';

interface GameMenuModalProps {
  readonly observation: PlayerObservation;
  readonly classList: readonly ClassDefinition[];
  readonly scenarioList: readonly ScenarioDefinition[];
  readonly selectedClassId: string;
  readonly selectedScenarioId: string;
  readonly seedInput: string;
  readonly animationSpeed: AnimationSpeed;
  readonly muted: boolean;
  readonly unlimitedInventory: boolean;
  readonly onChangeClassId: (id: string) => void;
  readonly onChangeScenarioId: (id: string) => void;
  readonly onChangeSeedInput: (seed: string) => void;
  readonly onStartNewRun: (seed: string) => void;
  readonly onSave: () => void;
  readonly onLoad: () => void;
  readonly onOpenHistory: () => void;
  readonly onAbandonRun: () => void;
  readonly onChangeAnimationSpeed: (speed: AnimationSpeed) => void;
  readonly onToggleMute: () => void;
  readonly onToggleUnlimitedInventory: () => void;
  readonly onClose: () => void;
}

export function GameMenuModal({
  observation,
  classList,
  scenarioList,
  selectedClassId,
  selectedScenarioId,
  seedInput,
  animationSpeed,
  muted,
  unlimitedInventory,
  onChangeClassId,
  onChangeScenarioId,
  onChangeSeedInput,
  onStartNewRun,
  onSave,
  onLoad,
  onOpenHistory,
  onAbandonRun,
  onChangeAnimationSpeed,
  onToggleMute,
  onToggleUnlimitedInventory,
  onClose,
}: GameMenuModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  const needsOverwriteConfirm =
    observation.turn > 0 && observation.status === 'playing';

  const triggerNewRun = (nextSeed: string) => {
    if (needsOverwriteConfirm && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }
    setConfirmOverwrite(false);
    onStartNewRun(nextSeed);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-menu-title"
      onClick={onClose}
    >
      <div
        className="modal-card game-menu-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="game-menu-title">{tr('게임 메뉴 · 새 런 / 저장 / 설정')}</h2>
          <button ref={closeBtnRef} type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>

        <form
          className="menu-section"
          onSubmit={(e) => {
            e.preventDefault();
            triggerNewRun(seedInput);
          }}
        >
          <h3>{tr('새 런 설정')}</h3>
          <div className="menu-form-grid">
            <label htmlFor="menu-class-select">{tr('직업')}</label>
            <select
              id="menu-class-select"
              value={selectedClassId}
              onChange={(e) => onChangeClassId(e.target.value)}
            >
              {classList.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {localText(cls.name)}
                </option>
              ))}
            </select>

            <label htmlFor="menu-scenario-select">{tr('시나리오')}</label>
            <select
              id="menu-scenario-select"
              value={selectedScenarioId}
              onChange={(e) => onChangeScenarioId(e.target.value)}
            >
              {scenarioList.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {localText(sc.name)}
                </option>
              ))}
            </select>

            <label htmlFor="menu-seed-input">{tr('시드')}</label>
            <input
              id="menu-seed-input"
              type="text"
              value={seedInput}
              onChange={(e) => onChangeSeedInput(e.target.value)}
            />
          </div>

          {(() => {
            const sc = scenarioList.find((s) => s.id === selectedScenarioId);
            if (!sc) return null;
            return (
              <p className="muted" style={{ fontSize: '0.86rem', margin: '0.45rem 0' }}>
                {inEnglish ? scenarios.get(sc.id)?.description : sc.description} ({sc.graph ? tr('비선형 {0}개 지역', sc.graph.nodes.length) : tr('선형 {0}층', sc.totalFloors)})
              </p>
            );
          })()}

          {confirmOverwrite && (
            <div className="confirm-banner" role="alert">
              {tr('진행 중인 런(턴')} {observation.turn}{tr(')을 덮어쓰고 새 런을 시작할까요?')}
            </div>
          )}

          <div className="menu-btn-row">
            <button type="submit">
              {confirmOverwrite ? tr('확인: 새 런 시작') : tr('새 런 시작')}
            </button>
            <button
              type="button"
              onClick={() => {
                const randSeed = `gulmasil-${Math.floor(Math.random() * 10000)}`;
                onChangeSeedInput(randSeed);
                triggerNewRun(randSeed);
              }}
            >
              {tr('무작위 시드 새 런')}
            </button>
          </div>
        </form>

        <div className="menu-section">
          <h3>{tr('저장 · 기록 · 탐험 관리')}</h3>
          <div className="menu-btn-row">
            <button type="button" onClick={onSave}>
              {tr('브라우저 저장 (진행 유지)')}
            </button>
            <button type="button" onClick={onLoad}>
              {tr('저장 불러오기')}
            </button>
            <button type="button" onClick={onOpenHistory}>
              {tr('탐험 기록 · TOP 10')}
            </button>
            {observation.status === 'playing' &&
              (!confirmAbandon ? (
                <button type="button" onClick={() => setConfirmAbandon(true)}>
                  {tr('탐험 포기')}
                </button>
              ) : (
                <button
                  type="button"
                  className="danger-btn"
                  onClick={() => {
                    setConfirmAbandon(false);
                    onAbandonRun();
                  }}
                >
                  {tr('확인: 탐험 포기 (순위 제외)')}
                </button>
              ))}
          </div>
        </div>

        <div className="menu-section">
          <h3>{tr('연출 및 소리')}</h3>
          <div className="menu-btn-row">
            <span>{tr('애니메이션:')}</span>
            {(['normal', 'fast', 'instant'] as const).map((speed) => (
              <button
                key={speed}
                type="button"
                className={animationSpeed === speed ? 'active' : ''}
                onClick={() => onChangeAnimationSpeed(speed)}
              >
                {speed === 'normal'
                  ? tr('보통')
                  : speed === 'fast'
                    ? tr('빠름')
                    : tr('끄기')}
              </button>
            ))}
            <button type="button" onClick={onToggleMute} aria-pressed={muted}>
              {muted ? tr('음소거됨') : tr('소리 켜짐')}
            </button>
          </div>
          <div className="menu-btn-row" style={{ marginTop: 8 }}>
            <span>{tr('무제한 인벤토리:')}</span>
            <button
              type="button"
              className={unlimitedInventory ? 'active' : ''}
              aria-pressed={unlimitedInventory}
              onClick={onToggleUnlimitedInventory}
            >
              {unlimitedInventory ? tr('켜짐 (무제한)') : tr('끄기 (12칸)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
