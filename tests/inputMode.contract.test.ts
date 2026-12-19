import { describe, expect, it } from 'vitest';
import { getBrowserContentPack } from '../src/content/browserPack.ts';
import { GameSession } from '../src/application/session.ts';
import {
  cycleTargetCursor,
  getInitialTargetCursor,
  getValidTargetCandidates,
  moveCursorInBounds,
  resolveKeyIntent,
  validateTargetCursor,
  type InteractionMode,
  type KeyInputEvent,
  type UiIntent,
} from '../src/ui/inputMode.ts';

/** 수정 키·반복·조합이 없는 본문 키 입력에 사례별 차이만 덮어쓴다. */
function makeKey(overrides: Partial<KeyInputEvent>): KeyInputEvent {
  return {
    code: '',
    key: '',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    isComposing: false,
    targetTagName: 'BODY',
    ...overrides,
  };
}

describe('UI 입력 모드 및 타겟팅 계약 (#23)', /** 모드별 키 해석과 표적 순환·커서 경계를 함께 검증한다. */ () => {
  it.each<{
    name: string;
    mode: InteractionMode;
    event: Partial<KeyInputEvent>;
    expectedKind: string;
  }>([
    {
      name: 'play 모드에서 방향키는 이동',
      mode: { kind: 'play' },
      event: { code: 'ArrowRight', key: 'ArrowRight' },
      expectedKind: 'game_action',
    },
    {
      name: 'target 모드에서 방향키는 이동이 아니라 커서 이동',
      mode: { kind: 'target', skillId: 'fireball', cursor: { x: 5, y: 5 } },
      event: { code: 'ArrowRight', key: 'ArrowRight' },
      expectedKind: 'move_cursor',
    },
    {
      name: 'target 모드에서 Tab은 대상 순환',
      mode: { kind: 'target', skillId: 'fireball', cursor: { x: 5, y: 5 } },
      event: { code: 'Tab', key: 'Tab' },
      expectedKind: 'cycle_target',
    },
    {
      name: 'target 모드에서 Enter는 시전 확정',
      mode: { kind: 'target', skillId: 'fireball', cursor: { x: 5, y: 5 } },
      event: { code: 'Enter', key: 'Enter' },
      expectedKind: 'confirm_target',
    },
    {
      name: 'target 모드에서는 이전 HUD 버튼 포커스보다 Enter 확정이 우선',
      mode: { kind: 'target', skillId: 'fireball', cursor: { x: 5, y: 5 } },
      event: { code: 'Enter', key: 'Enter', targetTagName: 'BUTTON' },
      expectedKind: 'confirm_target',
    },
    {
      name: '가방 상세 summary에 포커스한 Enter는 네이티브 펼치기 동작에 맡김',
      mode: { kind: 'inventory' },
      event: { code: 'Enter', key: 'Enter', targetTagName: 'SUMMARY' },
      expectedKind: 'none',
    },
    {
      name: '가방 상세 summary에 포커스한 Space도 네이티브 동작에 맡김',
      mode: { kind: 'inventory' },
      event: { code: 'Space', key: ' ', targetTagName: 'SUMMARY' },
      expectedKind: 'none',
    },
    {
      name: 'target 모드에서 Esc는 취소',
      mode: { kind: 'target', skillId: 'fireball', cursor: { x: 5, y: 5 } },
      event: { code: 'Escape', key: 'Escape' },
      expectedKind: 'cancel',
    },
    {
      name: 'target 모드에서 Space/O/R/G 등 play 전용 키는 무시',
      mode: { kind: 'target', skillId: 'fireball', cursor: { x: 5, y: 5 } },
      event: { code: 'Space', key: ' ' },
      expectedKind: 'none',
    },
    {
      name: 'help 모드에서 방향키 및 스킬 키는 차단',
      mode: { kind: 'help', returnMode: { kind: 'play' } },
      event: { code: 'ArrowUp', key: 'ArrowUp' },
      expectedKind: 'none',
    },
    {
      name: 'help 모드에서 Esc는 도움말 닫기',
      mode: { kind: 'help', returnMode: { kind: 'play' } },
      event: { code: 'Escape', key: 'Escape' },
      expectedKind: 'close_help',
    },
    {
      name: 'Ctrl/Meta/Alt 조합은 브라우저 단축키 보호를 위해 무시',
      mode: { kind: 'play' },
      event: { code: 'KeyR', key: 'r', ctrlKey: true },
      expectedKind: 'none',
    },
    {
      name: 'IME 조합 중 입력은 무시',
      mode: { kind: 'play' },
      event: { code: 'KeyW', key: 'ㅈ', isComposing: true },
      expectedKind: 'none',
    },
    {
      name: 'contenteditable에 포커스된 입력은 게임 단축키로 해석하지 않음',
      mode: { kind: 'play' },
      event: { code: 'KeyI', key: 'i', isContentEditable: true },
      expectedKind: 'none',
    },
    {
      name: 'repeat 입력은 이동/커서 외 비반복 의도(스킬/확정/자동탐색)에서 무시',
      mode: { kind: 'play' },
      event: { code: 'KeyO', key: 'o', repeat: true },
      expectedKind: 'none',
    },
    {
      name: 'repeat 입력은 방향 이동에서 허용',
      mode: { kind: 'play' },
      event: { code: 'ArrowLeft', key: 'ArrowLeft', repeat: true },
      expectedKind: 'game_action',
    },
    {
      name: '버튼 포커스 상태에서 Enter는 이중 실행 방지를 위해 무시',
      mode: { kind: 'play' },
      event: { code: 'Enter', key: 'Enter', targetTagName: 'BUTTON' },
      expectedKind: 'none',
    },
    {
      name: 'play 모드에서 I는 가방 열기',
      mode: { kind: 'play' },
      event: { code: 'KeyI', key: 'i' },
      expectedKind: 'open_inventory',
    },
    {
      name: 'inventory 모드에서 a키는 선택만 수행하고 확정하지 않음',
      mode: { kind: 'inventory' },
      event: { code: 'KeyA', key: 'a' },
      expectedKind: 'modal_select_index',
    },
    {
      name: 'inventory 모드에서 Enter는 사용/장착 확정',
      mode: { kind: 'inventory' },
      event: { code: 'Enter', key: 'Enter', targetTagName: 'DIV' },
      expectedKind: 'modal_confirm',
    },
    {
      name: 'inventory 모드에서 Delete는 버리기',
      mode: { kind: 'inventory' },
      event: { code: 'Delete', key: 'Delete' },
      expectedKind: 'modal_drop',
    },
    {
      name: 'play 모드에서 V/M/F는 각각 상세/메뉴/조우 열기',
      mode: { kind: 'play' },
      event: { code: 'KeyV', key: 'v' },
      expectedKind: 'open_character',
    },
  ])('$name', /** 모드와 실제 키 조합에서 나온 의도 종류를 기대값과 비교한다. */ ({ mode, event, expectedKind }) => {
    const intent = resolveKeyIntent(mode, makeKey(event));
    expect(intent.kind).toBe(expectedKind);
  });

  it.each(['encounter', 'portal'] as const)('%s 목록은 이동만 반복하고 확정 입력을 한 번만 처리한다', kind => {
    const cases: [Partial<KeyInputEvent>, UiIntent][] = [
      [{ code: 'Escape' }, { kind: 'cancel' }],
      [{ code: 'KeyF' }, { kind: kind === 'encounter' ? 'cancel' : 'none' }],
      [{ code: 'Slash', key: '?', shiftKey: true }, { kind: 'open_help' }],
      [{ code: 'Enter' }, { kind: 'modal_confirm' }],
      [{ code: 'Enter', targetTagName: 'BUTTON' }, { kind: 'none' }],
      [{ code: 'Digit0' }, { kind: 'none' }],
      [{ code: 'KeyJ' }, { kind: 'modal_nav', delta: 1 }],
      [{ code: 'ArrowDown' }, { kind: 'modal_nav', delta: 1 }],
      [{ code: 'KeyK' }, { kind: 'modal_nav', delta: -1 }],
      [{ code: 'ArrowUp' }, { kind: 'modal_nav', delta: -1 }],
      [{ code: 'Digit1' }, { kind: 'modal_confirm_index', index: 0 }],
      [{ code: 'Digit9' }, { kind: 'modal_confirm_index', index: 8 }],
      [{ code: 'Numpad1' }, { kind: 'modal_confirm_index', index: 0 }],
      [{ code: 'Numpad2' }, { kind: 'modal_confirm_index', index: 1 }],
      [{ code: 'Numpad9' }, { kind: 'modal_confirm_index', index: 8 }],
    ];
    for (const [event, intent] of cases) {
      expect(resolveKeyIntent({ kind }, makeKey(event)), event.code).toStrictEqual(intent);
      const repeated = makeKey({ ...event, repeat: true });
      expect(resolveKeyIntent({ kind }, repeated), `${event.code} 반복`).toStrictEqual(
        intent.kind === 'modal_nav' ? intent : { kind: 'none' },
      );
    }
  });

  it('타겟 후보 정렬은 거리 → y → x 순으로 결정적이며, Tab 순환 및 경계 클램프가 정확하다',
    /** 등거리 표적의 순서와 Tab 순환, 지도 끝에서 커서가 멈추는지 확인한다. */
    () => {
      const content = getBrowserContentPack();
      const session = new GameSession('target-test', content, undefined, 'crypt_relic', 'pyromancer');
      const obs = session.observe();
      const skill = obs.skills.find(/** 자신 이외의 대상을 겨눌 기술을 고른다. */ (s) => s.target !== 'self');
      expect(skill).toBeDefined();

      // 가시 적 목록을 인위적으로 구성해 순수 타겟팅 계약 검증
      const p = obs.player.pos;
      const mockObs = {
        ...obs,
        visible: obs.visible.map(
          /** 후보를 모두 비교할 시야를 행별로 만든다. */
          (row) => row.map(
            /** 어떤 칸도 시야로 제외하지 않는다. */
            () => true)),
        visibleEnemies: [
          {
            ...obs.player,
            id: 'e-far',
            kind: 'goblin' as const,
            name: '먼 고블린',
            pos: { x: p.x + 2, y: p.y },
            hp: 10,
            maxHp: 10,
            attack: 3,
            statuses: [],
          },
          {
            ...obs.player,
            id: 'e-near',
            kind: 'goblin' as const,
            name: '가까운 고블린',
            pos: { x: p.x + 1, y: p.y },
            hp: 10,
            maxHp: 10,
            attack: 3,
            statuses: [],
          },
        ],
      };

      const candidates = getValidTargetCandidates(mockObs, skill!);
      expect(candidates.map(/** 정렬된 후보를 적 ID 순서로 대조한다. */ (c) => c.enemy.id)).toEqual(['e-near', 'e-far']);

      const init = getInitialTargetCursor(mockObs, skill!);
      expect(init.hasValidTarget).toBe(true);
      expect(init.cursor).toEqual({ x: p.x + 1, y: p.y });

      const next = cycleTargetCursor(mockObs, skill!, init.cursor, 1);
      expect(next).toEqual({ x: p.x + 2, y: p.y });

      const prev = cycleTargetCursor(mockObs, skill!, next!, -1);
      expect(prev).toEqual({ x: p.x + 1, y: p.y });

      const invalidCheck = validateTargetCursor(mockObs, skill!, p);
      expect(invalidCheck.valid).toBe(false);

      const clamped = moveCursorInBounds({ x: 0, y: 0 }, 'w', obs.mapWidth, obs.mapHeight);
      expect(clamped).toEqual({ x: 0, y: 0 });
    });
});
