import { inEnglish, tr, label as localText } from '../i18n/presentation.ts';
import { supportsMode } from '../application/scenarioAccess.ts';
import { trapDialogTab } from './dialogFocus.ts';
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

function createBrowserRunId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `browser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App({ launch }: { launch: Launch }) {
  const contentPack = useMemo(() => getBrowserContentPack(), []);
  const classList = useMemo(
    () => [...contentPack.classes.values()],
    [contentPack],
  );
  const scenarioList = useMemo(
    () => [...contentPack.scenarios.values()].filter(sc => supportsMode(sc, 'classic')),
    [contentPack],
  );
  const [seedInput, setSeedInput] = useState(launch.seed);
  const [selectedClassId, setSelectedClassId] = useState(launch.classId);
  const [selectedScenarioId, setSelectedScenarioId] = useState(launch.scenarioId);
  const [unlimitedInventory, setUnlimitedInventory] = useState(false);
  const [session] = useState(() =>
    new GameSession(
      launch.seed,
      contentPack,
      undefined,
      launch.scenarioId,
      launch.classId,
      createBrowserRunId(),
      false,
    ),
  );
  const sessionRef = useRef(session);
  const [observation, setObservation] = useState<PlayerObservation>(() =>
    sessionRef.current.observe(),
  );
  const [historyStore, setHistoryStore] = useState<RunHistoryStore>(() => {
    const res = loadHistoryFromBrowser();
    return res.ok ? res.store : createEmptyHistoryStore();
  });
  const [historyError, setHistoryError] = useState<string | null>(() => {
    const res = loadHistoryFromBrowser();
    return res.ok ? null : localText(res.message);
  });
  const recordedRunIdsRef = useRef<Set<string>>(new Set());
  const [mode, setMode] = useState<InteractionMode>({ kind: 'play' });
  const historyGroup = mode.kind === 'run_history' ? mode.rankingGroup : undefined;
  const historyView = useMemo(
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
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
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
  const [muted, setMuted] = useState<boolean>(() => soundRef.current.isMuted());
  const closeHelpBtnRef = useRef<HTMLButtonElement | null>(null);
  const gameLayoutRef = useRef<HTMLElement | null>(null);
  const previousModeKindRef = useRef<InteractionMode['kind']>(mode.kind);
  const knownEntityKeysRef = useRef<Set<string>>(new Set());
  const nextLogIdRef = useRef(1);
  const [logMessages, setLogMessages] = useState<LogMessage[]>(() => [
    {
      id: 0,
      turn: 0,
      tone: 'system',
      text: tr('던전 탐색을 시작했습니다. 방향키/WASD로 이동하거나 [O] 자동 탐색을 누르세요.'),
    },
  ]);

  const appendLog = useCallback(
    (
      turn: number,
      entries: readonly { readonly tone: LogTone; readonly text: string }[],
    ) => {
      if (entries.length === 0) return;
      setLogMessages((prev) => {
        const added = entries.map((e) => {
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

  const transitionMode = useCallback((nextMode: InteractionMode) => {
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

  const activeTargetingSkill = useMemo(() => {
    if (mode.kind !== 'target') return null;
    if (mode.skillId === SHOOT_TARGET_ID) {
      return createShootTargetSkill(observation);
    }
    return observation.skills.find((s) => s.id === mode.skillId) ?? null;
  }, [mode, observation]);

  const targetValidation = useMemo(() => {
    if (mode.kind !== 'target' || !activeTargetingSkill) return null;
    return validateTargetCursor(observation, activeTargetingSkill, mode.cursor);
  }, [mode, activeTargetingSkill, observation]);

  const aoePreviewTiles = useMemo(() => {
    if (mode.kind !== 'target' || !activeTargetingSkill?.aoe) return [];
    const mapStub = {
      width: observation.mapWidth,
      height: observation.mapHeight,
      tiles: observation.tiles.map((row) =>
        row.map((t) => (t === 'unknown' ? 'wall' : t)),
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

  const toggleMute = useCallback(() => {
    const next = !soundRef.current.isMuted();
    soundRef.current.setMuted(next);
    setMuted(next);
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const helpOpen = mode.kind === 'help';

  useEffect(() => {
    if (helpOpen) {
      closeHelpBtnRef.current?.focus();
    }
  }, [helpOpen]);

  useEffect(() => {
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

  const cancelAutoAction = useCallback((message?: string) => {
    autoCursorRef.current = null;
    queuedActionRef.current = null;
    setIsAutoStepping(false);
    if (message) {
      setStatusMessage(message);
    }
  }, []);

  const executeSingleAction = useCallback((action: GameAction) => {
    const beforeObs = sessionRef.current.observe();
    const prevEnemyIds = new Set(beforeObs.visibleEnemies.map((e) => e.id));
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
      result.observation.visibleEnemies.some((e) => !prevEnemyIds.has(e.id));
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

  const advanceAutoAction = useCallback(() => {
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

  const requestSalvage = useCallback(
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

  const activateShootMode = useCallback(() => {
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

  const handleAutoExplore = useCallback(() => {
    startAutoAction({ kind: 'auto_explore', maxSteps: 80 });
  }, [startAutoAction]);

  const handleRest = useCallback(() => {
    startAutoAction({ kind: 'rest', maxSteps: 40 });
  }, [startAutoAction]);

  const handleSave = useCallback(() => {
    const ok = saveRunToBrowser(sessionRef.current.exportSave());
    setStatusMessage(
      ok
        ? tr('현재 진행 상태를 브라우저에 저장했습니다 (턴 {0}).', observation.turn)
        : tr('저장에 실패했습니다.'),
    );
  }, [observation.turn]);

  const handleLoad = useCallback(() => {
    const raw = loadRunFromBrowser();
    if (!raw) {
      setStatusMessage(tr('저장된 게임 데이터가 없습니다.'));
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
    setRunSeq((s) => s + 1);
    transitionMode({ kind: 'play' });
    setObservation(res.observation);
    setSeedInput(res.observation.seed);
    knownEntityKeysRef.current.clear();
    const loadMsg = tr('저장된 게임을 불러왔습니다 (지하 {0}층, 턴 {1}).', res.observation.currentFloor, res.observation.turn);
    setLogMessages([
      { id: nextLogIdRef.current++, turn: res.observation.turn, tone: 'system', text: loadMsg },
    ]);
    setStatusMessage(loadMsg);
  }, [cancelAutoAction]);

  const handleNewRun = useCallback(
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
      setRunSeq((s) => s + 1);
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

  const handleAbandonRun = useCallback(() => {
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

  const handleClearHistory = useCallback(() => {
    const res = clearHistoryInBrowser();
    if (!res.ok) {
      setHistoryError(localText(res.message));
      return;
    }
    setHistoryError(null);
    setHistoryStore(createEmptyHistoryStore());
    setStatusMessage(tr('탐험 기록을 초기화했습니다.'));
  }, []);

  useEffect(() => {
    if (observation.status === 'playing' || !observation.runSummary) return;
    if (recordedRunIdsRef.current.has(observation.runSummary.runId)) return;

    recordedRunIdsRef.current.add(observation.runSummary.runId);
    const terminalRecord = {
      ...observation.runSummary,
      endedAt: new Date().toISOString(),
    };
    setHistoryStore((prev) => {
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

  useEffect(() => {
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
              items.findIndex((i) => i.id === mode.selectedItemId),
            );
            const nextIdx =
              (curIdx + intent.delta + items.length) % items.length;
            transitionMode({ ...mode, selectedItemId: items[nextIdx]!.id });
          } else if (mode.kind === 'encounter') {
            const choices = observation.encounterChoicesHere;
            if (choices.length === 0) break;
            const curIdx = Math.max(
              0,
              choices.findIndex((c) => c.id === mode.selectedChoiceId),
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
              portals.findIndex((p) => p.id === mode.selectedPortalId),
            );
            const nextIdx =
              (curIdx + intent.delta + portals.length) % portals.length;
            transitionMode({ ...mode, selectedPortalId: portals[nextIdx]!.id });
          } else if (mode.kind === 'run_history') {
            const list = historyView.selectableRuns;
            if (list.length === 0) break;
            const curIdx = Math.max(
              0,
              list.findIndex((r) => r.runId === (mode.selectedRunId ?? historyView.currentSummary?.runId)),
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
              dispatchAction({ type: 'interact', choiceId: choice.id });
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
              items.find((i) => i.id === mode.selectedItemId) ?? items[0];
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
              choices.find((c) => c.id === mode.selectedChoiceId) ?? choices[0];
            if (choice) {
              dispatchAction({ type: 'interact', choiceId: choice.id });
            }
          } else if (mode.kind === 'portal') {
            const portals = observation.isHub
              ? observation.visiblePortals
              : observation.portalHere
                ? [observation.portalHere]
                : observation.visiblePortals;
            const portal =
              portals.find((p) => p.id === mode.selectedPortalId) ?? portals[0];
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
              items.find((i) => i.id === mode.selectedItemId) ?? items[0];
            if (item) {
              dispatchAction({ type: 'drop_item', itemId: item.id });
            }
          }
          break;
        case 'modal_salvage':
          if (mode.kind === 'inventory') {
            const items = getInventoryDisplayItems(observation.player.inventory);
            const item = items.find((entry) => entry.id === mode.selectedItemId) ?? items[0];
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
    return () => window.removeEventListener('keydown', onKeyDown);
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
    requestSalvage,
    historyView,
  ]);

  const previewPath = useMemo(() => {
    if (mode.kind !== 'play' || !hoverTile || observation.status !== 'playing') {
      return [];
    }
    const tile = observation.tiles[hoverTile.y]?.[hoverTile.x];
    if (!tile || tile === 'unknown' || tile === 'wall') return [];
    return findKnownPath(observation, hoverTile) ?? [];
  }, [hoverTile, observation, mode.kind]);

  const hoverInfo = useMemo(() => {
    if (mode.kind === 'examine') {
      return tr('관찰 ({0}, {1}): {2}', mode.cursor.x, mode.cursor.y, describeTileAt(observation, mode.cursor));
    }
    if (!hoverTile) return null;
    return describeTileAt(observation, hoverTile);
  }, [hoverTile, mode, observation]);

  const surroundingsSummary = useMemo(
    () => buildSurroundingsSummary(observation),
    [observation],
  );

  const recentLogLines = useMemo(() => logMessages.slice(-5), [logMessages]);

  const hpPct = Math.round(
    (observation.player.hp / observation.player.maxHp) * 100,
  );

  return (
    <div className="app-shell">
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
              : localText(observation.scenarioName)}
          </span>
        </div>
        <div className="top-actions">
          <button
            type="button"
            onClick={() => {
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
          {observation.turn === 0 && <a href={inEnglish ? '?lang=en' : '?lang=ko'}>{tr('시작 화면')}</a>}
          <button
            type="button"
            onClick={() => transitionMode({ kind: 'menu' })}
          >
            {tr('메뉴 (M)')}
          </button>
          <button
            type="button"
            onClick={() => transitionMode({ kind: 'help', returnMode: mode })}
          >
            {tr('도움말 (?)')}
          </button>
        </div>
      </header>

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
              {recentLogLines.map((m) => (
                <li key={m.id} className={`log-line tone-${m.tone}`}>
                  <span className="log-turn">[T{m.turn}]</span> {m.text}
                </li>
              ))}
            </ul>
            <div className="surroundings-row">
              <span className="surroundings-text">{localText(surroundingsSummary)}</span>
              <button
                type="button"
                onClick={() => transitionMode({ kind: 'message_history' })}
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
                onClick={() => dispatchAction({ type: 'pickup' })}
              >
                {observation.relicHere ? tr('유물 (G)') : tr('줍기 (G)')}
              </button>
              {observation.encounterHere && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={() =>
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
                  onClick={() => dispatchAction({ type: 'descend' })}
                >
                  {observation.onStairs === 'exit' ? tr('탈출 (>)') : tr('하강 (>)')}
                </button>
              )}
              {observation.shopHere && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={() => transitionMode({ kind: 'shop' })}
                >
                  {tr('상점 (F)')}
                </button>
              )}
              {observation.forgeHere && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={() => transitionMode({ kind: 'forge' })}
                >
                  {tr('대장간 (F)')}
                </button>
              )}
              {observation.isHub && observation.visiblePortals.length > 0 && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={() =>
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
                  onClick={() => transitionMode({ kind: 'boss_reward' })}
                >
                  {tr('보스 보상 선택')}
                </button>
              )}
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={() => dispatchAction({ type: 'wait' })}
              >
                {tr('대기 (Space)')}
              </button>
            </div>
            <div className="anim-controls">
              <span>{tr('속도:')}</span>
              {(['normal', 'fast', 'instant'] as const).map((speed) => (
                <button
                  key={speed}
                  type="button"
                  className={animationSpeed === speed ? 'active' : ''}
                  onClick={() => setAnimationSpeed(speed)}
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
                {observation.player.statuses.map((st) => (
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
                  onClick={() => {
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
              {observation.skills.map((skill, idx) => (
                <button
                  key={skill.id}
                  type="button"
                  className={
                    activeTargetingSkill?.id === skill.id ? 'highlight-btn' : ''
                  }
                  disabled={!skill.usableNow}
                  title={localText(skill.description)}
                  onClick={() => activateSkillSlot(skill)}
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
                  {observation.visibleEnemies.slice(0, 4).map((enemy) => {
                    const isTargeted =
                      mode.kind === 'target' &&
                      sameCoord(enemy.pos, mode.cursor);
                    return (
                      <li
                        key={enemy.id}
                        onClick={() => {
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
              onClick={() =>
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
              onClick={() => transitionMode({ kind: 'character' })}
            >
              {tr('[V] 상세')}
            </button>
            <button
              type="button"
              onClick={() =>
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
          onSelectItem={(itemId) =>
            transitionMode({ kind: 'inventory', selectedItemId: itemId })
          }
          onUseOrEquip={(item) =>
            dispatchAction(
              item.kind === 'consumable'
                ? { type: 'use_item', itemId: item.id }
                : { type: 'equip_item', itemId: item.id },
            )
          }
          onDrop={(item) =>
            dispatchAction({ type: 'drop_item', itemId: item.id })
          }
          onSalvage={requestSalvage}
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'forge' && (
        <ForgeModal
          observation={observation}
          onCraft={(tier: ForgeTier, itemId) => {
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
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'encounter' && (
        <EncounterModal
          observation={observation}
          selectedChoiceId={mode.selectedChoiceId}
          onSelectChoice={(choiceId) =>
            transitionMode({ kind: 'encounter', selectedChoiceId: choiceId })
          }
          onConfirmChoice={(choiceId) =>
            dispatchAction({ type: 'interact', choiceId })
          }
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'portal' && (
        <PortalModal
          observation={observation}
          selectedPortalId={mode.selectedPortalId}
          onSelectPortal={(portalId) =>
            transitionMode({ kind: 'portal', selectedPortalId: portalId })
          }
          onConfirmPortal={(portalId) =>
            dispatchAction({
              type: 'travel_portal',
              portalId,
              confirmOneWay: true,
            })
          }
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'character' && (
        <CharacterModal
          observation={observation}
          contentPack={contentPack}
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'skills' && (
        <SkillModal
          observation={observation}
          onLearnSkill={(skillId) => {
            const res = sessionRef.current.act({ type: 'learn_skill', skillId });
            setObservation(res.observation);
            setStatusMessage(
              res.ok
                ? tr('스킬을 학습했습니다 (0턴).')
                : localText(res.message),
            );
          }}
          onEquipSkill={(skillId, slotIndex) => {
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
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'shop' && (
        <ShopModal
          observation={observation}
          onBuyItem={(itemId) => {
            const res = sessionRef.current.act({ type: 'buy_item', itemId });
            setObservation(res.observation);
            setStatusMessage(
              res.ok ? tr('아이템을 구매했습니다 (0턴).') : localText(res.message),
            );
          }}
          onSellItem={(itemId) => {
            const res = sessionRef.current.act({ type: 'sell_item', itemId });
            setObservation(res.observation);
            setStatusMessage(
              res.ok ? tr('아이템을 판매했습니다 (0턴).') : localText(res.message),
            );
          }}
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'boss_reward' && (
        <BossRewardModal
          observation={observation}
          onClaimReward={(itemId) => {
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
          onClaimShards={() => {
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
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'message_history' && (
        <MessageHistoryModal
          messages={logMessages}
          onClose={() => transitionMode({ kind: 'play' })}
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
          onStartNewRun={(nextSeed) => handleNewRun(nextSeed)}
          onSave={handleSave}
          onLoad={handleLoad}
          onOpenHistory={() => {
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
          onToggleUnlimitedInventory={() => {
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
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'run_history' && (
        <RunHistoryModal
          observation={observation}
          historyStore={historyStore}
          historyError={historyError}
          view={historyView}
          onSelectRankingGroup={(rankingGroup) =>
            transitionMode({ kind: 'run_history', rankingGroup })
          }
          selectedRunId={mode.selectedRunId}
          showDetail={Boolean(mode.showDetail)}
          onSelectRunId={(runId) =>
            transitionMode({ ...mode, selectedRunId: runId })
          }
          onToggleDetail={(show) =>
            transitionMode({ ...mode, showDetail: show })
          }
          onStartNewRun={() => handleNewRun(seedInput)}
          onClearHistory={handleClearHistory}
          onClose={() => transitionMode({ kind: 'play' })}
        />
      )}

      {mode.kind === 'level_map' && (
        <LevelMapModal
          observation={observation}
          cursor={mode.cursor}
          onSelectCursor={(coord) =>
            transitionMode({ kind: 'level_map', cursor: coord })
          }
          onConfirmTravel={(coord) => {
            transitionMode({ kind: 'play' });
            startAutoAction({ kind: 'step_towards', target: coord, maxSteps: 60 });
          }}
          onClose={() => {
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
          onClick={() => transitionMode(mode.returnMode)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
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
                onClick={() => transitionMode(mode.returnMode)}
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
              ).map((hint) => (
                <li key={hint.keys}>
                  <code>{localText(hint.keys)}</code> — {localText(hint.label)}
                </li>
              ))}
              <li>
                <strong>{tr('목표:')}</strong> {tr('지하 깊은 곳의 목표 유물(노란 다이아몬드)을 회수한 뒤 탈출 계단(&gt;)으로 생환하세요.')}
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
