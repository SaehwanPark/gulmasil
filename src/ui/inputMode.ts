import { tr } from '../i18n/presentation.ts';
import type { ObservedSkill, PlayerObservation } from '../application/session.ts';

type ObservedEnemy = PlayerObservation['visibleEnemies'][number];
import {
  chebyshevDistance,
  DIRECTION_DELTAS,
  sameCoord,
  skillAllowsEmptyTile,
  type Coord,
  type Direction,
  type GameAction,
} from '../engine/index.ts';

/**
 * UI 상호작용 모드를 명시적으로 표현하는 discriminated union.
 * 독립 boolean 조합 대신 단일 상태로 현재 입력 해석과 복귀 경로를 결정한다.
 */
export type InteractionMode =
  | { readonly kind: 'play' }
  | { readonly kind: 'target'; readonly skillId: string; readonly cursor: Coord }
  | { readonly kind: 'examine'; readonly cursor: Coord }
  | { readonly kind: 'level_map'; readonly cursor: Coord }
  | { readonly kind: 'inventory'; readonly selectedItemId?: string | undefined }
  | { readonly kind: 'encounter'; readonly selectedChoiceId?: string | undefined }
  | { readonly kind: 'portal'; readonly selectedPortalId?: string | undefined }
  | { readonly kind: 'character' }
  | { readonly kind: 'skills' }
  | { readonly kind: 'boss_reward' }
  | { readonly kind: 'shop' }
  | { readonly kind: 'forge' }
  | { readonly kind: 'message_history' }
  | { readonly kind: 'menu' }
  | {
      readonly kind: 'run_history';
      readonly rankingGroup?: string | undefined;
      readonly selectedRunId?: string | undefined;
      readonly showDetail?: boolean | undefined;
    }
  | { readonly kind: 'help'; readonly returnMode: InteractionMode };

export interface KeyInputEvent {
  readonly code: string;
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly repeat: boolean;
  readonly isComposing?: boolean;
  readonly isContentEditable?: boolean;
  readonly keyCode?: number;
  readonly targetTagName?: string | null;
}

export type UiIntent =
  | { readonly kind: 'none' }
  | { readonly kind: 'game_action'; readonly action: GameAction }
  | { readonly kind: 'auto_explore' }
  | { readonly kind: 'rest' }
  | { readonly kind: 'activate_skill'; readonly slotIndex: number }
  | { readonly kind: 'open_shoot' }
  | { readonly kind: 'move_cursor'; readonly dir: Direction }
  | { readonly kind: 'cycle_target'; readonly delta: 1 | -1 }
  | { readonly kind: 'confirm_target' }
  | { readonly kind: 'cancel' }
  | { readonly kind: 'open_help' }
  | { readonly kind: 'close_help' }
  | { readonly kind: 'open_examine' }
  | { readonly kind: 'open_level_map' }
  | { readonly kind: 'cycle_examine'; readonly delta: 1 | -1 }
  | { readonly kind: 'confirm_level_map' }
  | { readonly kind: 'open_inventory' }
  | { readonly kind: 'open_encounter' }
  | { readonly kind: 'open_character' }
  | { readonly kind: 'open_skills' }
  | { readonly kind: 'open_message_history' }
  | { readonly kind: 'open_menu' }
  | { readonly kind: 'open_run_history' }
  | { readonly kind: 'modal_nav'; readonly delta: 1 | -1 }
  | { readonly kind: 'modal_select_index'; readonly index: number }
  | { readonly kind: 'modal_confirm_index'; readonly index: number }
  | { readonly kind: 'modal_confirm' }
  | { readonly kind: 'modal_drop' }
  | { readonly kind: 'modal_salvage' };

export interface TargetCandidate {
  readonly enemy: ObservedEnemy;
  readonly distance: number;
}

export const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: 'n',
  KeyW: 'n',
  KeyK: 'n',
  Numpad8: 'n',
  ArrowDown: 's',
  KeyS: 's',
  KeyJ: 's',
  Numpad2: 's',
  ArrowLeft: 'w',
  KeyA: 'w',
  KeyH: 'w',
  Numpad4: 'w',
  ArrowRight: 'e',
  KeyD: 'e',
  KeyL: 'e',
  Numpad6: 'e',
  KeyQ: 'nw',
  KeyY: 'nw',
  Numpad7: 'nw',
  KeyE: 'ne',
  KeyU: 'ne',
  Numpad9: 'ne',
  KeyZ: 'sw',
  KeyB: 'sw',
  Numpad1: 'sw',
  KeyC: 'se',
  KeyN: 'se',
  Numpad3: 'se',
};

export interface CommandHint {
  readonly keys: string;
  readonly label: string;
}

export const PLAY_MODE_HINTS: readonly CommandHint[] = [
  { keys: tr('방향키 / WASD / Vi'), label: tr('이동·근접 공격') },
  { keys: '1~4', label: tr('스킬 사용') },
  { keys: 'T', label: tr('기본 사격 (활)') },
  { keys: 'O / R / G', label: tr('자동 탐색 / 휴식 / 줍기') },
  { keys: 'I / V / F / M', label: tr('가방 / 상세 / 상호작용 / 메뉴') },
  { keys: 'x / Shift+X', label: tr('관찰 / 전체 지도 (0턴)') },
  { keys: 'Space / .', label: tr('1턴 대기') },
  { keys: 'Enter / > / <', label: tr('계단 이동·탈출') },
  { keys: 'Esc', label: tr('자동 행동 취소') },
  { keys: '?', label: tr('도움말') },
];

export const INVENTORY_MODE_HINTS: readonly CommandHint[] = [
  { keys: tr('방향키 / a~l'), label: tr('아이템 선택 (0턴)') },
  { keys: 'Enter', label: tr('사용 / 장착') },
  { keys: 'Delete / Backspace', label: tr('버리기') },
  { keys: 'S', label: tr('분해 (재련 조각)') },
  { keys: 'Esc / I', label: tr('가방 닫기 (0턴)') },
];

export const FORGE_MODE_HINTS: readonly CommandHint[] = [
  { keys: 'Tab / Shift+Tab', label: tr('제작 후보 이동') },
  { keys: 'Enter / Space', label: tr('선택한 장비 제작 (0턴)') },
  { keys: 'Esc / F', label: tr('대장간 닫기 (0턴)') },
];

export const ENCOUNTER_MODE_HINTS: readonly CommandHint[] = [
  { keys: tr('방향키 + Enter'), label: tr('선택지 고르고 확정') },
  { keys: '1~9', label: tr('선택지 즉시 확정') },
  { keys: 'Esc / F', label: tr('조우 닫기 (0턴)') },
];

export const EXAMINE_MODE_HINTS: readonly CommandHint[] = [
  { keys: tr('방향키 / WASD'), label: tr('관찰 커서 이동 (0턴)') },
  { keys: 'Tab / Shift+Tab', label: tr('시야 내 대상 순환') },
  { keys: 'Esc', label: tr('플레이어로 복귀 (0턴)') },
  { keys: '?', label: tr('도움말') },
];

export const LEVEL_MAP_MODE_HINTS: readonly CommandHint[] = [
  { keys: tr('방향키 / WASD'), label: tr('지도 커서 이동 (0턴)') },
  { keys: tr('Enter / 이동 버튼'), label: tr('선택한 위치로 안전 이동') },
  { keys: 'Esc', label: tr('이동 없이 닫기 (0턴)') },
  { keys: '?', label: tr('도움말') },
];

export const TARGET_MODE_HINTS: readonly CommandHint[] = [
  { keys: tr('방향키 / WASD'), label: tr('커서 이동 (0턴)') },
  { keys: 'Tab / Shift+Tab', label: tr('유효 대상 순환') },
  { keys: tr('Enter / 클릭'), label: tr('스킬 시전 확정') },
  { keys: 'Esc', label: tr('타겟팅 취소 (0턴)') },
  { keys: '?', label: tr('도움말') },
];

/** 폼의 문자 입력과 항목 선택에 게임 키를 적용하지 않도록 구별한다. */
function isTextInputTag(tagName: string | null | undefined): boolean {
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';
}

/** 브라우저 자체 선택 동작을 갖는 버튼·링크·펼침 제목을 구분한다. */
function isNativeInteractiveTag(tagName: string | null | undefined): boolean {
  return tagName === 'BUTTON' || tagName === 'A' || tagName === 'SUMMARY';
}

/**
 * IME 조합, 브라우저/OS 단축키(Ctrl/Meta/Alt), 텍스트·contenteditable 입력을 필터링한다.
 */
export function shouldIgnoreKeyEvent(event: KeyInputEvent): boolean {
  if (event.isComposing || event.keyCode === 229) return true;
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  if (event.isContentEditable) return true;
  if (isTextInputTag(event.targetTagName)) return true;
  return false;
}

/**
 * 현재 InteractionMode에 따라 키보드 이벤트를 순수 UI/게임 의도로 변환한다.
 * repeat 키 입력은 이동 및 커서 이동에만 허용한다.
 */
export function resolveKeyIntent(
  mode: InteractionMode,
  event: KeyInputEvent,
): UiIntent {
  if (shouldIgnoreKeyEvent(event)) {
    return { kind: 'none' };
  }

  const nativeControlFocused = isNativeInteractiveTag(event.targetTagName);

  if (mode.kind === 'help') {
    if (!event.repeat && (event.code === 'Escape' || event.key === '?')) {
      return { kind: 'close_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'target') {
    if (!event.repeat && event.code === 'Escape') {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    if (!event.repeat && event.code === 'Tab') {
      return { kind: 'cycle_target', delta: event.shiftKey ? -1 : 1 };
    }
    const dir = KEY_TO_DIRECTION[event.code];
    if (dir) {
      return { kind: 'move_cursor', dir };
    }
    if (!event.repeat && event.code === 'Enter') {
      // The active targeting mode owns Enter; stale HUD focus must not activate its button.
      return { kind: 'confirm_target' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'examine') {
    if (!event.repeat && event.code === 'Escape') {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    if (!event.repeat && event.code === 'Tab') {
      return { kind: 'cycle_examine', delta: event.shiftKey ? -1 : 1 };
    }
    const dir = KEY_TO_DIRECTION[event.code];
    if (dir) {
      return { kind: 'move_cursor', dir };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'level_map') {
    if (!event.repeat && event.code === 'Escape') {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    const dir = KEY_TO_DIRECTION[event.code];
    if (dir) {
      return { kind: 'move_cursor', dir };
    }
    if (!event.repeat && event.code === 'Enter' && !nativeControlFocused) {
      return { kind: 'confirm_level_map' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'inventory') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyI')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    if (event.code === 'ArrowUp' || event.code === 'KeyK') {
      return { kind: 'modal_nav', delta: -1 };
    }
    if (event.code === 'ArrowDown' || event.code === 'KeyJ') {
      return { kind: 'modal_nav', delta: 1 };
    }
    if (!event.repeat && /^Key[A-L]$/.test(event.code)) {
      const idx = event.code.charCodeAt(3) - 65;
      return { kind: 'modal_select_index', index: idx };
    }
    if (!event.repeat && event.code === 'Enter' && !nativeControlFocused) {
      return { kind: 'modal_confirm' };
    }
    if (!event.repeat && (event.code === 'Delete' || event.code === 'Backspace')) {
      return { kind: 'modal_drop' };
    }
    if (!event.repeat && event.code === 'KeyS') {
      return { kind: 'modal_salvage' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'forge') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyF')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') return { kind: 'open_help' };
    // Keep Tab and Enter native so keyboard focus activates the visible craft buttons.
    return { kind: 'none' };
  }

  if (mode.kind === 'encounter') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyF')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    if (event.code === 'ArrowUp' || event.code === 'KeyK') {
      return { kind: 'modal_nav', delta: -1 };
    }
    if (event.code === 'ArrowDown' || event.code === 'KeyJ') {
      return { kind: 'modal_nav', delta: 1 };
    }
    if (!event.repeat && /^(Digit|Numpad)[1-9]$/.test(event.code)) {
      const idx = Number(event.code.slice(-1)) - 1;
      return { kind: 'modal_confirm_index', index: idx };
    }
    if (!event.repeat && event.code === 'Enter' && !nativeControlFocused) {
      return { kind: 'modal_confirm' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'portal') {
    if (!event.repeat && event.code === 'Escape') {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    if (event.code === 'ArrowUp' || event.code === 'KeyK') {
      return { kind: 'modal_nav', delta: -1 };
    }
    if (event.code === 'ArrowDown' || event.code === 'KeyJ') {
      return { kind: 'modal_nav', delta: 1 };
    }
    if (!event.repeat && /^(Digit|Numpad)[1-9]$/.test(event.code)) {
      const idx = Number(event.code.slice(-1)) - 1;
      return { kind: 'modal_confirm_index', index: idx };
    }
    if (!event.repeat && event.code === 'Enter' && !nativeControlFocused) {
      return { kind: 'modal_confirm' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'character') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyV')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'skills') {
    if (
      !event.repeat &&
      (event.code === 'Escape' || (event.code === 'KeyS' && event.shiftKey))
    ) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'boss_reward') {
    if (!event.repeat && event.code === 'Escape') {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'shop') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyF')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'message_history') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyP')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'menu') {
    if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyM')) {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    return { kind: 'none' };
  }

  if (mode.kind === 'run_history') {
    if (!event.repeat && event.code === 'Escape') {
      return { kind: 'cancel' };
    }
    if (!event.repeat && event.key === '?') {
      return { kind: 'open_help' };
    }
    if (event.code === 'ArrowUp' || event.code === 'KeyK') {
      return { kind: 'modal_nav', delta: -1 };
    }
    if (event.code === 'ArrowDown' || event.code === 'KeyJ') {
      return { kind: 'modal_nav', delta: 1 };
    }
    if (!event.repeat && event.code === 'Enter' && !nativeControlFocused) {
      return { kind: 'modal_confirm' };
    }
    return { kind: 'none' };
  }

  // mode.kind === 'play'
  if (!event.repeat && event.code === 'Escape') {
    return { kind: 'cancel' };
  }
  if (!event.repeat && event.key === '?') {
    return { kind: 'open_help' };
  }
  if (
    !event.repeat &&
    (event.code === 'Digit1' ||
      event.code === 'Digit2' ||
      event.code === 'Digit3' ||
      event.code === 'Digit4')
  ) {
    const slotIndex = Number(event.code.replace('Digit', '')) - 1;
    return { kind: 'activate_skill', slotIndex };
  }

  if (!event.repeat && event.code === 'KeyH' && event.shiftKey) {
    return { kind: 'open_run_history' };
  }
  if (!event.repeat && event.code === 'KeyS' && event.shiftKey) {
    return { kind: 'open_skills' };
  }

  const dir = KEY_TO_DIRECTION[event.code];
  if (dir) {
    return { kind: 'game_action', action: { type: 'move', dir } };
  }

  if (
    !event.repeat &&
    (event.code === 'Period' ||
      event.code === 'Numpad5' ||
      (event.code === 'Space' && !nativeControlFocused))
  ) {
    return { kind: 'game_action', action: { type: 'wait' } };
  }

  if (!event.repeat && event.code === 'KeyO') {
    return { kind: 'auto_explore' };
  }
  if (!event.repeat && event.code === 'KeyR') {
    return { kind: 'rest' };
  }
  if (!event.repeat && event.code === 'KeyG') {
    return { kind: 'game_action', action: { type: 'pickup' } };
  }
  if (!event.repeat && event.code === 'KeyT') {
    return { kind: 'open_shoot' };
  }
  if (!event.repeat && event.code === 'KeyX') {
    return event.shiftKey ? { kind: 'open_level_map' } : { kind: 'open_examine' };
  }
  if (!event.repeat && event.code === 'KeyI') {
    return { kind: 'open_inventory' };
  }
  if (!event.repeat && event.code === 'KeyF') {
    return { kind: 'open_encounter' };
  }
  if (!event.repeat && event.code === 'KeyV') {
    return { kind: 'open_character' };
  }
  if (!event.repeat && event.code === 'KeyP') {
    return { kind: 'open_message_history' };
  }
  if (!event.repeat && event.code === 'KeyM') {
    return { kind: 'open_menu' };
  }
  if (!event.repeat && event.key === '<') {
    return { kind: 'game_action', action: { type: 'ascend' } };
  }
  if (
    !event.repeat &&
    (event.key === '>' || (event.code === 'Enter' && !nativeControlFocused))
  ) {
    return { kind: 'game_action', action: { type: 'descend' } };
  }

  return { kind: 'none' };
}

export const SHOOT_TARGET_ID = '__shoot__';

/** 사격 가능할 때만 기본 사격을 기술과 같은 대상 선택 형식으로 표현한다. */
export function createShootTargetSkill(
  obs: PlayerObservation,
): ObservedSkill | null {
  if (!obs.canShoot) return null;
  return {
    id: SHOOT_TARGET_ID,
    name: tr('기본 사격'),
    description: tr('활로 시야 내 적을 사격합니다 (0 STA, 1턴).'),
    target: 'ranged_enemy',
    range: obs.shootRange,
    staminaCost: 0,
    manaCost: 0,
    cooldownRemaining: 0,
    usableNow: true,
  };
}

/**
 * 현재 시야(FOV)와 사거리 내의 유효한 타겟 후보를 결정론적 순서(거리 → y → x → id)로 반환한다.
 * PlayerObservation.visibleEnemies만 사용하므로 숨은 정보를 노출하지 않는다.
 */
export function getValidTargetCandidates(
  obs: PlayerObservation,
  skill: ObservedSkill,
): TargetCandidate[] {
  const candidates: TargetCandidate[] = [];
  for (const enemy of obs.visibleEnemies) {
    const distance = chebyshevDistance(obs.player.pos, enemy.pos);
    if (distance > 0 && distance <= skill.range) {
      if (
        skill.id === SHOOT_TARGET_ID &&
        !obs.legalActions.some(
          /** 해당 적 위치로 실행 가능한 사격 명령이 있는지 확인한다. */
          (a) =>
            a.action.type === 'shoot' && sameCoord(a.action.target, enemy.pos),
        )
      ) {
        continue;
      }
      candidates.push({ enemy, distance });
    }
  }
  candidates.sort(/** 가까운 적부터 같은 거리에서는 행과 열 순서로 커서를 순환시킨다. */ (a, b) => {
    if (a.distance !== b.distance) return a.distance - b.distance;
    if (a.enemy.pos.y !== b.enemy.pos.y) return a.enemy.pos.y - b.enemy.pos.y;
    if (a.enemy.pos.x !== b.enemy.pos.x) return a.enemy.pos.x - b.enemy.pos.x;
    return a.enemy.id.localeCompare(b.enemy.id);
  });
  return candidates;
}

/**
 * 타겟팅 모드 진입 시 가장 가까운 유효 적을 기본 커서로 선택한다.
 */
export function getInitialTargetCursor(
  obs: PlayerObservation,
  skill: ObservedSkill,
): { readonly cursor: Coord; readonly hasValidTarget: boolean } {
  const candidates = getValidTargetCandidates(obs, skill);
  if (candidates.length > 0) {
    return { cursor: candidates[0]!.enemy.pos, hasValidTarget: true };
  }
  return { cursor: obs.player.pos, hasValidTarget: false };
}

/**
 * 유효한 타겟 후보 사이를 Tab/Shift+Tab으로 순환한다.
 */
export function cycleTargetCursor(
  obs: PlayerObservation,
  skill: ObservedSkill,
  currentCursor: Coord,
  delta: 1 | -1,
): Coord | null {
  const candidates = getValidTargetCandidates(obs, skill);
  if (candidates.length === 0) return null;
  const idx = candidates.findIndex(
    /** 현재 선택 좌표가 후보 갱신 뒤에도 있는지 찾는다. */
    (c) => sameCoord(c.enemy.pos, currentCursor));
  if (idx === -1) {
    return delta === 1
      ? candidates[0]!.enemy.pos
      : candidates[candidates.length - 1]!.enemy.pos;
  }
  const nextIdx = (idx + delta + candidates.length) % candidates.length;
  return candidates[nextIdx]!.enemy.pos;
}

/**
 * 커서를 맵 경계 내에서 1칸 이동한다.
 */
export function moveCursorInBounds(
  cursor: Coord,
  dir: Direction,
  mapWidth: number,
  mapHeight: number,
): Coord {
  const d = DIRECTION_DELTAS[dir];
  const nx = Math.max(0, Math.min(mapWidth - 1, cursor.x + d.x));
  const ny = Math.max(0, Math.min(mapHeight - 1, cursor.y + d.y));
  return { x: nx, y: ny };
}

/**
 * 알려진 관찰 정보 기준으로 타겟 위치의 사전 유효성을 검사한다.
 * 최종 판정은 항상 session/engine이 수행한다.
 */
export function validateTargetCursor(
  obs: PlayerObservation,
  skill: ObservedSkill,
  cursor: Coord,
):
  | { readonly valid: true; readonly enemyId: string }
  | { readonly valid: false; readonly reason: string } {
  if (!skill.usableNow) {
    return {
      valid: false,
      reason:
        skill.cooldownRemaining > 0
          ? tr('{0}은(는) {1}턴 후 사용 가능합니다.', skill.name, skill.cooldownRemaining)
          : tr('{0}을(를) 사용할 자원이 부족합니다.', skill.name),
    };
  }
  const dist = chebyshevDistance(obs.player.pos, cursor);
  if (dist === 0) {
    return { valid: false, reason: tr('자신이 아닌 대상을 선택하세요.') };
  }
  if (dist > skill.range) {
    return {
      valid: false,
      reason: tr('사거리 밖입니다 (현재 거리: {0}, 최대 사거리: {1}).', dist, skill.range),
    };
  }
  if (!obs.visible[cursor.y]?.[cursor.x]) {
    return { valid: false, reason: tr('시야 밖의 위치는 조준할 수 없습니다.') };
  }
  const tile = obs.tiles[cursor.y]?.[cursor.x];
  if (tile === 'wall' || tile === 'unknown') {
    return { valid: false, reason: tr('벽이나 미탐색 타일은 조준할 수 없습니다.') };
  }
  const enemy = obs.visibleEnemies.find(/** 커서 위치의 적이 여전히 공개되어 있는지 확인한다. */ (e) => sameCoord(e.pos, cursor));
  if (!enemy && !skillAllowsEmptyTile(skill)) {
    return { valid: false, reason: tr('선택한 타일에 적이 없습니다.') };
  }
  if (
    skill.id === SHOOT_TARGET_ID &&
    !obs.legalActions.some(
      /** 확정 직전에 커서 칸 사격이 허용되는지 다시 대조한다. */
      (a) => a.action.type === 'shoot' && sameCoord(a.action.target, cursor),
    )
  ) {
    return { valid: false, reason: tr('사선이 벽이나 앞선 적에 가로막혀 있습니다.') };
  }
  return { valid: true, enemyId: enemy?.id ?? 'ground' };
}

/**
 * 현재 시야(FOV) 내에서 관찰 가능한 주요 대상(적, 유물, 아이템, 조우, 계단, 위험 지형)의 좌표를 결정론적으로 반환한다.
 */
export function getExamineTargets(obs: PlayerObservation): Coord[] {
  const seen = new Set<string>();
  const coords: Coord[] = [];
  /** 여러 대상이 겹친 칸을 최초 한 번만 관찰 후보에 넣는다. */
  const pushCoord = (c: Coord) => {
    const key = `${c.x},${c.y}`;
    if (seen.has(key)) return;
    seen.add(key);
    coords.push(c);
  };

  for (const enemy of obs.visibleEnemies) {
    pushCoord(enemy.pos);
  }
  if (
    obs.visibleRelicPos &&
    obs.visible[obs.visibleRelicPos.y]?.[obs.visibleRelicPos.x]
  ) {
    pushCoord(obs.visibleRelicPos);
  }
  for (const item of obs.visibleGroundItems) {
    if (obs.visible[item.pos.y]?.[item.pos.x]) {
      pushCoord(item.pos);
    }
  }
  for (const enc of obs.visibleEncounters) {
    if (obs.visible[enc.pos.y]?.[enc.pos.x]) {
      pushCoord(enc.pos);
    }
  }
  for (let y = 0; y < obs.mapHeight; y += 1) {
    for (let x = 0; x < obs.mapWidth; x += 1) {
      if (!obs.visible[y]?.[x]) continue;
      const tile = obs.tiles[y]?.[x];
      if (
        tile === 'stairs_down' ||
        tile === 'stairs_up' ||
        tile === 'stairs_exit' ||
        tile === 'fire_trap' ||
        tile === 'poison_cloud' ||
        tile === 'spike_trap'
      ) {
        pushCoord({ x, y });
      }
    }
  }

  coords.sort(/** 체비쇼프 거리와 행·열 순서로 관찰 칸을 고정한다. */ (a, b) => {
    const da = chebyshevDistance(obs.player.pos, a);
    const db = chebyshevDistance(obs.player.pos, b);
    if (da !== db) return da - db;
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });

  return coords;
}

/**
 * 관찰 모드에서 Tab/Shift+Tab으로 시야 내 대상 좌표를 순환한다.
 */
export function cycleExamineCursor(
  obs: PlayerObservation,
  currentCursor: Coord,
  delta: 1 | -1,
): Coord | null {
  const targets = getExamineTargets(obs);
  if (targets.length === 0) return null;
  const idx = targets.findIndex(/** 현재 관찰 좌표를 앞뒤 순환의 기준으로 찾는다. */ (c) => sameCoord(c, currentCursor));
  if (idx === -1) {
    return delta === 1 ? targets[0]! : targets[targets.length - 1]!;
  }
  return targets[(idx + delta + targets.length) % targets.length]!;
}

/**
 * 마우스 호버와 x 관찰 모드에서 공유하는 플레이어 지식 기반 타일/대상 설명 함수.
 * 미탐색 타일은 미탐색으로만 표시하며, 시야 밖 타일은 기억된 지형/정보만 표시한다.
 */
export function describeTileAt(obs: PlayerObservation, coord: Coord): string {
  const tile = obs.tiles[coord.y]?.[coord.x];
  if (!tile || tile === 'unknown') {
    return tr('({0}, {1}) 미탐색 영역', coord.x, coord.y);
  }

  const isVisible = Boolean(obs.visible[coord.y]?.[coord.x]);
  const parts: string[] = [];

  if (sameCoord(coord, obs.player.pos)) {
    parts.push(tr('{0} (나) HP {1}/{2}', obs.className, obs.player.hp, obs.player.maxHp));
  }

  if (isVisible) {
    const enemy = obs.visibleEnemies.find(/** 시야 안의 해당 좌표에서 설명할 적을 찾는다. */ (e) => sameCoord(e.pos, coord));
    if (enemy) {
      parts.push(tr('{0} (HP {1}/{2}, 공격 {3})', enemy.name, enemy.hp, enemy.maxHp, enemy.attack));
    }
  }

  if (
    obs.visibleRelicPos &&
    sameCoord(obs.visibleRelicPos, coord)
  ) {
    parts.push(
      isVisible
        ? tr('목표 유물: {0}', obs.relicName)
        : tr('기억된 유물: {0}', obs.relicName),
    );
  }

  const items = obs.visibleGroundItems.filter(
    /** 선택한 칸에서 관찰했거나 기억한 바닥 물품을 모은다. */
    (i) => sameCoord(i.pos, coord));
  if (items.length > 0) {
    const names = items.map(/** 겹쳐 놓인 물품을 이름 목록으로 요약한다. */ (i) => i.item.name).join(', ');
    parts.push(isVisible ? tr('바닥 아이템: {0}', names) : tr('기억된 아이템: {0}', names));
  }

  const enc = obs.visibleEncounters.find(/** 커서 칸에서 관찰 가능한 조우만 설명에 넣는다. */ (e) => sameCoord(e.pos, coord));
  if (enc) {
    parts.push(isVisible ? tr('조우: {0}', enc.name) : tr('기억된 조우: {0}', enc.name));
  }

  if (tile === 'wall') parts.push(tr('던전 벽'));
  else if (tile === 'stairs_exit') parts.push(tr('탈출 계단 (Enter / >)'));
  else if (tile === 'stairs_down') parts.push(tr('아래층 계단 (Enter / >)'));
  else if (tile === 'stairs_up') parts.push(tr('위층 계단 (<)'));
  else if (tile === 'fire_trap') parts.push(tr('화염 함정 (밟으면 화염 피해)'));
  else if (tile === 'poison_cloud') parts.push(tr('독구름 (밟으면 중독 위험)'));
  else if (tile === 'spike_trap') parts.push(tr('가시 함정 (밟으면 관통 피해)'));
  else if (parts.length === 0) {
    parts.push(isVisible ? tr('던전 바닥') : tr('기억된 던전 바닥'));
  }

  return `${parts.join(' · ')}${isVisible ? '' : ' ' + tr('[시야 밖 기억]')}`;
}
