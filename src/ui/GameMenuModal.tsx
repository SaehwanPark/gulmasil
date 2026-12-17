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

/** 클래식 탐험의 시작·저장·복원과 포기 확인, 연출 속도 설정을 묶는다. */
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

  useEffect(/** 메뉴를 열 때 새 탐험 제출보다 닫기 버튼에 먼저 초점을 둔다. */ () => {
    closeBtnRef.current?.focus();
  }, []);

  const needsOverwriteConfirm =
    observation.turn > 0 && observation.status === 'playing';

  /** 진행 중인 탐험이 한 턴 이상이면 첫 요청은 덮어쓰기 확인으로 바꾼다. */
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
        onClick={/** 메뉴 내부 설정을 바꿔도 배경 클릭으로 닫지 않는다. */ (e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="game-menu-title">{tr('게임 메뉴 · 새 런 / 저장 / 설정')}</h2>
          <button ref={closeBtnRef} type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>

        <form
          className="menu-section"
          onSubmit={/** 브라우저의 폼 이동을 막고 입력한 시드로 새 탐험 절차를 시작한다. */ (e) => {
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
              onChange={/** 다음 탐험에 사용할 직업 ID를 전달한다. */ (e) => onChangeClassId(e.target.value)}
            >
              {classList.map(/** 화면에는 번역한 직업명을 표시하고 값은 원래 ID를 유지한다. */ (cls) => (
                <option key={cls.id} value={cls.id}>
                  {localText(cls.name)}
                </option>
              ))}
            </select>

            <label htmlFor="menu-scenario-select">{tr('시나리오')}</label>
            <select
              id="menu-scenario-select"
              value={selectedScenarioId}
              onChange={/** 새 탐험의 시나리오를 ID로 선택한다. */ (e) => onChangeScenarioId(e.target.value)}
            >
              {scenarioList.map(/** 지원하는 시나리오의 표시 이름을 현재 언어에 맞춘다. */ (sc) => (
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
              onChange={/** 아직 탐험을 시작하지 않고 시드 입력값만 바꾼다. */ (e) => onChangeSeedInput(e.target.value)}
            />
          </div>

          {(/** 선택한 시나리오가 있을 때만 설명과 지역 또는 층 수를 덧붙인다. */ () => {
            const sc = scenarioList.find(/** 설명에 사용할 시나리오 정의를 선택 ID로 찾는다. */ (s) => s.id === selectedScenarioId);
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
              onClick={/** 임의 시드를 입력란과 새 탐험 요청에 동일하게 사용한다. */ () => {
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
                <button type="button" onClick={/** 현재 탐험을 끝내기 전 포기 확인을 표시한다. */ () => setConfirmAbandon(true)}>
                  {tr('탐험 포기')}
                </button>
              ) : (
                <button
                  type="button"
                  className="danger-btn"
                  onClick={/** 확인을 닫고 현재 탐험의 포기를 요청한다. */ () => {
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
            {(['normal', 'fast', 'instant'] as const).map(/** 선택한 연출 속도를 다른 배속 버튼과 구별한다. */ (speed) => (
              <button
                key={speed}
                type="button"
                className={animationSpeed === speed ? 'active' : ''}
                onClick={/** 턴 판정과 별개인 화면 재생 속도를 변경한다. */ () => onChangeAnimationSpeed(speed)}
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
