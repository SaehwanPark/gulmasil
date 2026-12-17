import { expect, test, type Page } from '@playwright/test';
import {
  deserializeSave,
  getCurrentFloorState,
  serializeSave,
  type FloorState,
  type GameState,
} from '../src/engine/index.ts';

const SAVE_KEY = 'gulmasil:save:v1';

async function saveCurrentBrowserRun(page: Page, en = false): Promise<GameState> {
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: en ? 'Save in browser' : '브라우저 저장' }).click();
  await page.getByRole('button', { name: en ? 'Close (Esc)' : '닫기 (Esc)' }).click();
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
  if (!raw) throw new Error('missing save');
  const loaded = deserializeSave(raw);
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.state;
}

async function writeBrowserSave(page: Page, state: GameState): Promise<void> {
  await page.evaluate(
    ({ key, raw }) => window.localStorage.setItem(key, raw),
    { key: SAVE_KEY, raw: serializeSave(state) },
  );
}

function withCurrentFloor(state: GameState, replacement: FloorState): GameState {
  return {
    ...state,
    floors: state.floors.map((floor, index) =>
      index === state.currentFloor - 1 ? replacement : floor,
    ),
  };
}

test.describe('Browser first-frame & renderer lifecycle (#10)', () => {
  test('renders turn 0 map and player without any input or duplicate canvas', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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

  test('turn-by-turn auto-explore and instant mode complete without deadlock or errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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

    await expect(async () => {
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

  test('keyboard targeting, help modal, and Escape cancel consume 0 turns (#23)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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

  test('Enter casts a targeted skill after closing inventory (#123)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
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
    const adjacent = directions.find(({ dx, dy }) => {
      const x = player.x + dx;
      const y = player.y + dy;
      const occupied = floor.enemies.some(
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

  test('Enter descends from stairs after inventory closes (#123)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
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

  test('examine (x), level map (Shift+X), and viewport have 0 turns and 0 horizontal overflow (#24)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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

  test('inventory (I), character (V), and menu (M) modals open/navigate/close with 0 turns (#25)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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
      await inventoryDialog.evaluate((dialog) =>
        dialog.contains(document.activeElement),
      ),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await expect(
      inventoryDialog.getByRole('button', { name: '닫기 (Esc)' }),
    ).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(
      await inventoryDialog.evaluate((dialog) =>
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

  test('surroundings summary renders and message history (P) opens/closes with 0 turns (#26)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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

  test('encounter auto-opens on entry with arrow+Enter and digit hotkeys, and inventory confirms with Enter (#35)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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
    const chosen = dirs.find((d) => {
      const nx = p.x + d.dx;
      const ny = p.y + d.dy;
      const tile = floor.map.tiles[ny]?.[nx];
      const hasEnemy = floor.enemies.some(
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

  test('inventory keyboard navigation scrolls selected item into view when items overflow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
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
        inventory: Array.from({ length: 10 }, (_, idx) => ({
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

    const metrics = await page.evaluate(() => {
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

  for (const en of [false, true]) test((en ? 'en ' : 'ko ') + 'run history (Shift+H) opens at 0 turns and defeat auto-opens TOP 10 + Morgue (#39)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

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

  test('deep_campaign 12-floor large map renders zone badge and 0 horizontal overflow (#40)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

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

  test('신규 3캠페인(golden_abyss, forgotten_kingdom, seven_citadels) 선택·초기 렌더·관문 이동이 동작한다 (#84)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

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
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    }

    // 일곱 성채 거점에서 관문 이동 모달 열기 -> 뼈의 성채로 이동
    await page.getByRole('button', { name: '관문 이동' }).click();
    await expect(page.locator('#portal-modal-title')).toContainText('연결 관문 선택');
    await page.keyboard.press('Digit1');
    await expect(page.locator('.floor-badge')).toContainText('뼈의 성채 외곽');
    expect(errors).toEqual([]);
  });
});
