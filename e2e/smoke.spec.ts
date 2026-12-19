import { expect, test, type Page } from '@playwright/test';
import {
  deserializeSave,
  getCurrentFloorState,
  serializeSave,
  type FloorState,
  type GameState,
} from '../src/engine/index.ts';

const SAVE_KEY = 'gulmasil:save:v1';

/**
 * 현재 클래식 런을 한영 메뉴로 저장하고 엔진으로 해독한다.
 * @throws 저장이 없거나 형식이 올바르지 않으면 중단한다.
 */
async function saveCurrentBrowserRun(page: Page, en = false): Promise<GameState> {
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: en ? 'Save in browser' : '브라우저 저장' }).click();
  await page.getByRole('button', { name: en ? 'Close (Esc)' : '닫기 (Esc)' }).click();
  const raw = await page.evaluate(
    /** 페이지에서 지정한 브라우저 저장 키를 조회한다. */
    (key) => window.localStorage.getItem(key), SAVE_KEY);
  if (!raw) throw new Error('missing save');
  const loaded = deserializeSave(raw);
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.state;
}

/** 클래식 메뉴가 불러올 수 있게 주어진 상태를 직렬화해 저장한다. */
async function writeBrowserSave(page: Page, state: GameState): Promise<void> {
  await page.evaluate(
    /** 브라우저 저장 키에 준비한 원문을 기록한다. */
    ({ key, raw }) => window.localStorage.setItem(key, raw),
    { key: SAVE_KEY, raw: serializeSave(state) },
  );
}

/** 현재 층만 대체하고 원본을 보존한 시험 상태를 만든다. */
function withCurrentFloor(state: GameState, replacement: FloorState): GameState {
  return {
    ...state,
    floors: state.floors.map(/** 1부터 세는 층 번호를 배열 인덱스에 맞춘다. */ (floor, index) =>
      index === state.currentFloor - 1 ? replacement : floor,
    ),
  };
}

test.describe('Browser first-frame & renderer lifecycle (#10)',
  /** 클래식 렌더러 시작과 키 입력·화면 전환·저장 이후의 상태를 함께 확인한다. */
  () => {
    test('renders turn 0 map and player without any input or duplicate canvas',
      /** 첫 입력 전 지도와 플레이어가 0턴의 캔버스 하나에 나타나야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 첫 화면을 만드는 중 발생한 예외를 모은다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 렌더러 시작 중 브라우저 오류 메시지를 기록한다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');

        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        const actorCount = Number(await viewport.getAttribute('data-actor-count'));
        expect(actorCount).toBeGreaterThanOrEqual(1);

        const canvases = page.locator('.dungeon-canvas-host canvas');
        await expect(canvases).toHaveCount(1);

        const canvas = canvases.first();
        const box = await canvas.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThan(100);
        expect(box!.height).toBeGreaterThan(100);

        // Verify compositor output is non-empty (not a solid black frame).
        const pngBuffer = await canvas.screenshot();
        expect(pngBuffer.byteLength).toBeGreaterThan(2500);

        // Starting a new run via Menu (M) preserves single canvas and turn 0.
        await page.keyboard.press('KeyM');
        await page.getByLabel('시드').fill('smoke-seed-10');
        await page.getByRole('button', { name: '새 런 시작' }).click();

        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
        await expect(canvases).toHaveCount(1);

        expect(errors).toEqual([]);
      });

    test('turn-by-turn auto-explore and instant mode complete without deadlock or errors',
      /** 자동 탐색과 즉시 진행을 거쳐 일반 모드에서 한 턴을 더 진행할 수 있어야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 자동 행동 실행 중 발생한 페이지 예외를 기록한다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 속도 변경 전후에 발생한 콘솔 오류를 모은다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // Switch to instant mode and run auto-explore (O) -> advances turns without deadlock
        await page.getByRole('button', { name: '끄기' }).click();
        await page.keyboard.press('KeyO');

        await expect(/** 렌더링 턴과 상태 문구가 모두 나타날 때까지 확인한다. */ async () => {
          const turn = Number(await viewport.getAttribute('data-rendered-turn'));
          expect(turn).toBeGreaterThanOrEqual(0);
          const statusText = await page.locator('.status-banner').textContent();
          expect(statusText).toBeTruthy();
        }).toPass({ timeout: 5_000 });

        // Switch back to normal mode and perform a single wait/step
        await page.getByRole('button', { name: '보통' }).click();
        const turnBeforeWait = Number(
          await viewport.getAttribute('data-rendered-turn'),
        );
        await page.keyboard.press('Period');
        await expect(viewport).toHaveAttribute(
          'data-rendered-turn',
          String(turnBeforeWait + 1),
        );

        expect(errors).toEqual([]);
      });

    test('keyboard targeting, help modal, and Escape cancel consume 0 turns (#23)',
      /** 키보드로 표적 선택과 도움말을 열고 취소해도 턴이 흐르지 않아야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 조준과 취소 중 발생한 페이지 예외를 모은다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 도움말 전환 중 보고된 콘솔 오류를 기록한다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // Enter targeting mode for skill 1 (shield_bash)
        await page.keyboard.press('Digit1');
        await expect(page.locator('.status-banner')).toContainText('사거리');

        // Arrow keys, Tab, and invalid Enter in target mode must consume 0 turns
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // Open help from target mode with ?, verify context-specific title, Esc returns to target mode
        await page.keyboard.press('?');
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page.locator('#help-modal-title')).toContainText('타겟팅 모드');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // Esc cancels targeting mode with 0 turns
        await page.keyboard.press('Escape');
        await expect(page.locator('.status-banner')).toContainText('취소했습니다');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        expect(errors).toEqual([]);
      });

    test('Enter casts a targeted skill after closing inventory (#123)',
      /** 가방을 닫은 뒤 Enter가 표적 기술을 한 번 확정해야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 가방에서 조준으로 전환하는 동안의 예외를 남긴다. */ (error) => errors.push(error.message));
        page.on('console', /** 기술 확정 전후의 콘솔 오류를 수집한다. */ (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        const state = await saveCurrentBrowserRun(page);
        const floor = getCurrentFloorState(state);
        const player = state.player.pos;
        const directions = [
          { dx: 1, dy: 0 },
          { dx: -1, dy: 0 },
          { dx: 0, dy: 1 },
          { dx: 0, dy: -1 },
        ];
        const adjacent = directions.find(/** 공격 대상을 옮길 수 있는 인접 바닥 방향을 고른다. */ ({ dx, dy }) => {
          const x = player.x + dx;
          const y = player.y + dy;
          const occupied = floor.enemies.some(
            /** 후보 칸을 다른 적이 차지하는지 검사한다. */
            (enemy) =>
              enemy.pos.x === x && enemy.pos.y === y,
          );
          return floor.map.tiles[y]?.[x] === 'floor' && !occupied;
        });
        const [enemy, ...remainingEnemies] = floor.enemies;
        if (!adjacent || !enemy) throw new Error('no adjacent target available');
        const pos = { x: player.x + adjacent.dx, y: player.y + adjacent.dy };
        await writeBrowserSave(page, withCurrentFloor(state, {
          ...floor,
          enemies: [{ ...enemy, pos }, ...remainingEnemies],
        }));

        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: '저장 불러오기' }).click();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        await page.keyboard.press('KeyI');
        await expect(page.locator('#inventory-modal-title')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();

        await page.keyboard.press('Digit1');
        await expect(page.locator('.status-banner')).toContainText('타겟팅');
        await page.keyboard.press('Enter');

        await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
        await expect(viewport).toHaveAttribute('data-rendered-turn', '1');
        expect(errors).toEqual([]);
      });

    test('Enter descends from stairs after inventory closes (#123)',
      /** 계단에서 가방을 닫은 뒤 Enter로 다음 층에 진입하고 한 턴만 써야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 가방을 닫고 층을 바꾸는 중의 예외를 모은다. */ (error) => errors.push(error.message));
        page.on('console', /** 계단 이용 과정의 콘솔 오류를 기록한다. */ (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });

        const state = await saveCurrentBrowserRun(page);
        const stairs = getCurrentFloorState(state).map.stairsDownPos;
        if (!stairs) throw new Error('missing down stairs');
        await writeBrowserSave(page, { ...state, player: { ...state.player, pos: stairs } });

        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: '저장 불러오기' }).click();
        await expect(page.locator('.floor-badge')).toContainText('지하 1');

        await page.keyboard.press('KeyI');
        await expect(page.locator('#inventory-modal-title')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();

        await page.keyboard.press('Enter');
        await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
        await expect(page.locator('.floor-badge')).toContainText('지하 2');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '1');
        expect(errors).toEqual([]);
      });

    test('examine (x), level map (Shift+X), and viewport have 0 turns and 0 horizontal overflow (#24)',
      /** 주변 관찰과 층 지도 전환을 0턴에 마치고 가로 스크롤이 생기지 않아야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 관찰 모드 전환 중 발생한 페이지 예외를 기록한다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 지도와 던전 표시 중의 콘솔 오류를 모은다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.setViewportSize({ width: 1280, height: 720 });
        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // No horizontal page scrollbar
        const overflowX = await page.evaluate(
          /** 현재 문서가 창의 가로 영역을 초과하는지 잰다. */
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflowX).toBe(false);

        // x enters examine mode, arrow keys move cursor with 0 turns, Esc exits
        await page.keyboard.press('KeyX');
        await expect(page.locator('.status-banner')).toContainText('관찰');
        await page.keyboard.press('ArrowRight');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
        await page.keyboard.press('Escape');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // Shift+X opens a keyboard-ready level map; Enter is resolved by the map mode.
        await page.keyboard.press('Shift+KeyX');
        await expect(page.locator('#level-map-title')).toBeVisible();
        await expect(page.locator('.level-map-modal')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('#level-map-title')).toBeVisible();
        await expect(page.locator('.status-banner')).toContainText('알려진 안전한 경로');
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
        await page.keyboard.press('Escape');
        await expect(page.locator('#level-map-title')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        expect(errors).toEqual([]);
      });

    test('inventory (I), character (V), and menu (M) modals open/navigate/close with 0 turns (#25)',
      /** 가방·캐릭터·메뉴를 키보드로 오가면서 초점과 턴을 확인한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 대화상자 전환 도중 발생한 페이지 예외를 모은다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 모달 탐색 중 브라우저가 기록한 오류를 수집한다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // I opens inventory, Esc closes with 0 turns
        await page.keyboard.press('KeyI');
        await expect(page.locator('#inventory-modal-title')).toBeVisible();
        const inventoryDialog = page.getByRole('dialog', { name: /가방/ });
        await page.keyboard.press('Shift+Tab');
        expect(
          await inventoryDialog.evaluate(/** 첫 역방향 탭 이동이 가방 창 안에 머무는지 본다. */ (dialog) =>
            dialog.contains(document.activeElement),
          ),
        ).toBe(true);
        await page.keyboard.press('Tab');
        await expect(
          inventoryDialog.getByRole('button', { name: '닫기 (Esc)' }),
        ).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        expect(
          await inventoryDialog.evaluate(/** 닫기 버튼에서 되돌아가도 가방 안에 초점이 있는지 확인한다. */ (dialog) =>
            dialog.contains(document.activeElement),
          ),
        ).toBe(true);
        await page.keyboard.press('Escape');
        await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // V opens character details, Esc closes with 0 turns
        await page.keyboard.press('KeyV');
        await expect(page.locator('#character-modal-title')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#character-modal-title')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // M opens game menu, Esc closes with 0 turns
        await page.keyboard.press('KeyM');
        await expect(page.locator('#game-menu-title')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#game-menu-title')).toHaveCount(0);
        await expect(page.locator('.game-layout')).toBeFocused();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        expect(errors).toEqual([]);
      });

    test('surroundings summary renders and message history (P) opens/closes with 0 turns (#26)',
      /** 주변 요약과 메시지 이력을 열고 닫아도 턴이 유지돼야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 이력 창을 여는 중 발생하는 페이지 예외를 모은다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 주변 요약과 기록 조작 중의 콘솔 오류를 남긴다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });
        await expect(page.locator('.surroundings-text')).toContainText('주변 시야:');

        await page.keyboard.press('KeyP');
        await expect(page.locator('#message-history-title')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#message-history-title')).toHaveCount(0);
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        expect(errors).toEqual([]);
      });

    test('encounter auto-opens on entry with arrow+Enter and digit hotkeys, and inventory confirms with Enter (#35)',
      /** 조우 자동 열기와 방향키·숫자 선택, 가방의 Enter 동작을 검사한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror',
          /** 조우에 진입해 가방으로 넘어가는 동안의 예외를 수집한다. */
          (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 조우 선택과 물품 확정 중 콘솔 오류를 기록한다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });

        const state = await saveCurrentBrowserRun(page);
        const floor = getCurrentFloorState(state);
        const p = state.player.pos;
        const dirs = [
          { key: 'ArrowRight', dx: 1, dy: 0 },
          { key: 'ArrowLeft', dx: -1, dy: 0 },
          { key: 'ArrowDown', dx: 0, dy: 1 },
          { key: 'ArrowUp', dx: 0, dy: -1 },
        ];
        const chosen = dirs.find(/** 한 걸음으로 조우에 들어갈 수 있는 빈 바닥을 찾는다. */ (d) => {
          const nx = p.x + d.dx;
          const ny = p.y + d.dy;
          const tile = floor.map.tiles[ny]?.[nx];
          const hasEnemy = floor.enemies.some(
            /** 조우를 배치할 칸에 적이 있는지 검사한다. */
            (e) =>
              e.pos.x === nx && e.pos.y === ny,
          );
          return tile === 'floor' && !hasEnemy;
        });
        if (!chosen) throw new Error('no adjacent floor tile');
        const targetPos = { x: p.x + chosen.dx, y: p.y + chosen.dy };
        const moveKey = chosen.key;
        await writeBrowserSave(page, withCurrentFloor(state, {
          ...floor,
          encounters: [
            {
              id: 'e2e-enc-1',
              defId: 'blood_shrine',
              name: '피의 제단',
              description: '고대의 피가 흐르는 제단입니다.',
              pos: targetPos,
              resolved: false,
            },
          ],
        }));

        // Load modified save
        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: '저장 불러오기' }).click();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // 1) Inventory: open with I, select with KeyA, confirm with Enter -> consumes 1 turn
        await page.keyboard.press('KeyI');
        await expect(page.locator('#inventory-modal-title')).toBeVisible();
        await page.keyboard.press('KeyA');
        await page.keyboard.press('Enter');
        await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
        await expect(viewport).toHaveAttribute('data-rendered-turn', '1');

        // 2) Encounter: moving onto encounter tile auto-opens modal without pressing F
        await page.keyboard.press(moveKey);
        await expect(page.locator('#encounter-modal-title')).toBeVisible();
        // Navigate down to choice 2 and confirm with Enter
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await expect(page.locator('#encounter-modal-title')).toHaveCount(0);
        await expect(viewport).toHaveAttribute('data-rendered-turn', '3');

        // 3) Reload save and confirm encounter immediately via Digit1 hotkey
        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: '저장 불러오기' }).click();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        await page.keyboard.press(moveKey);
        await expect(page.locator('#encounter-modal-title')).toBeVisible();
        await page.keyboard.press('Digit1');
        await expect(page.locator('#encounter-modal-title')).toHaveCount(0);
        await expect(viewport).toHaveAttribute('data-rendered-turn', '2');

        expect(errors).toEqual([]);
      });

    test('inventory keyboard navigation scrolls selected item into view when items overflow',
      /** 키보드로 아래쪽 물품을 선택하면 목록이 스크롤되어 선택 행 전체가 보여야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 긴 가방 목록을 탐색할 때 발생한 예외를 모은다. */ (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', /** 자동 스크롤 중 콘솔 오류를 기록한다. */ (msg) => {
          if (msg.type() === 'error') {
            errors.push(`console.error: ${msg.text()}`);
          }
        });

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });

        const state = await saveCurrentBrowserRun(page);
        await writeBrowserSave(page, {
          ...state,
          player: {
            ...state.player,
            inventory: Array.from({ length: 10 }, /** 긴 목록에서 순서를 식별하도록 번호를 붙인 치유 물약을 만든다. */ (_, idx) => ({
              id: `scroll-item-${idx}`,
              defId: 'healing_potion',
              name: `치유 물약 #${idx + 1}`,
              kind: 'consumable',
              healAmount: 10,
              description: `테스트 아이템 ${idx + 1}`,
            })),
          },
        });

        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: '저장 불러오기' }).click();
        await page.keyboard.press('KeyI');
        await expect(page.locator('#inventory-modal-title')).toBeVisible();

        for (let i = 0; i < 8; i += 1) {
          await page.keyboard.press('ArrowDown');
        }

        const metrics = await page.evaluate(/** 목록과 선택 행이 있으면 스크롤 위치와 위아래 경계, 이름을 함께 읽는다. */ () => {
          const list = document.querySelector('.modal-item-list');
          const selected = document.querySelector('.modal-item-row.selected');
          if (!list || !selected) return null;
          const listRect = list.getBoundingClientRect();
          const selRect = selected.getBoundingClientRect();
          return {
            scrollTop: list.scrollTop,
            listTop: listRect.top,
            listBottom: listRect.bottom,
            selTop: selRect.top,
            selBottom: selRect.bottom,
            selectedText: selected.textContent ?? '',
          };
        });

        expect(metrics).not.toBeNull();
        expect(metrics!.selectedText).toContain('치유 물약 #9');
        expect(metrics!.scrollTop).toBeGreaterThan(0);
        expect(metrics!.selTop).toBeGreaterThanOrEqual(metrics!.listTop - 1);
        expect(metrics!.selBottom).toBeLessThanOrEqual(metrics!.listBottom + 1);

        await page.keyboard.press('Escape');
        expect(errors).toEqual([]);
      });

    for (const en of [false, true]) test((en ? 'en ' : 'ko ') + 'run history (Shift+H) opens at 0 turns and defeat auto-opens TOP 10 + Morgue (#39)',
      /** 두 언어에서 기록 열기는 턴을 쓰지 않고 패배 직후 순위와 상세 기록이 보여야 한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 해당 언어의 순위와 사망 기록을 표시하는 중 발생한 예외를 모은다. */ (err) => errors.push(err.message));

        await page.goto('/?mode=classic' + (en ? '&lang=en' : ''));
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });

        await page.keyboard.press('Shift+H');
        await expect(page.locator('#run-history-title')).toBeVisible();
        await expect(page.locator('.in-progress-banner')).toContainText(en ? 'unranked' : '순위 미포함');
        await page.keyboard.press('Escape');
        await expect(page.locator('#run-history-title')).toBeHidden();
        await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

        // Rig a save with 1 HP and poisoned status from goblin_archer, then wait 1 turn to die
        const state = await saveCurrentBrowserRun(page, en);
        await writeBrowserSave(page, {
          ...withCurrentFloor(state, { ...getCurrentFloorState(state), enemies: [] }),
          player: {
            ...state.player,
            hp: 1,
            statuses: [
              {
                statusId: 'poisoned',
                remainingTurns: 2,
                source: {
                  kind: 'actor',
                  actorId: 'goblin_archer-1',
                  actorName: '고블린 궁수',
                },
              },
            ],
          },
        });

        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: en ? 'Load save' : '저장 불러오기' }).click();
        await page.keyboard.press('Period');

        await expect(page.locator('[data-testid="current-run-summary"]')).toBeVisible({
          timeout: 5_000,
        });
        await expect(page.locator('[data-testid="current-run-summary"]')).toContainText(
          en ? 'Goblin Archer' : '고블린 궁수',
        );
        await expect(page.locator('.history-table')).toBeVisible();

        // Enter opens Morgue detail
        await page.keyboard.press('Enter');
        await expect(page.locator('[data-testid="morgue-detail"]')).toBeVisible();
        await expect(page.locator('[data-testid="morgue-detail"]')).toContainText(en ? 'Copy seed' : '시드 복사');

        if (en) await expect(page.locator('[data-testid="morgue-detail"]')).not.toContainText(/[가-힣]|poisoned/);
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-testid="morgue-detail"]')).toBeHidden();
        await page.keyboard.press('Escape');
        await expect(page.locator('#run-history-title')).toBeHidden();
        expect(errors).toEqual([]);
      });

    test('deep_campaign 12-floor large map renders zone badge and 0 horizontal overflow (#40)',
      /** 심층 캠페인에서 구역 표시와 가로 넘침, 무제한 가방 안내를 확인한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 대형 지도 렌더링 중 발생한 페이지 예외를 모은다. */ (err) => errors.push(err.message));

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });

        await page.keyboard.press('KeyM');
        await page.locator('#menu-scenario-select').selectOption('deep_campaign');
        await page.getByRole('button', { name: '새 런 시작', exact: true }).click();

        await expect(page.locator('.floor-badge')).toContainText('1구역: 잊힌 납골당');
        await expect(page.locator('.floor-badge')).toContainText('1 / 12층');

        const overflow = await page.evaluate(
          /** 전체 문서 폭에서 표시할 수 있는 폭을 빼 초과 픽셀을 구한다. */
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBe(0);

        // Default scenario is deep_campaign right on initial load, and unlimited inventory toggle works at 0 turns
        await page.keyboard.press('KeyM');
        await page.getByRole('button', { name: '끄기 (12칸)' }).click();
        await expect(page.getByRole('button', { name: '켜짐 (무제한)' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.quick-panel-row')).toContainText('/∞');
        expect(errors).toEqual([]);
      });

    test('신규 3캠페인(golden_abyss, forgotten_kingdom, seven_citadels) 선택·초기 렌더·관문 이동이 동작한다 (#84)',
      /** 세 장기 캠페인의 첫 화면과 성채 관문 진입을 검사한다. */
      async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', /** 캠페인 시작과 지역 이동 중 발생한 예외를 기록한다. */ (err) => errors.push(err.message));

        await page.goto('/?mode=classic');
        const viewport = page.locator('.dungeon-viewport-frame');
        await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
          timeout: 15_000,
        });

        for (const [id, badgeText] of [
          ['golden_abyss', '1구역: 황금 광산'],
          ['forgotten_kingdom', '왕국 입구'],
          ['seven_citadels', '결사대 거점'],
        ] as const) {
          await page.keyboard.press('KeyM');
          await page.locator('#menu-scenario-select').selectOption(id);
          await page.getByRole('button', { name: '새 런 시작', exact: true }).click();
          await expect(page.locator('.floor-badge')).toContainText(badgeText);
          const overflow = await page.evaluate(
            /** 캠페인 화면의 가로 초과분을 픽셀로 잰다. */
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          );
          expect(overflow).toBe(0);
        }

        // 일곱 성채 거점에서 관문 이동 모달 열기 -> 뼈의 성채로 이동
        const openGates = page.getByRole('button', { name: '관문 이동' });
        const gates = page.getByRole('dialog', { name: '연결 관문 선택' });
        const turn = await viewport.getAttribute('data-rendered-turn');
        if (turn === null) throw new Error('현재 턴이 없습니다.');
        await openGates.click();
        await expect(gates.locator('.modal-card')).toBeFocused();
        await page.keyboard.press('KeyF');
        await expect(gates).toBeVisible();
        await page.keyboard.press('KeyJ');
        await expect(gates.locator('.selected')).toContainText('[2]');
        await page.keyboard.press('Tab');
        await expect(gates.getByRole('button', { name: '닫기 (Esc)' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(gates).toHaveCount(0);
        await expect(page.getByRole('main')).toBeFocused();
        await expect(viewport).toHaveAttribute('data-rendered-turn', turn);
        await openGates.click();
        await expect(page.locator('#portal-modal-title')).toContainText('연결 관문 선택');
        await page.keyboard.press('Digit1');
        await expect(page.locator('.floor-badge')).toContainText('뼈의 성채 외곽');
        expect(errors).toEqual([]);
      });
  });
