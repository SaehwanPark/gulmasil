import { expect, test, type Locator, type Page } from '@playwright/test';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  createNewRun,
  serializeSave,
  type GameState,
  type ItemInstance,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

/**
 * 한 걸음으로 대장간에 들어갈 인접 칸과 키를 구한다.
 * @throws 대장간 또는 유효한 접근 칸이 없으면 중단한다.
 */
function findForgeApproach(floor: GameState['floors'][number]): {
  readonly pos: { readonly x: number; readonly y: number };
  readonly direction: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
} {
  const forge = floor.forge;
  if (!forge) throw new Error('대장간이 있는 층이 없습니다.');
  const candidates = [
    { x: forge.pos.x - 1, y: forge.pos.y, direction: 'ArrowRight' },
    { x: forge.pos.x + 1, y: forge.pos.y, direction: 'ArrowLeft' },
    { x: forge.pos.x, y: forge.pos.y - 1, direction: 'ArrowDown' },
    { x: forge.pos.x, y: forge.pos.y + 1, direction: 'ArrowUp' },
  ] as const;
  const approach = candidates.find(/** 상점과 조우가 없는 인접 바닥을 고른다. */ ({ x, y }) => {
    const occupiedByShop = floor.shop?.pos.x === x && floor.shop.pos.y === y;
    const occupiedByEncounter = floor.encounters.some(
      /** 진입 후보에 다른 상호작용이 겹치는지 본다. */
      (encounter) => encounter.pos.x === x && encounter.pos.y === y,
    );
    return floor.map.tiles[y]?.[x] === 'floor' && !occupiedByShop && !occupiedByEncounter;
  });
  if (!approach) throw new Error('대장간 옆에 이동할 수 있는 칸이 없습니다.');
  return { pos: { x: approach.x, y: approach.y }, direction: approach.direction };
}

/**
 * 대장간 접근 여부·재료·가방·긴 이름을 선택해 심연의 클래식 저장을 만든다.
 * @throws 대장간 층이 없으면 중단한다.
 */
function makeForgeUiSave(options: {
  readonly longNames?: boolean;
  readonly shards?: number;
  readonly inventory?: readonly ItemInstance[];
  readonly hasReward?: boolean;
  readonly approachForge?: boolean;
} = {}): string {
  const base = createNewRun('qa-gui-forge', content, undefined, 'golden_abyss', 'ranger');
  const floorIndex = base.floors.findIndex(/** 처음으로 대장간이 놓인 층을 고른다. */ (floor) => floor.forge);
  const floor = base.floors[floorIndex];
  if (!floor?.forge) throw new Error('대장간이 있는 층이 없습니다.');
  const approach = options.approachForge ? findForgeApproach(floor) : undefined;
  const playerPos = approach?.pos ?? floor.forge.pos;

  const state: GameState = {
    ...base,
    currentFloor: floorIndex + 1,
    reforgeShards: options.shards ?? 18,
    player: {
      ...base.player,
      pos: playerPos,
      inventory: options.inventory ?? [],
    },
    pendingBossReward: options.hasReward
      ? {
          bossId: 'qa-gui-boss',
          bossName: '광산 수호자',
          choices: [
            {
              ...createBaseItemInstance(content.items.get('guardian_halberd')!, 'qa-gui-reward'),
              rarity: 'unique',
            },
          ],
          shardAlternative: 8,
        }
      : undefined,
    visible: Array.from({ length: floor.map.height }, /** 현재 시야를 지도 폭에 맞춰 행별로 비운다. */ () =>
      Array.from({ length: floor.map.width }, /** 시작 시점에는 어떤 칸도 보이지 않게 둔다. */ () => false),
    ),
    floors: base.floors.map(/** 해당 층만 적을 비우고 제작 후보와 기억을 설정한다. */ (entry, index) =>
      index === floorIndex
        ? {
            ...entry,
            enemies: [],
            forge: entry.forge
              ? {
                  ...entry.forge,
                  offers: entry.forge.offers.map(/** 등급별 제안을 유지한 채 표시할 물품만 조정한다. */ (offer) => ({
                    ...offer,
                    choices: offer.choices.map(/** 줄바꿈 시험에서만 긴 한글 이름을 덧붙인다. */ (item) => ({
                      ...item,
                      name: options.longNames
                        ? `${item.name} · 고대의 수호자가 시간의 틈을 넘어 남긴 전설적인 장비`
                        : item.name,
                    })),
                  })),
                }
              : undefined,
            explored: entry.map.tiles.map(/** 접근 시험에 맞는 탐색 기억 격자를 구성한다. */ (row, y) =>
              row.map(/** 직접 접근 시 시작 칸만, 패널 검사는 모든 칸을 탐색한 것으로 둔다. */ (_, x) => options.approachForge
                ? x === playerPos.x && y === playerPos.y
                : true),
            ),
          }
        : entry,
    ),
  };
  return serializeSave(state);
}

/** 언어별 클래식 메뉴에서 대장간 검사용 저장을 불러온다. */
async function loadSavedRun(page: Page, savedRun: string, en = false): Promise<void> {
  await page.addInitScript(/** 새로 고침 시 플레이 중 저장을 덮어쓰지 않도록 세션에 한 번만 초기화한다. */ (save) => {
    if (window.sessionStorage.getItem('gulmasil:qa-fixture-loaded') === '1') return;
    window.localStorage.setItem('gulmasil:save:v1', save);
    window.sessionStorage.setItem('gulmasil:qa-fixture-loaded', '1');
  }, savedRun);
  await page.goto('/?mode=classic&lang=' + (en ? 'en' : 'ko'));
  const viewport = page.locator('.dungeon-viewport-frame');
  await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
    timeout: 15_000,
  });
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: en ? 'Load save' : '저장 불러오기' }).click();
  await expect(page.locator('.status-banner')).toContainText(en ? 'Loaded floor' : '저장된 게임을 불러왔습니다');
}

/**
 * Tab으로 목표 컨트롤까지 이동한다.
 * @throws 80회 안에 닿을 수 없으면 실패한다.
 */
async function focusWithKeyboard(page: Page, locator: Locator): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (await locator.evaluate(
      /** 실제 활성 요소가 목표 컨트롤인지 본다. */
      (element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab 키로 목표 컨트롤에 포커스를 이동하지 못했습니다.');
}

test.describe('L5 대장간 시각·조작 계약', /** 대장간 발견부터 제작·분해·보상 교환까지 화면 상태와 조작을 검증한다. */ () => {
  test('숨겨진 대장간 칸을 발견해 진입한 뒤 0턴으로 열고 닫는다',
    /** 대장간까지의 이동만 한 턴이고 열고 닫는 동안은 시간이 흐르지 않아야 한다. */
    async ({ page }) => {
      const base = createNewRun('qa-gui-forge', content, undefined, 'golden_abyss', 'ranger');
      const floor = base.floors.find(/** 발견 전후를 비교할 원본 대장간을 찾는다. */ (entry) => entry.forge);
      if (!floor) throw new Error('대장간이 있는 층이 없습니다.');
      const approach = findForgeApproach(floor);
      await loadSavedRun(page, makeForgeUiSave({ approachForge: true }));
      const forgeButton = page.getByRole('button', { name: '대장간 (F)' });
      const viewport = page.locator('.dungeon-viewport-frame');
      await expect(forgeButton).toHaveCount(0);

      await page.keyboard.press(approach.direction);
      await expect(forgeButton).toBeVisible();
      await expect(viewport).toHaveAttribute('data-rendered-turn', '1');
      await page.keyboard.press('KeyF');
      const dialog = page.getByRole('dialog', { name: /대장간/ });
      await expect(dialog).toBeVisible();
      await expect(viewport).toHaveAttribute('data-rendered-turn', '1');
      await page.keyboard.press('Escape');
      await expect(page.locator('.game-layout')).toBeFocused();
      await expect(viewport).toHaveAttribute('data-rendered-turn', '1');
    });

  test('대장간 패널은 긴 한글 이름과 다양한 화면 크기에서 잘리지 않는다',
    /** 여러 창 크기에서 긴 제작 후보와 컨트롤의 잘림을 확인하고 캡처한다. */
    async ({
      page,
    }, testInfo) => {
      const viewports = [
        { width: 1280, height: 720 },
        { width: 1920, height: 1080 },
        { width: 3840, height: 2160 },
        { width: 600, height: 640 },
      ];
      await page.setViewportSize(viewports[0]!);
      await loadSavedRun(page, makeForgeUiSave({ longNames: true }));
      await page.keyboard.press('KeyF');

      const dialog = page.getByRole('dialog', { name: /대장간/ });
      const card = dialog.locator('.forge-modal');
      await expect(dialog).toContainText('재련 조각 18개');
      await expect(dialog).toContainText('마법 장비 · 5조각');
      await expect(dialog).toContainText('희귀 장비 · 10조각');
      await expect(dialog).toContainText('대장간 고유 장비 · 18조각');
      await expect(dialog.getByRole('button', { name: /제작,/ })).toHaveCount(9);

      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        const box = await card.boundingBox();
        expect(box, `${viewport.width}×${viewport.height}에서 대장간 모달 표시`).not.toBeNull();
        if (!box) continue;
        expect(box.y, `${viewport.width}×${viewport.height} 위쪽 잘림`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${viewport.width}×${viewport.height} 아래쪽 잘림`).toBeLessThanOrEqual(viewport.height);
        expect(
          await page.evaluate(
            /** 문서 너비가 브라우저 안에 드는지 잰다. */
            () => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
        if (process.env.FORGE_QA_SCREENSHOTS === '1') {
          await page.screenshot({
            path: testInfo.outputPath(`forge-${viewport.width}x${viewport.height}.png`),
          });
        }
      }
    });

  test('F/포인터 제작·취소·저장 복원에서 조각과 횟수, 포커스를 보존한다',
    /** 제작 취소와 확정·복원을 거쳐 사용 횟수·조각·초점을 대조한다. */
    async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await loadSavedRun(page, makeForgeUiSave());
      const viewport = page.locator('.dungeon-viewport-frame');
      const forgeButton = page.getByRole('button', { name: '대장간 (F)' });

      await page.keyboard.press('KeyF');
      let dialog = page.getByRole('dialog', { name: /대장간/ });
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.game-layout')).toBeFocused();

      await forgeButton.click();
      dialog = page.getByRole('dialog', { name: /대장간/ });
      await dialog.getByRole('button', { name: /제작,/ }).first().click();
      await expect(dialog).toHaveCount(0);
      let shards = page.locator('.stat-row').filter({ hasText: '재련 조각' });
      await expect(shards.locator('strong')).toHaveText('13');
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

      await page.keyboard.press('KeyF');
      dialog = page.getByRole('dialog', { name: /대장간/ });
      await expect(dialog).toContainText('재련 조각 13개');
      await expect(dialog).toContainText('남은 제작 0회');
      await expect(dialog.getByRole('button', { name: /제작,/ }).first()).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(page.locator('.game-layout')).toBeFocused();

      await page.keyboard.press('KeyM');
      await page.getByRole('button', { name: '브라우저 저장' }).click();
      await page.getByRole('button', { name: '닫기 (Esc)' }).click();
      await page.reload();
      await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
        timeout: 15_000,
      });
      await page.keyboard.press('KeyM');
      await page.getByRole('button', { name: '저장 불러오기' }).click();
      await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
      await page.keyboard.press('KeyF');
      dialog = page.getByRole('dialog', { name: /대장간/ });
      await expect(dialog).toContainText('재련 조각 13개');
      await expect(dialog).toContainText('남은 제작 0회');
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    });

  test('조각 부족과 가방 만석의 제작 거부 사유를 보이고 제작을 막는다',
    /** 재료가 부족하거나 가방이 가득 찼을 때 사유와 비활성 상태를 확인한다. */
    async ({ page }) => {
      await loadSavedRun(page, makeForgeUiSave({ shards: 0 }));
      await page.keyboard.press('KeyF');
      let dialog = page.getByRole('dialog', { name: /대장간/ });
      const noShardButtons = dialog.getByRole('button', { name: /제작,/ });
      await expect(dialog).toContainText('재련 조각 0개');
      await expect(noShardButtons).toHaveCount(9);
      for (const button of await noShardButtons.all()) await expect(button).toBeDisabled();

      const potion = content.items.get('healing_potion');
      if (!potion) throw new Error('치유 물약 정의가 없습니다.');
      const fullInventory = Array.from({ length: 12 }, /** 서로 다른 물약으로 제작 전 가방을 채운다. */ (_, index) =>
        createBaseItemInstance(potion, `qa-forge-full-bag-${index}`),
      );
      await page.keyboard.press('Escape');
      await page.keyboard.press('KeyM');
      await page.evaluate(/** 만석 상태의 저장으로 바꿔 제작을 다시 시도한다. */ (save) => {
        window.localStorage.setItem('gulmasil:save:v1', save);
      }, makeForgeUiSave({ shards: 18, inventory: fullInventory }));
      await page.getByRole('button', { name: '저장 불러오기' }).click();
      await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
      await page.keyboard.press('KeyF');
      dialog = page.getByRole('dialog', { name: /대장간/ });
      await expect(dialog.getByRole('alert')).toContainText('가방이 가득 찼습니다. 제작 전에 공간을 비우세요.');
      for (const button of await dialog.getByRole('button', { name: /제작,/ }).all()) {
        await expect(button).toBeDisabled();
      }
      await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute('data-rendered-turn', '0');
    });

  test('이미 가진 고유 장비 제작 후보는 중복 안내와 비활성 상태로 표시한다',
    /** 고유 장비를 이미 보유하면 중복 문구와 제작 제한을 함께 보여야 한다. */
    async ({ page }) => {
      const base = createNewRun('qa-gui-forge', content, undefined, 'golden_abyss', 'ranger');
      const floor = base.floors.find(/** 중복 후보를 뽑을 대장간 층을 찾는다. */ (entry) => entry.forge);
      const uniqueOffer = floor?.forge?.offers.find(
        /** 보유 장비와 대조할 고유 등급 제작 제안을 찾는다. */
        (offer) => offer.tier === 'unique');
      const ownedItem = uniqueOffer?.choices[0];
      if (!ownedItem) throw new Error('고유 대장간 후보가 없습니다.');
      const owned = { ...ownedItem, id: 'qa-owned-forge-unique' };
      await loadSavedRun(page, makeForgeUiSave({ inventory: [owned] }));
      await page.keyboard.press('KeyF');

      const dialog = page.getByRole('dialog', { name: /대장간/ });
      const duplicateRow = dialog.locator('.modal-item-row').filter({ hasText: ownedItem.name });
      await expect(duplicateRow).toContainText('이미 보유한 고유 장비입니다.');
      await expect(duplicateRow.getByRole('button', { name: /제작,/ })).toBeDisabled();
    });

  test('키보드 S는 희귀 장비 분해를 확인하고 조각을 갱신한다',
    /** S로 희귀 장비 분해를 확인한 뒤 조각 수와 초점을 확인한다. */
    async ({ page }) => {
      const armor = {
        ...createBaseItemInstance(content.items.get('leather_armor')!, 'qa-keyboard-salvage'),
        rarity: 'rare' as const,
      };
      await loadSavedRun(page, makeForgeUiSave({ shards: 0, inventory: [armor] }));
      await page.keyboard.press('KeyI');
      const dialog = page.getByRole('dialog', { name: /가방/ });
      await expect(dialog).toBeVisible();

      await page.keyboard.press('KeyS');
      await expect(dialog.getByRole('button', { name: /분해 확인/ })).toBeVisible();
      await page.keyboard.press('KeyS');

      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.game-layout')).toBeFocused();
      const shards = page.locator('.stat-row').filter({ hasText: '재련 조각' });
      await expect(shards.locator('strong')).toHaveText('4');
      await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute(
        'data-rendered-turn',
        '0',
      );
      await page.keyboard.press('Escape');
      await expect(page.locator('.game-layout')).toBeFocused();
    });

  test('포인터로 같은 분해 확인을 완료할 수 있다',
    /** 포인터로 분해를 확정한 뒤 게임 화면으로 초점이 돌아와야 한다. */
    async ({ page }) => {
      const armor = {
        ...createBaseItemInstance(content.items.get('leather_armor')!, 'qa-pointer-salvage'),
        rarity: 'rare' as const,
      };
      await loadSavedRun(page, makeForgeUiSave({ shards: 0, inventory: [armor] }));
      const inventoryButton = page.getByRole('button', { name: /^\[I\] 가방/ });
      await inventoryButton.click();
      const dialog = page.getByRole('dialog', { name: /가방/ });
      await dialog.getByRole('button', { name: /분해, 재련 조각 4개/ }).click();
      await dialog.getByRole('button', { name: /분해 확인/ }).click();

      const shards = page.locator('.stat-row').filter({ hasText: '재련 조각' });
      await expect(shards.locator('strong')).toHaveText('4');
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.game-layout')).toBeFocused();
    });

  for (const en of [false, true]) test((en ? 'en ' : 'ko ') + '키보드만으로 가방 만석 보상을 조각으로 바꾸고 0턴을 유지한다',
    /** 한영 메뉴에서 키보드만으로 만석 보상을 조각으로 바꾸고 턴 보존을 확인한다. */
    async ({ page }) => {
      const potionDef = content.items.get('healing_potion');
      if (!potionDef) throw new Error('치유 물약 정의가 없습니다.');
      const fullInventory = Array.from({ length: 12 },
        /** 보상을 받을 빈자리가 없도록 물약 열두 개에 서로 다른 ID를 준다. */
        (_, index) =>
          createBaseItemInstance(potionDef, `qa-full-bag-${index}`),
      );
      await loadSavedRun(
        page,
        makeForgeUiSave({ shards: 0, inventory: fullInventory, hasReward: true }),
        en,
      );

      const rewardButton = page.getByRole('button', { name: en ? 'Choose boss reward' : '보스 보상 선택' });
      await focusWithKeyboard(page, rewardButton);
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: en ? /Boss reward · Mine Guardian/ : /보스 처치 보상/ });
      if (en) await expect(dialog).not.toContainText(/[가-힣]|[a-z]_[a-z]/);
      const shardsButton = dialog.getByRole('button', { name: en ? /Take 8 shards instead of gear/ : /장비 대신 조각 8개 수령/ });
      await focusWithKeyboard(page, shardsButton);
      await page.keyboard.press('Enter');

      await expect(dialog).toHaveCount(0);
      const shards = page.locator('.stat-row').filter({ hasText: en ? 'Forge shards' : '재련 조각' });
      await expect(shards.locator('strong')).toHaveText('8');
      await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute(
        'data-rendered-turn',
        '0',
      );
    });
});
