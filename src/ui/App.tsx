import { inEnglish, tr, label as localText } from '../i18n/presentation.ts';
import { supportsMode } from '../application/scenarioAccess.ts';
import { trapDialogTab } from './dialogFocus.ts';
import { message } from '../i18n/messages.ts';
import { allowSave, saveInfo } from '../platform/saveInfo.ts';
import { StoryPanel, useReading } from './Story.tsx';
import { VisitLog, episodeTitle } from './Chronicle.tsx';
import { testMode } from '../platform/testMode.ts';
import { episode, isTestScenario } from '../application/episodes.ts';
import type { Launch } from '../application/launch.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  didPlayerTakeDamage,
  findKnownPath,
  GameSession,
  type AutoActionCursor,
  type AutoActionIntent,
  type MultiStepStopReason,
  type ObservedSkill,
  type PlayerObservation,
} from '../application/session.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import {
  createEmptyHistoryStore,
  directionBetween,
  resolveSkillAreaAndTargets,
  sameCoord,
  upsertRunRecord,
  type Coord,
  type ForgeTier,
  type GameAction,
  type GameEvent,
  type ItemInstance,
  type RunHistoryStore,
} from '../engine/index.ts';
import { SoundController } from '../platform/audio.ts';
import {
  clearHistoryInBrowser,
  loadHistoryFromBrowser,
  loadRunFromBrowser,
  saveHistoryToBrowser,
  saveRunToBrowser,
} from '../platform/storage.ts';
import {
  DungeonCanvas,
  type AnimationSpeed,
} from '../renderer/DungeonCanvas.tsx';
import type { CameraTileBounds } from '../renderer/camera.ts';
import {
  createShootTargetSkill,
  cycleExamineCursor,
  cycleTargetCursor,
  describeTileAt,
  ENCOUNTER_MODE_HINTS,
  EXAMINE_MODE_HINTS,
  FORGE_MODE_HINTS,
  getExamineTargets,
  getInitialTargetCursor,
  INVENTORY_MODE_HINTS,
  LEVEL_MAP_MODE_HINTS,
  moveCursorInBounds,
  PLAY_MODE_HINTS,
  resolveKeyIntent,
  SHOOT_TARGET_ID,
  TARGET_MODE_HINTS,
  validateTargetCursor,
  type InteractionMode,
} from './inputMode.ts';
import { BossRewardModal } from './BossRewardModal.tsx';
import { CharacterModal } from './CharacterModal.tsx';
import { EncounterModal } from './EncounterModal.tsx';
import { ForgeModal } from './ForgeModal.tsx';
import { GameMenuModal } from './GameMenuModal.tsx';
import { InventoryModal } from './InventoryModal.tsx';
import { LevelMapModal } from './LevelMapModal.tsx';
import { PortalModal } from './PortalModal.tsx';
import {
  buildSurroundingsSummary,
  deriveDiscoveryMessages,
  formatTurnEventsForLog,
  MAX_LOG_MESSAGES,
  type LogMessage,
  type LogTone,
} from './messageLog.ts';
import { MessageHistoryModal } from './MessageHistoryModal.tsx';
import { Minimap } from './Minimap.tsx';
import { RunHistoryModal } from './RunHistoryModal.tsx';
import { buildRunHistoryView } from './runHistoryView.ts';
import { ShopModal } from './ShopModal.tsx';
import { SkillModal } from './SkillModal.tsx';
import { getInventoryDisplayItems } from './ItemPresentation.tsx';

/** 게임 시드와 별개로 브라우저 기록용 실행 ID를 만들며 UUID 미지원 시 시각과 임의 문자열을 조합한다. */
function createBrowserRunId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `browser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 이어하기가 실패한 경우 빈 세션을 노출하거나 연대기에 새 방문을 남기지 않는다. */
export function App({ launch }: { launch: Launch }) {
  const [loaded] = useState(/** 저장 원문과 실제로 검증한 세션을 함께 보존한다. */ () => {
    const session = new GameSession(launch.seed, getBrowserContentPack(), undefined, launch.scenarioId,
      launch.classId, createBrowserRunId(), false);
    if (new URLSearchParams(location.search).get('resume') !== '1') return { session, original: null };
    const original = loadRunFromBrowser();
    if (!original || !session.loadSave(original).ok) return;
    return { session, original };
  });
  if (!loaded) return <main className="start"><div role="alert">
    <p>{message(inEnglish ? 'en' : 'ko', '저장한 클래식을 열 수 없습니다.')}</p>
    <a href={inEnglish ? '?play=classic&lang=en' : '?play=classic&lang=ko'}>{tr('시작 화면')}</a>
  </div></main>;
  return <ClassicGame {...loaded}/>;
}

/** 클래식 세션의 관찰을 화면에 반영하고 입력과 연출 완료 통지를 턴 진행에 연결한다. */
function ClassicGame({ session, original }: { session: GameSession; original: string | null }) {
  const contentPack = useMemo(/** 한 화면에서 사용할 브라우저 콘텐츠 팩을 확보한다. */ () => getBrowserContentPack(), []);
  const classList = useMemo(
    /** 정의 순서를 유지해 새 탐험의 직업 선택지를 만든다. */
    () => [...contentPack.classes.values()],
    [contentPack],
  );
  const [tests] = useState(testMode);
  const scenarioList = useMemo(
    /** 콘텐츠 변경 시 클래식 시작 메뉴의 시나리오 목록을 다시 만든다. */
    () => [...contentPack.scenarios.values()].filter(
      /** 모험 전용 시나리오를 클래식 메뉴에서 제외한다. */
      sc => supportsMode(sc, 'classic') && (tests || !isTestScenario(sc.id))),
    [contentPack, tests],
  );
  const reading = useReading('classic');
  const ownSlot = useRef(original);
  const [savedTurn, setSavedTurn] = useState(original ? session.observe().turn : null);
  const sessionRef = useRef(session);
  const [observation, setObservation] = useState<PlayerObservation>(/** 추가 행동 없이 시작 직후 공개 상태를 읽는다. */ () =>
    sessionRef.current.observe(),
  );
  const [seedInput, setSeedInput] = useState(observation.seed);
  const [selectedClassId, setSelectedClassId] = useState(observation.classId);
  const [selectedScenarioId, setSelectedScenarioId] = useState(observation.scenarioId);
  const [unlimitedInventory, setUnlimitedInventory] = useState(observation.unlimitedInventory);
  const [historyStore, setHistoryStore] = useState<RunHistoryStore>(
    /** 브라우저의 탐험 기록을 읽고 실패하면 빈 목록으로 시작한다. */
    () => {
      const res = loadHistoryFromBrowser();
      return res.ok ? res.store : createEmptyHistoryStore();
    });
  const [historyError, setHistoryError] = useState<string | null>(
    /** 기록 읽기 실패를 빈 목록과 구분할 초기 안내를 만든다. */
    () => {
      const res = loadHistoryFromBrowser();
      return res.ok ? null : localText(res.message);
    });
  const recordedRunIdsRef = useRef<Set<string>>(new Set());
  const [mode, setMode] = useState<InteractionMode>({ kind: 'play' });
  const historyGroup = mode.kind === 'run_history' ? mode.rankingGroup : undefined;
  const historyView = useMemo(
    /** 현재 시나리오와 선택한 규칙에 맞춰 화면 및 키보드가 공유할 기록 목록을 구한다. */
    () => buildRunHistoryView(observation, historyStore.records, historyGroup),
    [observation.scenarioId, observation.reforgeEnabled, observation.runSummary, historyStore.records, historyGroup],
  );
  const [salvageConfirmationItemId, setSalvageConfirmationItemId] =
    useState<string | null>(null);
  const modeRef = useRef<InteractionMode>(mode);
  const [statusMessage, setStatusMessage] = useState<string>(
    tr('방향키/WASD 또는 클릭으로 이동하세요. 스킬(1~4), 자동 탐색(O), 휴식(R), 줍기(G)를 사용할 수 있습니다.'),
  );
  const [hoverTile, setHoverTile] = useState<Coord | null>(null);
  const [cameraBounds, setCameraBounds] = useState<CameraTileBounds | null>(null);
  const [animationSpeed, setAnimationSpeed] = useState<AnimationSpeed>('normal');
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    /** 운영체제의 동작 감소 선호를 읽고 조회 기능이 없으면 일반 재생을 사용한다. */
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
  );
  const [runSeq, setRunSeq] = useState(1);
  const [transitionSeq, setTransitionSeq] = useState(0);
  const [lastEvents, setLastEvents] = useState<readonly GameEvent[]>([]);
  const [isAutoStepping, setIsAutoStepping] = useState(false);
  const transitionSeqRef = useRef(0);
  const isPresentingRef = useRef(false);
  const autoCursorRef = useRef<AutoActionCursor | null>(null);
  const queuedActionRef = useRef<GameAction | null>(null);
  const soundRef = useRef<SoundController>(new SoundController());
  const [muted, setMuted] = useState<boolean>(
    /** 사운드 장치의 초기 음소거 상태를 버튼과 맞춘다. */
    () => soundRef.current.isMuted());
  const closeHelpBtnRef = useRef<HTMLButtonElement | null>(null);
  const gameLayoutRef = useRef<HTMLElement | null>(null);
  const previousModeKindRef = useRef<InteractionMode['kind']>(mode.kind);
  const knownEntityKeysRef = useRef<Set<string>>(new Set());
  const nextLogIdRef = useRef(1);
  const [logMessages, setLogMessages] = useState<LogMessage[]>(/** 첫 턴 조작 안내를 메시지 이력의 시작에 둔다. */ () => [
    {
      id: 0,
      turn: 0,
      tone: 'system',
      text: tr('던전 탐색을 시작했습니다. 방향키/WASD로 이동하거나 [O] 자동 탐색을 누르세요.'),
    },
  ]);

  const appendLog = useCallback(
    /** 한 턴의 메시지를 일괄 추가하고 비어 있으면 갱신하지 않는다. */
    (
      turn: number,
      entries: readonly { readonly tone: LogTone; readonly text: string }[],
    ) => {
      if (entries.length === 0) return;
      setLogMessages(/** 새 기록을 이어 붙인 뒤 보관 한도를 넘는 오래된 줄을 버린다. */ (prev) => {
        const added = entries.map(/** 같은 턴에 나온 메시지마다 별도 표시 ID를 부여한다. */ (e) => {
          const id = nextLogIdRef.current;
          nextLogIdRef.current += 1;
          return { id, turn, tone: e.tone, text: e.text };
        });
        const merged = [...prev, ...added];
        return merged.length > MAX_LOG_MESSAGES
          ? merged.slice(merged.length - MAX_LOG_MESSAGES)
          : merged;
      });
    },
    [],
  );

  const recordTurnLogs = useCallback(
    /** 행동 전후에 공개된 적을 기준으로 사건과 발견을 기록하고 층 전환 시 발견 이력을 비운다. */
    (
      before: PlayerObservation,
      after: PlayerObservation,
      events: readonly GameEvent[],
    ) => {
      if (before.currentFloor !== after.currentFloor) {
        knownEntityKeysRef.current.clear();
      }
      const visibleActorIds = new Set<string>(['player']);
      for (const e of before.visibleEnemies) visibleActorIds.add(e.id);
      for (const e of after.visibleEnemies) visibleActorIds.add(e.id);

      const entries = formatTurnEventsForLog(events, visibleActorIds);
      const discoveries = deriveDiscoveryMessages(
        before,
        after,
        knownEntityKeysRef.current,
      );
      entries.push(...discoveries);
      appendLog(after.turn, entries);
      return entries;
    },
    [appendLog],
  );

  const transitionMode = useCallback(
    /** 모드나 선택 물품이 바뀌면 분해 확인을 지우고 플레이를 벗어날 때 예약·자동 행동도 해제한다. */
    (nextMode: InteractionMode) => {
      if (
        nextMode.kind !== 'inventory' ||
        modeRef.current.kind !== 'inventory' ||
        nextMode.selectedItemId !== modeRef.current.selectedItemId
      ) {
        setSalvageConfirmationItemId(null);
      }
      if (nextMode.kind !== 'play') {
        autoCursorRef.current = null;
        queuedActionRef.current = null;
        setIsAutoStepping(false);
      }
      modeRef.current = nextMode;
      setMode(nextMode);
    }, []);

  const activeTargetingSkill = useMemo(/** 대상 선택 중인 기본 사격이나 기술을 최신 관찰에서 다시 구한다. */ () => {
    if (mode.kind !== 'target') return null;
    if (mode.skillId === SHOOT_TARGET_ID) {
      return createShootTargetSkill(observation);
    }
    return observation.skills.find(/** 선택된 기술이 현재 장착 목록에 남아 있는지 검사한다. */ (s) => s.id === mode.skillId) ?? null;
  }, [mode, observation]);

  const targetValidation = useMemo(/** 대상 선택 모드에서 활성 기술이 있을 때만 커서의 유효성을 검사한다. */ () => {
    if (mode.kind !== 'target' || !activeTargetingSkill) return null;
    return validateTargetCursor(observation, activeTargetingSkill, mode.cursor);
  }, [mode, activeTargetingSkill, observation]);

  const aoePreviewTiles = useMemo(/** 공개된 지도에서만 조준 중인 기술의 범위를 미리 계산한다. */ () => {
    if (mode.kind !== 'target' || !activeTargetingSkill?.aoe) return [];
    const mapStub = {
      width: observation.mapWidth,
      height: observation.mapHeight,
      tiles: observation.tiles.map(/** 원 관찰을 바꾸지 않고 범위 미리보기용 지형 행을 복사한다. */ (row) =>
        row.map(/** 미탐색 칸을 벽으로 취급해 시야 밖 지형을 추정하지 않는다. */ (t) => (t === 'unknown' ? 'wall' : t)),
      ),
      startPos: observation.player.pos,
    };
    return resolveSkillAreaAndTargets({
      map: mapStub,
      playerPos: observation.player.pos,
      skill: {
        target: activeTargetingSkill.target,
        range: activeTargetingSkill.range,
        requiresLos: true,
        aoe: activeTargetingSkill.aoe,
      },
      targetPos: mode.cursor,
      enemies: observation.visibleEnemies,
    }).areaTiles;
  }, [mode, activeTargetingSkill, observation]);

  const toggleMute = useCallback(/** 음소거를 전환하고 실제 설정과 화면 표시를 맞춘다. */ () => {
    const next = !soundRef.current.isMuted();
    soundRef.current.setMuted(next);
    setMuted(next);
  }, []);

  useEffect(/** 시스템의 동작 감소 설정이 바뀌는 동안 화면 연출도 따라가게 한다. */ () => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    /** 매체 질의의 최신 결과를 동작 감소 상태에 반영한다. */
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return /** 화면을 닫을 때 시스템 설정 구독을 해제한다. */ () => mq.removeEventListener('change', onChange);
  }, []);

  const helpOpen = mode.kind === 'help';

  useEffect(/** 도움말을 연 직후 닫기 버튼에 초점을 준다. */ () => {
    if (helpOpen) {
      closeHelpBtnRef.current?.focus();
    }
  }, [helpOpen]);

  useEffect(/** 대화창에서 플레이·조준·관찰로 돌아갈 때 화면을 스크롤하지 않고 게임에 초점을 돌린다. */ () => {
    const previousModeKind = previousModeKindRef.current;
    if (
      previousModeKind !== mode.kind &&
      (mode.kind === 'play' || mode.kind === 'target' || mode.kind === 'examine')
    ) {
      gameLayoutRef.current?.focus({ preventScroll: true });
    }
    previousModeKindRef.current = mode.kind;
  }, [mode.kind]);

  const formatAutoStopMessage = useCallback(
    /** 자동 행동의 종류와 중단 원인, 진행한 걸음 수를 함께 안내한다. */
    (
      kind: AutoActionIntent['kind'],
      stoppedReason: MultiStepStopReason,
      stepsTaken: number,
    ): string => {
      if (kind === 'step_towards') {
        if (stoppedReason === 'new_threat_spotted') {
          return stepsTaken === 0
            ? tr('주변에 적이 있어 원거리 자동 이동을 시작하지 않았습니다.')
            : tr('새로운 적을 발견하여 이동을 멈췄습니다!');
        }
        if (stoppedReason === 'took_damage') {
          return tr('공격을 받아 이동을 멈췄습니다!');
        }
        if (stoppedReason === 'unreachable') {
          return tr('알려진 경로로 도달할 수 없는 위치입니다.');
        }
        if (stepsTaken > 0) {
          return tr('{0}칸 이동했습니다.', stepsTaken);
        }
        return '';
      }
      if (kind === 'auto_explore') {
        if (stoppedReason === 'new_threat_spotted') {
          return tr('적을 발견하여 자동 탐색을 멈췄습니다!');
        }
        if (stoppedReason === 'encounter_spotted') {
          return tr('조우를 발견하여 자동 탐색을 멈췄습니다!');
        }
        if (stoppedReason === 'shop_spotted') {
          return tr('던전 상점을 발견하여 자동 탐색을 멈췄습니다!');
        }
        if (stoppedReason === 'forge_spotted') {
          return tr('대장간을 발견하여 자동 탐색을 멈췄습니다!');
        }
        if (stoppedReason === 'fully_explored') {
          return tr('현재 층의 모든 구역을 탐색했습니다.');
        }
        if (stoppedReason === 'took_damage') {
          return tr('피해를 입어 자동 탐색을 멈췄습니다!');
        }
        return tr('자동 탐색 종료 ({0}턴 이동).', stepsTaken);
      }
      if (stoppedReason === 'healed_full') {
        return tr('체력을 모두 회복했습니다.');
      }
      if (stoppedReason === 'new_threat_spotted') {
        return tr('적이 시야에 나타나 휴식을 중단했습니다!');
      }
      if (stoppedReason === 'took_damage') {
        return tr('공격을 받아 휴식을 중단했습니다!');
      }
      return tr('휴식 종료 ({0}턴 경과).', stepsTaken);
    },
    [],
  );

  const cancelAutoAction = useCallback(
    /** 자동 행동 커서와 예약 입력을 함께 비우고 필요할 때만 중단 사유를 알린다. */
    (message?: string) => {
      autoCursorRef.current = null;
      queuedActionRef.current = null;
      setIsAutoStepping(false);
      if (message) {
        setStatusMessage(message);
      }
    }, []);

  const executeSingleAction = useCallback(
    /** 세션에 한 명령을 보내고 실패·편도 확인·조우 및 계단 진입에 맞춰 관찰과 입력 모드를 갱신한다. */
    (action: GameAction) => {
      const beforeObs = sessionRef.current.observe();
      const prevEnemyIds = new Set(beforeObs.visibleEnemies.map(/** 행동 직전 화면에 보이던 적의 ID를 기억한다. */ (e) => e.id));
      const result = sessionRef.current.act(action);
      setObservation(result.observation);
      transitionMode({ kind: 'play' });
      if (!result.ok) {
        queuedActionRef.current = null;
        setStatusMessage(localText(result.message));
        appendLog(beforeObs.turn, [{ tone: 'system', text: localText(result.message) }]);
        if (result.reason === 'confirmation_required' && beforeObs.portalHere) {
          transitionMode({ kind: 'portal', selectedPortalId: beforeObs.portalHere.id });
        }
        return;
      }

      soundRef.current.playForEvents(result.events);
      const logged = recordTurnLogs(beforeObs, result.observation, result.events);
      const enteredNewEncounter =
        result.observation.status === 'playing' &&
        result.observation.encounterHere !== null &&
        result.observation.encounterHere.id !== beforeObs.encounterHere?.id;

      if (enteredNewEncounter && result.observation.encounterHere) {
        queuedActionRef.current = null;
        autoCursorRef.current = null;
        setIsAutoStepping(false);
        transitionMode({
          kind: 'encounter',
          selectedChoiceId: result.observation.encounterChoicesHere[0]?.id,
        });
        setStatusMessage(tr('조우 발생: {0}', result.observation.encounterHere.name));
      } else if (
        result.observation.onStairs === 'exit' &&
        result.observation.status === 'playing'
      ) {
        setStatusMessage(
          tr('탈출 계단 위입니다! Enter / > 키 또는 [탈출] 버튼을 누르세요.'),
        );
      } else if (
        result.observation.onStairs === 'down' &&
        result.observation.status === 'playing'
      ) {
        setStatusMessage(
          tr('내려가는 계단 위입니다! Enter / > 키 또는 [하강] 버튼을 누르세요.'),
        );
      } else if (logged.length > 0) {
        setStatusMessage(logged[logged.length - 1]!.text);
      }

      const dangerAppeared =
        result.observation.status !== 'playing' ||
        didPlayerTakeDamage(result.events) ||
        result.observation.visibleEnemies.some(
          /** 새 적이 나타나면 예약 입력과 자동 진행을 중단할 신호로 쓴다. */
          (e) => !prevEnemyIds.has(e.id));
      if (dangerAppeared) {
        queuedActionRef.current = null;
        autoCursorRef.current = null;
        setIsAutoStepping(false);
      }

      transitionSeqRef.current += 1;
      isPresentingRef.current = true;
      setLastEvents(result.events);
      setTransitionSeq(transitionSeqRef.current);
    }, [transitionMode, appendLog, recordTurnLogs]);

  const advanceAutoAction = useCallback(
    /** 세션에서 자동 행동을 한 단계만 실행하고 조우·중단·계속 여부에 따라 커서와 연출을 갱신한다. */
    () => {
      const cursor = autoCursorRef.current;
      if (!cursor) {
        setIsAutoStepping(false);
        return;
      }

      const beforeObs = sessionRef.current.observe();
      const outcome = sessionRef.current.stepAutoAction(cursor);
      if (outcome.events.length > 0) {
        soundRef.current.playForEvents(outcome.events);
      }
      setObservation(outcome.observation);
      recordTurnLogs(beforeObs, outcome.observation, outcome.events);

      const enteredNewEncounter =
        outcome.observation.status === 'playing' &&
        outcome.observation.encounterHere !== null &&
        outcome.observation.encounterHere.id !== beforeObs.encounterHere?.id;

      if (enteredNewEncounter && outcome.observation.encounterHere) {
        autoCursorRef.current = null;
        setIsAutoStepping(false);
        transitionMode({
          kind: 'encounter',
          selectedChoiceId: outcome.observation.encounterChoicesHere[0]?.id,
        });
        setStatusMessage(tr('조우 발생: {0}', outcome.observation.encounterHere.name));
        if (outcome.events.length > 0) {
          transitionSeqRef.current += 1;
          isPresentingRef.current = true;
          setLastEvents(outcome.events);
          setTransitionSeq(transitionSeqRef.current);
        }
        return;
      }

      if (outcome.done) {
        autoCursorRef.current = null;
        setIsAutoStepping(false);
        const msg = formatAutoStopMessage(
          cursor.intent.kind,
          outcome.stoppedReason,
          outcome.stepsTaken,
        );
        if (msg) {
          setStatusMessage(msg);
          appendLog(outcome.observation.turn, [
            {
              tone:
                outcome.stoppedReason === 'new_threat_spotted' ||
                outcome.stoppedReason === 'took_damage'
                  ? 'danger'
                  : 'system',
              text: msg,
            },
          ]);
        }
        if (outcome.events.length > 0) {
          transitionSeqRef.current += 1;
          isPresentingRef.current = true;
          setLastEvents(outcome.events);
          setTransitionSeq(transitionSeqRef.current);
        }
        return;
      }

      autoCursorRef.current = outcome.cursor;
      transitionSeqRef.current += 1;
      isPresentingRef.current = true;
      setLastEvents(outcome.events);
      setTransitionSeq(transitionSeqRef.current);
    }, [formatAutoStopMessage, recordTurnLogs, appendLog, transitionMode]);

  const handlePresentationComplete = useCallback(
    /** 최신 전환 번호의 완료만 받아 예약 입력을 먼저 실행하고 플레이 중에만 자동 행동을 잇는다. */
    (seq: number) => {
      if (seq !== transitionSeqRef.current) return;
      isPresentingRef.current = false;

      const queued = queuedActionRef.current;
      if (queued) {
        queuedActionRef.current = null;
        executeSingleAction(queued);
        return;
      }

      if (modeRef.current.kind !== 'play') {
        autoCursorRef.current = null;
        setIsAutoStepping(false);
        return;
      }

      if (autoCursorRef.current) {
        advanceAutoAction();
      }
    },
    [advanceAutoAction, executeSingleAction],
  );

  const dispatchAction = useCallback(
    /** 수동 명령으로 자동 진행을 끊고 연출 중이면 마지막 명령 하나만 예약한다. */
    (action: GameAction) => {
      if (autoCursorRef.current !== null) {
        autoCursorRef.current = null;
        setIsAutoStepping(false);
      }
      if (isPresentingRef.current) {
        queuedActionRef.current = action;
        return;
      }
      executeSingleAction(action);
    },
    [executeSingleAction],
  );

  const confirmEncounter = useCallback(
    /** 지불 불가 항목도 원래 번호로 가리켜 사유를 읽되, Enter와 숫자 키로 실행하지 않는다. */
    (choiceId: string) => {
      const available = observation.legalActions.some(/** 화면과 같은 공개 선택을 확인한다. */
        ({ action }) => action.type === 'interact' && action.choiceId === choiceId);
      if (available) dispatchAction({ type: 'interact', choiceId });
      else transitionMode({ kind: 'encounter', selectedChoiceId: choiceId });
    },
    [dispatchAction, observation, transitionMode],
  );

  const requestSalvage = useCallback(
    /** 소모품 분해를 막고 같은 장비를 다시 확인했을 때만 분해 명령을 보낸다. */
    (item: ItemInstance) => {
      if (item.kind === 'consumable') {
        setStatusMessage(tr('소모품은 분해할 수 없습니다.'));
        return;
      }
      const needsConfirmation = item.rarity === 'rare' || item.rarity === 'unique';
      if (needsConfirmation && salvageConfirmationItemId !== item.id) {
        setSalvageConfirmationItemId(item.id);
        setStatusMessage(tr('{0}을(를) 분해하려면 확인 버튼을 한 번 더 누르세요.', item.name));
        return;
      }
      setSalvageConfirmationItemId(null);
      dispatchAction({ type: 'salvage_item', itemId: item.id });
    },
    [dispatchAction, salvageConfirmationItemId],
  );

  const startAutoAction = useCallback(
    /** 예약 입력을 비우고 자동 행동을 설정한다. 연출 도중이면 첫 단계도 완료 통지까지 기다린다. */
    (intent: AutoActionIntent) => {
      transitionMode({ kind: 'play' });
      queuedActionRef.current = null;
      autoCursorRef.current = sessionRef.current.createAutoCursor(intent);
      setIsAutoStepping(true);
      if (!isPresentingRef.current) {
        advanceAutoAction();
      }
    },
    [advanceAutoAction, transitionMode],
  );

  const activateSkillSlot = useCallback(
    /** 재사용 대기와 자원을 검사하고 자신 대상이면 즉시 요청하며 다른 기술은 조준으로 넘긴다. */
    (skill: ObservedSkill) => {
      if (observation.status !== 'playing') return;
      if (!skill.usableNow) {
        setStatusMessage(
          skill.cooldownRemaining > 0
            ? tr('{0}은(는) {1}턴 후 사용 가능합니다.', skill.name, skill.cooldownRemaining)
            : tr('{0}을(를) 사용할 자원이 부족합니다.', skill.name),
        );
        return;
      }
      if (skill.target === 'self') {
        dispatchAction({ type: 'use_skill', skillId: skill.id });
        return;
      }
      const { cursor, hasValidTarget } = getInitialTargetCursor(observation, skill);
      transitionMode({ kind: 'target', skillId: skill.id, cursor });
      setStatusMessage(
        hasValidTarget
          ? tr('[{0}] 타겟팅 (사거리 {1}): 방향키/Tab 선택, Enter/클릭 시전, Esc 취소', skill.name, skill.range)
          : tr('[{0}] 사거리({1}) 내 유효한 적이 없습니다. 방향키로 확인하거나 Esc로 취소하세요 (턴 미소비).', skill.name, skill.range),
      );
    },
    [dispatchAction, observation, transitionMode],
  );

  const activateShootMode = useCallback(/** 활로 사격 가능한 경우에만 턴을 쓰지 않고 기본 사격 커서를 연다. */ () => {
    if (observation.status !== 'playing') return;
    const shootSkill = createShootTargetSkill(observation);
    if (!shootSkill) {
      setStatusMessage(tr('원거리 무기(활)를 장착해야 사격할 수 있습니다.'));
      return;
    }
    const { cursor, hasValidTarget } = getInitialTargetCursor(
      observation,
      shootSkill,
    );
    transitionMode({ kind: 'target', skillId: SHOOT_TARGET_ID, cursor });
    setStatusMessage(
      hasValidTarget
        ? tr('[기본 사격] 타겟팅 (사거리 {0}): 방향키/Tab 선택, Enter/클릭 사격, Esc 취소', shootSkill.range)
        : tr('[기본 사격] 사거리({0}) 내 유효한 적이 없습니다. Esc로 취소하세요 (턴 미소비).', shootSkill.range),
    );
  }, [observation, transitionMode]);

  const confirmTargetAt = useCallback(
    /** 커서 칸을 다시 검증한 뒤 기본 사격 또는 기술 명령을 보내고 무효 선택은 이유만 알린다. */
    (coord: Coord) => {
      if (!activeTargetingSkill) return;
      const check = validateTargetCursor(observation, activeTargetingSkill, coord);
      if (!check.valid) {
        setStatusMessage(check.reason);
        return;
      }
      if (activeTargetingSkill.id === SHOOT_TARGET_ID) {
        dispatchAction({
          type: 'shoot',
          target: coord,
        });
      } else {
        dispatchAction({
          type: 'use_skill',
          skillId: activeTargetingSkill.id,
          target: coord,
        });
      }
    },
    [activeTargetingSkill, dispatchAction, observation],
  );

  const handleAutoExplore = useCallback(/** 최대 80단계의 자동 탐색을 요청한다. */ () => {
    startAutoAction({ kind: 'auto_explore', maxSteps: 80 });
  }, [startAutoAction]);

  const handleRest = useCallback(/** 최대 40단계의 자동 휴식을 요청한다. */ () => {
    startAutoAction({ kind: 'rest', maxSteps: 40 });
  }, [startAutoAction]);

  const handleSave = useCallback(/** 세션의 저장 원문을 브라우저에 쓰고 성공 여부를 알린다. */ () => {
    const lang = inEnglish ? 'en' : 'ko';
    const current = loadRunFromBrowser();
    if (current === undefined) {
      setStatusMessage(tr('저장에 실패했습니다.'));
      return;
    }
    if (!allowSave(current, ownSlot.current, message(lang, '다른 원정의 저장을 덮어쓸까요? 취소하면 기존 저장을 유지합니다.'))) {
      setStatusMessage(message(lang, '저장을 취소했습니다.'));
      return;
    }
    const raw = sessionRef.current.exportSave();
    const ok = saveRunToBrowser(raw);
    if (ok) {
      ownSlot.current = raw;
      setSavedTurn(observation.turn);
    }
    setStatusMessage(
      ok
        ? tr('현재 진행 상태를 브라우저에 저장했습니다 (턴 {0}).', observation.turn)
        : tr('저장에 실패했습니다.'),
    );
  }, [observation.turn]);

  const handleLoad = useCallback(
    /** 세션이 저장을 수락한 경우에만 연출과 자동 진행·발견 이력을 초기화하고 복원 턴을 표시한다. */
    () => {
      const raw = loadRunFromBrowser();
      if (!raw) {
        setStatusMessage(tr('저장된 게임 데이터가 없습니다.'));
        return;
      }
      if (!tests && isTestScenario(saveInfo(raw, 'classic')?.scenarioId)) {
        setStatusMessage(message(inEnglish ? 'en' : 'ko', '단기 모험과 이전 저장은 설정에서 테스트 모드를 켜면 열 수 있습니다.'));
        return;
      }
      const res = sessionRef.current.loadSave(raw);
      if (!res.ok) {
        setStatusMessage(localText(res.message));
        return;
      }
      cancelAutoAction();
      isPresentingRef.current = false;
      transitionSeqRef.current = 0;
      setLastEvents([]);
      setTransitionSeq(0);
      setRunSeq(/** 불러오기 전의 장면과 복원된 장면을 구별하도록 실행 번호를 올린다. */ (s) => s + 1);
      transitionMode({ kind: 'play' });
      setObservation(res.observation);
      reading.restart();
      ownSlot.current = raw;
      setSavedTurn(res.observation.turn);
      setSeedInput(res.observation.seed);
      setUnlimitedInventory(res.observation.unlimitedInventory);
      setSelectedClassId(res.observation.classId);
      setSelectedScenarioId(res.observation.scenarioId);
      knownEntityKeysRef.current.clear();
      const loadMsg = tr('저장된 게임을 불러왔습니다 (지하 {0}층, 턴 {1}).', res.observation.currentFloor, res.observation.turn);
      setLogMessages([
        { id: nextLogIdRef.current++, turn: res.observation.turn, tone: 'system', text: loadMsg },
      ]);
      setStatusMessage(loadMsg);
    }, [cancelAutoAction, tests]);

  const handleNewRun = useCallback(
    /** 시드·직업·시나리오로 새 탐험을 열고 이전 탐험의 입력·연출·로그를 정리한다. */
    (
      nextSeed: string,
      nextClassId = selectedClassId,
      nextScenarioId = selectedScenarioId,
    ) => {
      const cleanSeed = nextSeed.trim() || 'abyss-0';
      cancelAutoAction();
      isPresentingRef.current = false;
      transitionSeqRef.current = 0;
      setLastEvents([]);
      setTransitionSeq(0);
      setRunSeq(/** 같은 시드로 다시 시작해도 렌더러가 새 탐험임을 알게 한다. */ (s) => s + 1);
      reading.restart();
      ownSlot.current = null;
      setSavedTurn(null);
      setSeedInput(cleanSeed);
      transitionMode({ kind: 'play' });
      const obs = sessionRef.current.reset(
        cleanSeed,
        undefined,
        nextScenarioId,
        nextClassId,
        createBrowserRunId(),
        unlimitedInventory,
      );
      setObservation(obs);
      setHoverTile(null);
      knownEntityKeysRef.current.clear();
      const startMsg = tr('[{0}] 시드 "{1}"로 [{2}]을(를) 시작했습니다.', obs.className, cleanSeed, obs.scenarioName);
      setLogMessages([
        { id: nextLogIdRef.current++, turn: 0, tone: 'system', text: startMsg },
      ]);
      setStatusMessage(startMsg);
    },
    [selectedClassId, selectedScenarioId, unlimitedInventory, cancelAutoAction],
  );

  const handleAbandonRun = useCallback(/** 진행 중인 자동 행동을 취소하고 세션의 포기 결과를 화면에 반영한다. */ () => {
    cancelAutoAction();
    const res = sessionRef.current.abandonRun();
    setObservation(res.observation);
    if (res.ok) {
      appendLog(res.observation.turn, [
        { tone: 'system', text: tr('탐험을 포기했습니다 (턴 {0}).', res.observation.turn) },
      ]);
      setStatusMessage(tr('탐험을 포기했습니다 (순위 제외).'));
    }
    transitionMode({
      kind: 'run_history',
      selectedRunId: res.observation.runId,
      showDetail: false,
    });
  }, [appendLog, cancelAutoAction, transitionMode]);

  const handleClearHistory = useCallback(/** 저장소의 기록 삭제가 실패하면 오류를 남기고 현재 기록을 유지한다. */ () => {
    const res = clearHistoryInBrowser();
    if (!res.ok) {
      setHistoryError(localText(res.message));
      return;
    }
    setHistoryError(null);
    setHistoryStore(createEmptyHistoryStore());
    setStatusMessage(tr('탐험 기록을 초기화했습니다.'));
  }, []);

  useEffect(/** 종료 요약을 실행 ID당 한 번만 기록하고 승리·패배하면 해당 기록 화면을 연다. */ () => {
    if (observation.status === 'playing' || !observation.runSummary) return;
    if (recordedRunIdsRef.current.has(observation.runSummary.runId)) return;

    recordedRunIdsRef.current.add(observation.runSummary.runId);
    const terminalRecord = {
      ...observation.runSummary,
      endedAt: new Date().toISOString(),
    };
    setHistoryStore(/** 기존 이력에 종료 결과를 합치며 브라우저 저장 실패도 화면에 알린다. */ (prev) => {
      const next = upsertRunRecord(prev, terminalRecord);
      const saveRes = saveHistoryToBrowser(next);
      if (!saveRes.ok) {
        setHistoryError(localText(saveRes.message));
      }
      return next;
    });

    if (observation.status === 'victory' || observation.status === 'defeat') {
      cancelAutoAction();
      transitionMode({
        kind: 'run_history',
        selectedRunId: terminalRecord.runId,
        showDetail: false,
      });
    }
  }, [observation.status, observation.runSummary, cancelAutoAction, transitionMode]);

  const handleTileClick = useCallback(
    /** 조준 중에는 목표를 확정하고 그 밖의 플레이 중에는 발밑·인접·원거리 클릭을 구분해 요청한다. */
    (coord: Coord) => {
      if (observation.status !== 'playing') return;

      if (mode.kind === 'target') {
        confirmTargetAt(coord);
        return;
      }

      if (mode.kind !== 'play') {
        return;
      }

      if (sameCoord(coord, observation.player.pos)) {
        if (observation.itemsHere.length > 0 || observation.relicHere) {
          dispatchAction({ type: 'pickup' });
        } else if (
          observation.onStairs === 'exit' ||
          observation.onStairs === 'down'
        ) {
          dispatchAction({ type: 'descend' });
        } else if (observation.onStairs === 'up') {
          dispatchAction({ type: 'ascend' });
        } else {
          dispatchAction({ type: 'wait' });
        }
        return;
      }

      const adjDir = directionBetween(observation.player.pos, coord);
      if (adjDir) {
        dispatchAction({ type: 'move', dir: adjDir });
        return;
      }

      startAutoAction({ kind: 'step_towards', target: coord, maxSteps: 40 });
    },
    [observation, mode.kind, confirmTargetAt, dispatchAction, startAutoAction],
  );

  useEffect(/** 현재 모드와 관찰에 맞는 키 처리기를 창에 등록한다. */ () => {
    /** 대화창의 Tab 순환을 먼저 처리하고 모드별 키 의도를 화면 전환이나 세션 명령으로 보낸다. */
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Tab' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.isComposing &&
        e.keyCode !== 229
      ) {
        trapDialogTab(e);
        if (e.defaultPrevented) return;
      }

      const targetEl = e.target as HTMLElement | null;
      const intent = resolveKeyIntent(mode, {
        code: e.code,
        key: e.key,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        repeat: e.repeat,
        isComposing: e.isComposing,
        isContentEditable: targetEl?.isContentEditable ?? false,
        keyCode: e.keyCode,
        targetTagName: targetEl?.tagName ?? null,
      });

      if (intent.kind === 'none') {
        return;
      }

      e.preventDefault();

      switch (intent.kind) {
        case 'close_help':
          if (mode.kind === 'help') {
            transitionMode(mode.returnMode);
          }
          break;
        case 'open_help':
          transitionMode({ kind: 'help', returnMode: mode });
          break;
        case 'cancel':
          if (mode.kind === 'target') {
            transitionMode({ kind: 'play' });
            setStatusMessage(tr('스킬 타겟팅을 취소했습니다 (턴 미소비).'));
          } else if (mode.kind === 'examine') {
            transitionMode({ kind: 'play' });
            setStatusMessage(tr('관찰 모드를 종료하고 플레이어로 복귀했습니다 (0턴).'));
          } else if (mode.kind === 'level_map') {
            transitionMode({ kind: 'play' });
            setStatusMessage(tr('전체 지도를 닫았습니다 (0턴).'));
          } else if (mode.kind === 'run_history') {
            if (mode.showDetail) {
              transitionMode({ ...mode, showDetail: false });
            } else {
              transitionMode({ kind: 'play' });
              setStatusMessage(tr('탐험 기록을 닫았습니다 (0턴).'));
            }
          } else if (
            mode.kind === 'inventory' ||
            mode.kind === 'encounter' ||
            mode.kind === 'portal' ||
            mode.kind === 'character' ||
            mode.kind === 'skills' ||
            mode.kind === 'boss_reward' ||
            mode.kind === 'shop' ||
            mode.kind === 'forge' ||
            mode.kind === 'message_history' ||
            mode.kind === 'menu'
          ) {
            transitionMode({ kind: 'play' });
            setStatusMessage(tr('창을 닫았습니다 (0턴).'));
          } else if (
            autoCursorRef.current !== null ||
            queuedActionRef.current !== null
          ) {
            cancelAutoAction(tr('자동 행동을 취소했습니다.'));
          }
          break;
        case 'open_inventory':
          transitionMode({
            kind: 'inventory',
            selectedItemId: getInventoryDisplayItems(observation.player.inventory)[0]?.id,
          });
          break;
        case 'open_encounter':
          if (observation.forgeHere) {
            transitionMode({ kind: 'forge' });
            break;
          }
          if (observation.shopHere) {
            transitionMode({ kind: 'shop' });
            break;
          }
          if (!observation.encounterHere) {
            setStatusMessage(tr('현재 위치에 상호작용할 조우가 없습니다 (0턴).'));
            break;
          }
          transitionMode({
            kind: 'encounter',
            selectedChoiceId: observation.encounterChoicesHere[0]?.id,
          });
          break;
        case 'open_character':
          transitionMode({ kind: 'character' });
          break;
        case 'open_skills':
          cancelAutoAction();
          transitionMode({ kind: 'skills' });
          break;
        case 'open_message_history':
          transitionMode({ kind: 'message_history' });
          break;
        case 'open_menu':
          transitionMode({ kind: 'menu' });
          break;
        case 'open_run_history':
          cancelAutoAction();
          transitionMode({
            kind: 'run_history',
            selectedRunId: observation.runId,
            showDetail: false,
          });
          break;
        case 'modal_nav':
          if (mode.kind === 'inventory') {
            const items = getInventoryDisplayItems(observation.player.inventory);
            if (items.length === 0) break;
            const curIdx = Math.max(
              0,
              items.findIndex(/** 가방 목록에서 방향키 탐색을 시작할 선택 행을 찾는다. */ (i) => i.id === mode.selectedItemId),
            );
            const nextIdx =
              (curIdx + intent.delta + items.length) % items.length;
            transitionMode({ ...mode, selectedItemId: items[nextIdx]!.id });
          } else if (mode.kind === 'encounter') {
            const choices = observation.encounterChoicesHere;
            if (choices.length === 0) break;
            const curIdx = Math.max(
              0,
              choices.findIndex(/** 조우의 현재 선택을 기준으로 위아래 항목을 찾는다. */ (c) => c.id === mode.selectedChoiceId),
            );
            const nextIdx =
              (curIdx + intent.delta + choices.length) % choices.length;
            transitionMode({ ...mode, selectedChoiceId: choices[nextIdx]!.id });
          } else if (mode.kind === 'portal') {
            const portals = observation.isHub
              ? observation.visiblePortals
              : observation.portalHere
                ? [observation.portalHere]
                : observation.visiblePortals;
            if (portals.length === 0) break;
            const curIdx = Math.max(
              0,
              portals.findIndex(/** 이동 가능한 관문 목록에서 현재 강조 위치를 찾는다. */ (p) => p.id === mode.selectedPortalId),
            );
            const nextIdx =
              (curIdx + intent.delta + portals.length) % portals.length;
            transitionMode({ ...mode, selectedPortalId: portals[nextIdx]!.id });
          } else if (mode.kind === 'run_history') {
            const list = historyView.selectableRuns;
            if (list.length === 0) break;
            const curIdx = Math.max(
              0,
              list.findIndex(
                /** 선택한 기록이나 현재 탐험을 기준으로 순위 탐색 위치를 정한다. */
                (r) => r.runId === (mode.selectedRunId ?? historyView.currentSummary?.runId)),
            );
            const nextIdx = (curIdx + intent.delta + list.length) % list.length;
            transitionMode({ ...mode, selectedRunId: list[nextIdx]!.runId });
          }
          break;
        case 'modal_select_index':
          if (mode.kind === 'inventory') {
            const item = getInventoryDisplayItems(observation.player.inventory)[intent.index];
            if (item) {
              transitionMode({ ...mode, selectedItemId: item.id });
            }
          } else if (mode.kind === 'encounter') {
            const choice = observation.encounterChoicesHere[intent.index];
            if (choice) {
              transitionMode({ ...mode, selectedChoiceId: choice.id });
            }
          }
          break;
        case 'modal_confirm_index':
          if (mode.kind === 'encounter') {
            const choice = observation.encounterChoicesHere[intent.index];
            if (choice) {
              confirmEncounter(choice.id);
            }
          } else if (mode.kind === 'portal') {
            const portals = observation.isHub
              ? observation.visiblePortals
              : observation.portalHere
                ? [observation.portalHere]
                : observation.visiblePortals;
            const portal = portals[intent.index];
            if (portal) {
              dispatchAction({
                type: 'travel_portal',
                portalId: portal.id,
                confirmOneWay: true,
              });
            }
          }
          break;
        case 'modal_confirm':
          if (mode.kind === 'inventory') {
            const items = getInventoryDisplayItems(observation.player.inventory);
            const item =
              items.find(
                /** 사용·착용을 확정할 때 화면과 같은 정렬에서 선택 물품을 찾는다. */
                (i) => i.id === mode.selectedItemId) ?? items[0];
            if (!item) {
              setStatusMessage(tr('가방이 비어 있습니다.'));
              break;
            }
            dispatchAction(
              item.kind === 'consumable'
                ? { type: 'use_item', itemId: item.id }
                : { type: 'equip_item', itemId: item.id },
            );
          } else if (mode.kind === 'encounter') {
            const choices = observation.encounterChoicesHere;
            const choice =
              choices.find(
                /** 확정할 조우 선택지를 현재 칸의 목록과 다시 대조한다. */
                (c) => c.id === mode.selectedChoiceId) ?? choices[0];
            if (choice) {
              confirmEncounter(choice.id);
            }
          } else if (mode.kind === 'portal') {
            const portals = observation.isHub
              ? observation.visiblePortals
              : observation.portalHere
                ? [observation.portalHere]
                : observation.visiblePortals;
            const portal =
              portals.find(
                /** 편도 이동을 확인할 관문을 현재 표시 목록에서 찾는다. */
                (p) => p.id === mode.selectedPortalId) ?? portals[0];
            if (portal) {
              dispatchAction({
                type: 'travel_portal',
                portalId: portal.id,
                confirmOneWay: true,
              });
            }
          } else if (mode.kind === 'run_history') {
            transitionMode({ ...mode, showDetail: !mode.showDetail });
          }
          break;
        case 'modal_drop':
          if (mode.kind === 'inventory') {
            const items = getInventoryDisplayItems(observation.player.inventory);
            const item =
              items.find(
                /** 버리기 키를 누른 순간 가방에서 선택한 개체를 확인한다. */
                (i) => i.id === mode.selectedItemId) ?? items[0];
            if (item) {
              dispatchAction({ type: 'drop_item', itemId: item.id });
            }
          }
          break;
        case 'modal_salvage':
          if (mode.kind === 'inventory') {
            const items = getInventoryDisplayItems(observation.player.inventory);
            const item = items.find(
              /** 분해 확인으로 보낼 장비를 현재 가방 선택과 일치시킨다. */
              (entry) => entry.id === mode.selectedItemId) ?? items[0];
            if (item) requestSalvage(item);
          }
          break;
        case 'open_examine': {
          const targets = getExamineTargets(observation);
          const initial = targets[0] ?? observation.player.pos;
          transitionMode({ kind: 'examine', cursor: initial });
          setStatusMessage(
            tr('관찰 모드 (0턴): 방향키 이동, Tab 대상 순환, Esc 복귀 — {0}', describeTileAt(observation, initial)),
          );
          break;
        }
        case 'open_level_map':
          transitionMode({ kind: 'level_map', cursor: observation.player.pos });
          setStatusMessage(tr('전체 지도 모드 (0턴): 방향키/클릭 선택, Enter 안전 이동, Esc 닫기'));
          break;
        case 'move_cursor':
          if (
            mode.kind === 'target' ||
            mode.kind === 'examine' ||
            mode.kind === 'level_map'
          ) {
            const nextCursor = moveCursorInBounds(
              mode.cursor,
              intent.dir,
              observation.mapWidth,
              observation.mapHeight,
            );
            transitionMode({ ...mode, cursor: nextCursor });
            if (mode.kind === 'examine') {
              setStatusMessage(
                tr('관찰 ({0}, {1}): {2}', nextCursor.x, nextCursor.y, describeTileAt(observation, nextCursor)),
              );
            }
          }
          break;
        case 'cycle_examine':
          if (mode.kind === 'examine') {
            const nextCursor = cycleExamineCursor(
              observation,
              mode.cursor,
              intent.delta,
            );
            if (nextCursor) {
              transitionMode({ kind: 'examine', cursor: nextCursor });
              setStatusMessage(
                tr('관찰 ({0}, {1}): {2}', nextCursor.x, nextCursor.y, describeTileAt(observation, nextCursor)),
              );
            } else {
              setStatusMessage(tr('현재 시야 내에 관찰할 주요 대상이 없습니다.'));
            }
          }
          break;
        case 'confirm_level_map':
          if (mode.kind === 'level_map') {
            const dest = mode.cursor;
            const tile = observation.tiles[dest.y]?.[dest.x];
            if (!tile || tile === 'unknown' || tile === 'wall') {
              setStatusMessage(tr('탐색된 이동 가능 타일만 목적지로 지정할 수 있습니다.'));
              break;
            }
            const path = findKnownPath(observation, dest);
            if (!path || path.length === 0) {
              setStatusMessage(tr('알려진 안전한 경로로 도달할 수 없는 위치입니다.'));
              break;
            }
            transitionMode({ kind: 'play' });
            startAutoAction({ kind: 'step_towards', target: dest, maxSteps: 60 });
          }
          break;
        case 'cycle_target':
          if (mode.kind === 'target' && activeTargetingSkill) {
            const nextCursor = cycleTargetCursor(
              observation,
              activeTargetingSkill,
              mode.cursor,
              intent.delta,
            );
            if (nextCursor) {
              transitionMode({ ...mode, cursor: nextCursor });
            } else {
              setStatusMessage(
                tr('[{0}] 사거리({1}) 내 유효한 적이 없습니다.', activeTargetingSkill.name, activeTargetingSkill.range),
              );
            }
          }
          break;
        case 'confirm_target':
          if (mode.kind === 'target') {
            confirmTargetAt(mode.cursor);
          }
          break;
        case 'activate_skill': {
          const skill = observation.skills[intent.slotIndex];
          if (skill) {
            activateSkillSlot(skill);
          }
          break;
        }
        case 'open_shoot':
          activateShootMode();
          break;
        case 'auto_explore':
          handleAutoExplore();
          break;
        case 'rest':
          handleRest();
          break;
        case 'game_action':
          dispatchAction(intent.action);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return /** 모드 변경이나 종료 뒤 이전 키 처리기가 중복 실행되지 않도록 제거한다. */ () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    observation,
    activeTargetingSkill,
    transitionMode,
    cancelAutoAction,
    confirmTargetAt,
    activateSkillSlot,
    activateShootMode,
    handleAutoExplore,
    handleRest,
    dispatchAction,
    confirmEncounter,
    requestSalvage,
    historyView,
  ]);

  const previewPath = useMemo(/** 일반 플레이 중 포인터가 알려진 비벽 칸에 있을 때만 경로를 미리 보여 준다. */ () => {
    if (mode.kind !== 'play' || !hoverTile || observation.status !== 'playing') {
      return [];
    }
    const tile = observation.tiles[hoverTile.y]?.[hoverTile.x];
    if (!tile || tile === 'unknown' || tile === 'wall') return [];
    return findKnownPath(observation, hoverTile) ?? [];
  }, [hoverTile, observation, mode.kind]);

  const hoverInfo = useMemo(/** 관찰 모드에서는 마우스보다 키보드 커서 설명을 우선한다. */ () => {
    if (mode.kind === 'examine') {
      return tr('관찰 ({0}, {1}): {2}', mode.cursor.x, mode.cursor.y, describeTileAt(observation, mode.cursor));
    }
    if (!hoverTile) return null;
    return describeTileAt(observation, hoverTile);
  }, [hoverTile, mode, observation]);

  const surroundingsSummary = useMemo(
    /** 관찰이 바뀔 때만 주변 위협과 관심 지점을 다시 요약한다. */
    () => buildSurroundingsSummary(observation),
    [observation],
  );

  const recentLogLines = useMemo(/** 전체 이력에서 최근 다섯 줄만 게임 화면에 남긴다. */ () => logMessages.slice(-5), [logMessages]);

  const hpPct = Math.round(
    (observation.player.hp / observation.player.maxHp) * 100,
  );

  const chapter = episode(observation.scenarioId);
  return (
    <div className="app-shell">
      <VisitLog mode="classic" scenario={observation.scenarioId} view={observation}/>
      <header className="top-bar">
        <div className="brand">
          <h1>{tr('굴마실 · Gulmasil')}</h1>
          <span className="version-badge">v{observation.version}</span>
          <span className="floor-badge">
            {localText(observation.zoneName ? `${observation.zoneName} · ` : '')}
            {observation.currentNodeId
              ? tr('탐방 {0}지역', observation.visitedNodeIds.length)
              : tr('지하 {0} / {1}층', observation.currentFloor, observation.totalFloors)}
            {observation.scenarioId === 'seven_citadels' ||
            observation.collectedSeals.length > 0
              ? tr(' · 인장 {0}/4', observation.collectedSeals.length)
              : ''}
          </span>
          <span className="goal-badge">
            {observation.relicRequired
              ? observation.relicCollected
                ? tr('{0} 회수 완료 → 탈출', observation.relicName)
                : tr('{0} 회수 → 탈출', observation.relicName)
              : chapter ? episodeTitle(chapter, inEnglish ? 'en' : 'ko') : localText(observation.scenarioName)}
          </span>
        </div>
        <div className="top-actions">
          <button
            type="button"
            onClick={/** 자동 진행을 멈춘 뒤 탐험 기록 화면으로 들어간다. */ () => {
              cancelAutoAction();
              transitionMode({
                kind: 'run_history',
                selectedRunId: observation.runId,
                showDetail: false,
              });
            }}
          >
            {tr('기록 · TOP 10')}
          </button>
          {(observation.turn === 0 || observation.turn === savedTurn) && <a href={inEnglish ? '?play=classic&lang=en' : '?play=classic&lang=ko'}>{tr('시작 화면')}</a>}
          <button
            type="button"
            onClick={/** 클래식 탐험의 저장과 시작 설정 메뉴를 연다. */ () => transitionMode({ kind: 'menu' })}
          >
            {tr('메뉴 (M)')}
          </button>
          <button
            type="button"
            onClick={/** 도움말을 닫고 복귀할 현재 입력 모드를 기억한다. */ () => transitionMode({ kind: 'help', returnMode: mode })}
          >
            {tr('도움말 (?)')}
          </button>
        </div>
      </header>
      {observation.status === 'playing' && <StoryPanel scenario={observation.scenarioId} view={observation} reading={reading}>
        {observation.scenarioId === 'deep_campaign' && observation.skills[0] && <small>
          {message(inEnglish ? 'en' : 'ko', '방향키로 이동하고 적 쪽으로 걸어 공격합니다. 1로 {0}, G로 줍기, Enter로 계단을 이용하세요.', localText(observation.skills[0].name))}
          {' '}{message(inEnglish ? 'en' : 'ko', '복도로 물러나 한 명씩 상대하고 I로 가방을 열어 물약을 쓰세요.')}
        </small>}
      </StoryPanel>}

      <main
        ref={gameLayoutRef}
        className="game-layout"
        tabIndex={-1}
        aria-label={tr('게임 화면')}
      >
        <section className="viewport-panel">
          <div className="status-banner" role="status" aria-live="polite">
            {statusMessage}
          </div>
          <div className="viewport-log-bar">
            <ul className="viewport-log-lines">
              {recentLogLines.map(/** 최근 메시지를 종류별 강조색과 턴 정보로 구분한다. */ (m) => (
                <li key={m.id} className={`log-line tone-${m.tone}`}>
                  <span className="log-turn">[T{m.turn}]</span> {m.text}
                </li>
              ))}
            </ul>
            <div className="surroundings-row">
              <span className="surroundings-text">{localText(surroundingsSummary)}</span>
              <button
                type="button"
                onClick={
                  /** 잘린 과거 메시지까지 볼 수 있는 전체 이력창을 연다. */
                  () => transitionMode({ kind: 'message_history' })}
              >
                {tr('[P] 전체 기록 (')}{logMessages.length})
              </button>
            </div>
          </div>
          <div className="viewport-stage-wrap" style={{ position: 'relative' }}>
            {observation.visibleBoss && (
              <div
                className="boss-hp-hud"
                role="status"
                aria-label={tr('보스 {0} 체력', observation.visibleBoss.name)}
                data-testid="boss-hp-hud"
              >
                <div className="boss-hp-header">
                  <strong>
                    {localText(observation.visibleBoss.name)}
                    {observation.visibleBoss.phase > 1
                      ? tr(' · {0}페이즈', observation.visibleBoss.phase)
                      : ''}
                  </strong>
                  <span>
                    {observation.visibleBoss.hp}/{observation.visibleBoss.maxHp} (
                    {Math.round(
                      (observation.visibleBoss.hp /
                        observation.visibleBoss.maxHp) *
                        100,
                    )}
                    %)
                  </span>
                </div>
                <div className="boss-hp-track">
                  <div
                    className="boss-hp-fill"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          Math.round(
                            (observation.visibleBoss.hp /
                              observation.visibleBoss.maxHp) *
                              100,
                          ),
                        ),
                      )}%`,
                    }}
                  />
                </div>
                {observation.visibleBoss.telegraph && (
                  <div className="boss-telegraph-badge">
                    {tr('예고:')} {localText(observation.visibleBoss.telegraph.label)} (
                    {observation.visibleBoss.telegraph.targetPos.x},{' '}
                    {observation.visibleBoss.telegraph.targetPos.y})
                  </div>
                )}
              </div>
            )}
            <DungeonCanvas
            observation={observation}
            sceneKey={`run-${runSeq}-f${observation.currentFloor}`}
            transitionSeq={transitionSeq}
            lastEvents={lastEvents}
            isAutoStepping={isAutoStepping}
            reducedMotion={reducedMotion}
            previewPath={previewPath}
            hoverTile={hoverTile}
            targetCursor={
              mode.kind === 'target' || mode.kind === 'examine'
                ? mode.cursor
                : null
            }
            targetRange={
              mode.kind === 'target' && activeTargetingSkill
                ? activeTargetingSkill.range
                : null
            }
            aoePreviewTiles={aoePreviewTiles}
            targetValid={
              mode.kind === 'examine' ? true : (targetValidation?.valid ?? false)
            }
            cameraFocusTile={
              mode.kind === 'examine' || mode.kind === 'target'
                ? mode.cursor
                : null
            }
            animationSpeed={animationSpeed}
            onTileClick={handleTileClick}
            onTileHover={setHoverTile}
            onCameraChange={setCameraBounds}
            onPresentationComplete={handlePresentationComplete}
          />
          </div>
          <div className="viewport-footer">
            <span className="hover-desc">
              {localText(hoverInfo) ?? tr('타일 위에 마우스를 올리거나 [x]로 관찰하세요.')}
            </span>
            <div className="context-actions">
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={handleAutoExplore}
              >
                {tr('탐색 (O)')}
              </button>
              <button
                type="button"
                disabled={
                  observation.status !== 'playing' ||
                  observation.visibleEnemies.length > 0 ||
                  observation.player.hp >= observation.player.maxHp
                }
                onClick={handleRest}
              >
                {tr('휴식 (R)')}
              </button>
              <button
                type="button"
                disabled={
                  observation.status !== 'playing' ||
                  (observation.itemsHere.length === 0 && !observation.relicHere)
                }
                className={
                  observation.itemsHere.length > 0 || observation.relicHere
                    ? 'highlight-btn'
                    : ''
                }
                onClick={/** 발밑 아이템이나 유물을 줍도록 요청한다. */ () => dispatchAction({ type: 'pickup' })}
              >
                {observation.relicHere ? tr('유물 (G)') : tr('줍기 (G)')}
              </button>
              {observation.encounterHere && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={/** 현 위치의 첫 선택지부터 조우를 검토하게 한다. */ () =>
                    transitionMode({
                      kind: 'encounter',
                      selectedChoiceId: observation.encounterChoicesHere[0]?.id,
                    })
                  }
                >
                  {tr('조우 (F)')}
                </button>
              )}
              {(observation.onStairs === 'down' ||
                observation.onStairs === 'exit') && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={/** 하강 또는 탈출 여부의 판정을 세션에 맡긴다. */ () => dispatchAction({ type: 'descend' })}
                >
                  {observation.onStairs === 'exit' ? tr('탈출 (>)') : tr('하강 (>)')}
                </button>
              )}
              {observation.shopHere && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={/** 이동 턴을 소비하지 않고 거래 목록을 연다. */ () => transitionMode({ kind: 'shop' })}
                >
                  {tr('상점 (F)')}
                </button>
              )}
              {observation.forgeHere && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={/** 제작 명령과 별개로 대장간 제안을 먼저 확인한다. */ () => transitionMode({ kind: 'forge' })}
                >
                  {tr('대장간 (F)')}
                </button>
              )}
              {observation.isHub && observation.visiblePortals.length > 0 && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={/** 공개된 첫 관문을 초기 선택값으로 관문창을 연다. */ () =>
                    transitionMode({
                      kind: 'portal',
                      selectedPortalId: observation.visiblePortals[0]?.id,
                    })
                  }
                >
                  {tr('관문 이동')}
                </button>
              )}
              {observation.pendingBossReward && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={/** 미수령 보스 보상의 후보를 다시 표시한다. */ () => transitionMode({ kind: 'boss_reward' })}
                >
                  {tr('보스 보상 선택')}
                </button>
              )}
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={/** 현재 위치에서 한 턴 대기를 요청한다. */ () => dispatchAction({ type: 'wait' })}
              >
                {tr('대기 (Space)')}
              </button>
            </div>
            <div className="anim-controls">
              <span>{tr('속도:')}</span>
              {(['normal', 'fast', 'instant'] as const).map(/** 선택한 연출 배속에 해당하는 버튼을 강조한다. */ (speed) => (
                <button
                  key={speed}
                  type="button"
                  className={animationSpeed === speed ? 'active' : ''}
                  onClick={/** 이후 렌더링에 쓸 재생 배속을 바꾼다. */ () => setAnimationSpeed(speed)}
                >
                  {speed === 'normal'
                    ? tr('보통')
                    : speed === 'fast'
                      ? tr('빠름')
                      : tr('끄기')}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="hud-panel">
          <div className="hud-card">
            <h2>
              {localText(observation.className)} Lv.{observation.player.level}
            </h2>
            <div className="stat-row">
              <span>{tr('체력 (HP)')}</span>
              <strong>
                {observation.player.hp} / {observation.player.maxHp}
              </strong>
            </div>
            <div className="hp-bar-track" aria-hidden="true">
              <div className="hp-bar-fill" style={{ width: `${hpPct}%` }} />
            </div>
            <div className="stat-row">
              <span>{tr('스태미나 / 마나')}</span>
              <strong>
                ST {observation.player.stamina}/{observation.player.maxStamina}{' '}
                · MP {observation.player.mana}/{observation.player.maxMana}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('위력(근/원/주) · 방어')}</span>
              <strong>
                {observation.effectiveMeleePower}/
                {observation.effectiveRangedPower}/
                {observation.effectiveSpellPower} · {observation.effectiveDefense}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('능력치(힘/민/지) · XP · 골드')}</span>
              <strong>
                {observation.stats.str}/{observation.stats.dex}/
                {observation.stats.int} · {observation.player.xp}/
                {observation.player.nextLevelXp} · {observation.gold}G
              </strong>
            </div>
            {observation.reforgeEnabled && (
              <div className="stat-row">
                <span>{tr('재련 조각')}</span>
                <strong>{observation.reforgeShards ?? 0}</strong>
              </div>
            )}
            {observation.player.statuses.length > 0 && (
              <div className="status-pills">
                {observation.player.statuses.map(/** 플레이어에게 적용된 상태를 정의의 표시 이름으로 보여 준다. */ (st) => (
                  <span key={st.statusId} className="status-pill">
                    {localText(contentPack.statuses.get(st.statusId)?.name ?? st.statusId)}{' '}
                    ({st.remainingTurns})
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="hud-card">
            <h2>{tr('미니맵 · 목표')}</h2>
            <Minimap observation={observation} cameraBounds={cameraBounds} />
            {observation.relicRequired && (
              <div className="stat-row" style={{ marginTop: 8 }}>
                <span>
                  {observation.relicCollected ? '☑' : '☐'} {localText(observation.relicName)}
                </span>
                <strong>{observation.relicCollected ? tr('회수 완료') : tr('미회수')}</strong>
              </div>
            )}
            <div className="stat-row">
              <span>{observation.status === 'victory' ? '☑' : '☐'} {tr('탈출 계단 생환')}</span>
              <strong>{observation.status === 'victory' ? tr('완료') : tr('진행 중')}</strong>
            </div>
          </div>

          <div className="hud-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <h2 style={{ margin: 0 }}>{tr('스킬 (1~4)')}</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                {observation.canShoot && (
                  <button
                    type="button"
                    className={
                      activeTargetingSkill?.id === SHOOT_TARGET_ID
                        ? 'highlight-btn'
                        : ''
                    }
                    style={{ padding: '2px 8px', fontSize: '0.75rem' }}
                    disabled={observation.status !== 'playing'}
                    onClick={activateShootMode}
                  >
                    {tr('[T] 사격 (')}{observation.shootRange})
                  </button>
                )}
                <button
                  type="button"
                  className={
                    observation.pendingSkillChoices.length > 0
                      ? 'highlight-btn'
                      : ''
                  }
                  style={{ padding: '2px 8px', fontSize: '0.75rem' }}
                  onClick={/** 자동 진행을 취소하고 학습과 교체를 위한 기술창을 연다. */ () => {
                    cancelAutoAction();
                    transitionMode({ kind: 'skills' });
                  }}
                >
                  {observation.pendingSkillChoices.length > 0
                    ? tr('학습 (+{0})', observation.pendingSkillChoices.length)
                    : tr('관리 (Shift+S)')}
                </button>
              </div>
            </div>
            <div className="skill-list">
              {observation.skills.map(/** 슬롯 순서대로 기술 버튼을 만들고 현재 조준하는 기술을 강조한다. */ (skill, idx) => (
                <button
                  key={skill.id}
                  type="button"
                  className={
                    activeTargetingSkill?.id === skill.id ? 'highlight-btn' : ''
                  }
                  disabled={!skill.usableNow}
                  title={localText(skill.description)}
                  onClick={/** 이 슬롯의 최신 관찰값을 사용해 즉시 사용과 조준을 구분한다. */ () => activateSkillSlot(skill)}
                >
                  <span>
                    [{idx + 1}] {localText(skill.name)}
                  </span>
                  <span className="muted">
                    {skill.cooldownRemaining > 0
                      ? tr('쿨 {0}턴', skill.cooldownRemaining)
                      : skill.staminaCost > 0
                        ? `ST ${skill.staminaCost}`
                        : `MP ${skill.manaCost}`}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="hud-card">
            <h2>{tr('시야 내 적 (')}{observation.visibleEnemies.length})</h2>
            {observation.visibleEnemies.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                {tr('현재 시야에 적이 없습니다.')}
              </p>
            ) : (
              <>
                <ul className="enemy-list">
                  {observation.visibleEnemies.slice(0, 4).map(
                    /** 시야 내 적 중 커서가 가리키는 적을 목록에서도 강조한다. */
                    (enemy) => {
                      const isTargeted =
                        mode.kind === 'target' &&
                        sameCoord(enemy.pos, mode.cursor);
                      return (
                        <li
                          key={enemy.id}
                          onClick={/** 조준 모드에서만 적 목록 클릭을 대상 확정으로 해석한다. */ () => {
                            if (mode.kind === 'target') {
                              confirmTargetAt(enemy.pos);
                            }
                          }}
                          style={{
                            cursor: mode.kind === 'target' ? 'crosshair' : 'default',
                            outline: isTargeted
                              ? '1px solid var(--accent)'
                              : undefined,
                            background: isTargeted
                              ? 'rgba(136, 192, 208, 0.16)'
                              : undefined,
                          }}
                        >
                        <span>
                          {isTargeted ? '▶ ' : ''}
                          {localText(enemy.name)}
                        </span>
                        <span>
                          HP {enemy.hp}/{enemy.maxHp}
                        </span>
                      </li>
                      );
                    })}
                </ul>
                {observation.visibleEnemies.length > 4 && (
                  <div className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                    +{observation.visibleEnemies.length - 4}{tr('명 더 있음 ([x]로 확인)')}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="hud-card quick-panel-row">
            <button
              type="button"
              onClick={/** 표시 순서의 첫 물품을 선택한 상태로 가방을 연다. */ () =>
                transitionMode({
                  kind: 'inventory',
                  selectedItemId: getInventoryDisplayItems(observation.player.inventory)[0]?.id,
                })
              }
            >
              {tr('[I] 가방 (')}{observation.player.inventory.length}/
              {observation.unlimitedInventory ? '∞' : 12})
            </button>
            <button
              type="button"
              onClick={/** 캐릭터의 현재 능력치와 상태를 확인한다. */ () => transitionMode({ kind: 'character' })}
            >
              {tr('[V] 상세')}
            </button>
            <button
              type="button"
              onClick={/** 플레이어 위치에 초기 커서를 두고 전체 지도를 연다. */ () =>
                transitionMode({
                  kind: 'level_map',
                  cursor: observation.player.pos,
                })
              }
            >
              {tr('[X] 지도')}
            </button>
          </div>
        </aside>
      </main>

      {mode.kind === 'inventory' && (
        <InventoryModal
          observation={observation}
          selectedItemId={mode.selectedItemId}
          salvageConfirmationItemId={salvageConfirmationItemId}
          onSelectItem={/** 가방의 선택 ID를 바꾸고 같은 물품의 분해 확인만 유지한다. */ (itemId) =>
            transitionMode({ kind: 'inventory', selectedItemId: itemId })
          }
          onUseOrEquip={/** 소모품은 사용하고 나머지는 장착하는 명령으로 분기한다. */ (item) =>
            dispatchAction(
              item.kind === 'consumable'
                ? { type: 'use_item', itemId: item.id }
                : { type: 'equip_item', itemId: item.id },
            )
          }
          onDrop={/** 가방 행이 가리키는 개체 ID로 버리기를 요청한다. */ (item) =>
            dispatchAction({ type: 'drop_item', itemId: item.id })
          }
          onSalvage={requestSalvage}
          onClose={/** 가방을 닫고 미확정 분해 선택을 지운다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'forge' && (
        <ForgeModal
          observation={observation}
          onCraft={/** 현재 대장간 ID와 후보를 함께 제출하고 제작 성공 시에만 창을 닫는다. */ (tier: ForgeTier, itemId) => {
            const forge = observation.forgeHere;
            if (!forge) return;
            const result = sessionRef.current.act({
              type: 'craft_forge_item',
              forgeId: forge.id,
              tier,
              itemId,
            });
            setObservation(result.observation);
            setStatusMessage(
              result.ok ? tr('대장간에서 장비를 제작했습니다 (0턴).') : localText(result.message),
            );
            if (result.ok) transitionMode({ kind: 'play' });
          }}
          onClose={/** 대장간을 떠날 때 제작 횟수를 소비하지 않는다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'encounter' && (
        <EncounterModal
          observation={observation}
          selectedChoiceId={mode.selectedChoiceId}
          onSelectChoice={/** 결과를 적용하기 전 조우창의 강조 행을 바꾼다. */ (choiceId) =>
            transitionMode({ kind: 'encounter', selectedChoiceId: choiceId })
          }
          onConfirmChoice={confirmEncounter}
          onClose={/** 조우를 해결하지 않고 플레이로 돌아간다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'portal' && (
        <PortalModal
          observation={observation}
          selectedPortalId={mode.selectedPortalId}
          onSelectPortal={/** 관문을 통과하지 않고 목록의 선택 ID만 바꾼다. */ (portalId) =>
            transitionMode({ kind: 'portal', selectedPortalId: portalId })
          }
          onConfirmPortal={/** 선택한 관문의 편도 이동까지 확인했다는 의사를 명령에 담는다. */ (portalId) =>
            dispatchAction({
              type: 'travel_portal',
              portalId,
              confirmOneWay: true,
            })
          }
          onClose={/** 관문 이동을 보류하고 플레이 입력을 복원한다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'character' && (
        <CharacterModal
          observation={observation}
          contentPack={contentPack}
          onClose={/** 캐릭터 정보를 닫고 던전으로 돌아간다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'skills' && (
        <SkillModal
          observation={observation}
          onLearnSkill={/** 기술 학습 결과를 턴 소비 없이 기술창에 반영하고 실패 이유를 알린다. */ (skillId) => {
            const res = sessionRef.current.act({ type: 'learn_skill', skillId });
            setObservation(res.observation);
            setStatusMessage(
              res.ok
                ? tr('스킬을 학습했습니다 (0턴).')
                : localText(res.message),
            );
          }}
          onEquipSkill={/** 장착 위치는 0부터 세어 전송하고 성공 안내는 1부터 표시한다. */ (skillId, slotIndex) => {
            const res = sessionRef.current.act({
              type: 'equip_skill',
              skillId,
              slotIndex,
            });
            setObservation(res.observation);
            setStatusMessage(
              res.ok
                ? tr('슬롯 {0}에 스킬을 장착했습니다 (0턴).', slotIndex + 1)
                : localText(res.message),
            );
          }}
          onClose={/** 기술 관리가 끝나면 일반 조작으로 전환한다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'shop' && (
        <ShopModal
          observation={observation}
          onBuyItem={/** 구매 결과와 갱신된 재고를 상점창을 유지한 채 반영한다. */ (itemId) => {
            const res = sessionRef.current.act({ type: 'buy_item', itemId });
            setObservation(res.observation);
            setStatusMessage(
              res.ok ? tr('아이템을 구매했습니다 (0턴).') : localText(res.message),
            );
          }}
          onSellItem={/** 판매 결과와 최신 가방 상태를 상점창에 반영한다. */ (itemId) => {
            const res = sessionRef.current.act({ type: 'sell_item', itemId });
            setObservation(res.observation);
            setStatusMessage(
              res.ok ? tr('아이템을 판매했습니다 (0턴).') : localText(res.message),
            );
          }}
          onClose={/** 거래 목록을 닫고 플레이 입력을 복원한다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'boss_reward' && (
        <BossRewardModal
          observation={observation}
          onClaimReward={/** 고유 장비를 받았을 때만 보상창을 닫고 실패하면 다시 선택하게 한다. */ (itemId) => {
            const res = sessionRef.current.act({
              type: 'claim_boss_reward',
              itemId,
            });
            setObservation(res.observation);
            if (res.ok) {
              transitionMode({ kind: 'play' });
              setStatusMessage(tr('보스 고유 보상을 획득했습니다 (0턴).'));
            } else {
              setStatusMessage(localText(res.message));
            }
          }}
          onClaimShards={/** 대체 조각 수령이 성공해야 보상창을 닫는다. */ () => {
            const result = sessionRef.current.act({
              type: 'claim_boss_reward_shards',
            });
            setObservation(result.observation);
            if (result.ok) {
              transitionMode({ kind: 'play' });
              setStatusMessage(tr('장비 대신 재련 조각을 받았습니다 (0턴).'));
            } else {
              setStatusMessage(localText(result.message));
            }
          }}
          onClose={/** 보상을 수령하지 않고 선택창만 닫는다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'message_history' && (
        <MessageHistoryModal
          messages={logMessages}
          onClose={/** 메시지를 지우지 않고 전체 이력 보기만 종료한다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'menu' && (
        <GameMenuModal
          observation={observation}
          classList={classList}
          scenarioList={scenarioList}
          selectedClassId={selectedClassId}
          selectedScenarioId={selectedScenarioId}
          seedInput={seedInput}
          animationSpeed={animationSpeed}
          muted={muted}
          unlimitedInventory={unlimitedInventory}
          onChangeClassId={setSelectedClassId}
          onChangeScenarioId={setSelectedScenarioId}
          onChangeSeedInput={setSeedInput}
          onStartNewRun={/** 메뉴에서 확정한 시드를 새 탐험의 시작값으로 사용한다. */ (nextSeed) => handleNewRun(nextSeed)}
          onSave={handleSave}
          onLoad={handleLoad}
          onOpenHistory={/** 자동 진행을 끊고 현재 탐험을 기준으로 순위 목록을 연다. */ () => {
            cancelAutoAction();
            transitionMode({
              kind: 'run_history',
              selectedRunId: observation.runId,
              showDetail: false,
            });
          }}
          onAbandonRun={handleAbandonRun}
          onChangeAnimationSpeed={setAnimationSpeed}
          onToggleMute={toggleMute}
          onToggleUnlimitedInventory={/** 가방 한도 변경을 세션 규칙에 반영하고 현재 한도를 안내한다. */ () => {
            const next = !unlimitedInventory;
            setUnlimitedInventory(next);
            const res = sessionRef.current.act({
              type: 'set_rules',
              unlimitedInventory: next,
            });
            setObservation(res.observation);
            setStatusMessage(
              next
                ? tr('무제한 인벤토리를 활성화했습니다 (0턴).')
                : tr('무제한 인벤토리를 비활성화했습니다 (기본 12칸, 0턴).'),
            );
          }}
          onClose={/** 메뉴를 닫아 던전 입력을 다시 허용한다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'run_history' && (
        <RunHistoryModal
          reading={reading}
          observation={observation}
          historyStore={historyStore}
          historyError={historyError}
          view={historyView}
          onSelectRankingGroup={/** 비교할 규칙 그룹을 바꾸면서 이전 기록의 상세 선택을 초기화한다. */ (rankingGroup) =>
            transitionMode({ kind: 'run_history', rankingGroup })
          }
          selectedRunId={mode.selectedRunId}
          showDetail={Boolean(mode.showDetail)}
          onSelectRunId={/** 현재 비교 그룹을 유지하며 조회할 실행 ID만 바꾼다. */ (runId) =>
            transitionMode({ ...mode, selectedRunId: runId })
          }
          onToggleDetail={/** 선택 기록을 유지하며 상세 보기 여부만 전환한다. */ (show) =>
            transitionMode({ ...mode, showDetail: show })
          }
          onStartNewRun={/** 기록창에서 확인한 새 탐험을 현재 시드 입력값으로 시작한다. */ () => handleNewRun(seedInput)}
          onClearHistory={handleClearHistory}
          onClose={/** 순위 및 상세 기록을 닫고 플레이 화면으로 돌아간다. */ () => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'level_map' && (
        <LevelMapModal
          observation={observation}
          cursor={mode.cursor}
          onSelectCursor={/** 자동 이동 전에 전체 지도의 목적지 커서만 옮긴다. */ (coord) =>
            transitionMode({ kind: 'level_map', cursor: coord })
          }
          onConfirmTravel={/** 전체 지도를 닫고 지정한 칸으로 최대 60단계의 자동 이동을 요청한다. */ (coord) => {
            transitionMode({ kind: 'play' });
            startAutoAction({ kind: 'step_towards', target: coord, maxSteps: 60 });
          }}
          onClose={/** 목적지를 확정하지 않으면 턴을 쓰지 않고 지도만 닫는다. */ () => {
            transitionMode({ kind: 'play' });
            setStatusMessage(tr('전체 지도를 닫았습니다 (0턴).'));
          }}
        />
      )}

      {mode.kind === 'help' && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
          onClick={/** 도움말 배경을 누르면 열기 직전 모드로 돌아간다. */ () => transitionMode(mode.returnMode)}
        >
          <div className="modal-card" onClick={/** 도움말 본문 조작이 배경 닫기로 전해지지 않게 한다. */ (e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="help-modal-title">
                {mode.returnMode.kind === 'target'
                  ? tr('타겟팅 모드 도움말')
                  : mode.returnMode.kind === 'examine'
                    ? tr('관찰 모드 도움말')
                    : mode.returnMode.kind === 'level_map'
                      ? tr('전체 지도 도움말')
                      : mode.returnMode.kind === 'inventory'
                        ? tr('가방 도움말')
                        : mode.returnMode.kind === 'encounter'
                          ? tr('조우 도움말')
                          : mode.returnMode.kind === 'forge'
                            ? tr('대장간 도움말')
                          : tr('굴마실 플레이 가이드')}
              </h2>
              <button
                ref={closeHelpBtnRef}
                type="button"
                onClick={/** 닫기 버튼으로 조준 등 도움말 진입 전의 상태를 복원한다. */ () => transitionMode(mode.returnMode)}
              >
                {tr('닫기 (Esc)')}
              </button>
            </div>
            <ul className="help-modal-list">
              {(mode.returnMode.kind === 'target'
                ? TARGET_MODE_HINTS
                : mode.returnMode.kind === 'examine'
                  ? EXAMINE_MODE_HINTS
                  : mode.returnMode.kind === 'level_map'
                    ? LEVEL_MAP_MODE_HINTS
                    : mode.returnMode.kind === 'inventory'
                      ? INVENTORY_MODE_HINTS
                      : mode.returnMode.kind === 'encounter'
                        ? ENCOUNTER_MODE_HINTS
                        : mode.returnMode.kind === 'forge'
                          ? FORGE_MODE_HINTS
                        : PLAY_MODE_HINTS
              ).map(/** 현재 모드에 적용되는 키와 동작을 한 쌍씩 보여 준다. */ (hint) => (
                <li key={hint.keys}>
                  <code>{localText(hint.keys)}</code> — {localText(hint.label)}
                </li>
              ))}
              <li>
                <strong>{tr('목표:')}</strong> {observation.relicRequired
                  ? tr('지하 깊은 곳의 목표 유물(노란 다이아몬드)을 회수한 뒤 탈출 계단(&gt;)으로 생환하세요.')
                  : message(inEnglish ? 'en' : 'ko', '관문을 지키는 보스를 쓰러뜨리고 탈출 계단으로 생환하세요.')}
              </li>
              <li>
                <strong>{tr('전술 팁:')}</strong> {tr('방패 밀치기 등으로 적을 화염/독/가시 함정에 밀어넣으면 큰 이점을 얻을 수 있습니다.')}
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
