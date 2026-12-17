import { allowShortScenarios } from './shortScenario.ts';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  createNewRun,
  serializeSave,
  type EquipmentItemInstance,
  type GameState,
  type ItemInstance,
} from '../src/engine/index.ts';

test.beforeEach(allowShortScenarios);

const content = getNodeContentPack();

/**
 * 실제 Tab 이동으로 목표 컨트롤을 찾는다.
 * @throws 80회 안에 초점이 닿지 않으면 실패한다.
 */
async function focusWithKeyboard(page: Page, locator: Locator): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (await locator.evaluate(
      /** 페이지에서 현재 초점과 검사 요소가 일치하는지 본다. */
      (element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab 키로 목표 컨트롤에 포커스를 이동하지 못했습니다.');
}

/** 가방·상점·보상·적 가시성을 선택해 클래식 장비 비교 화면용 저장을 만든다. */
function makeEquipmentUiSave(options: {
  readonly hasShop?: boolean;
  readonly hasReward?: boolean;
  readonly inventorySize?: number;
  readonly unlimitedInventory?: boolean;
  readonly gold?: number;
  readonly soldOutPotion?: boolean;
  readonly inventory?: readonly ItemInstance[];
  readonly hasVisibleEnemy?: boolean;
} = {}): string {
  const base = createNewRun('l1-browser-equipment', content, undefined, 'crypt_relic', 'warrior');
  const potion = {
    ...createBaseItemInstance(content.items.get('healing_potion')!, 'owned-potion'),
    kind: 'consumable',
    manaAmount: 3,
    cleansesStatuses: true,
    description: 'HP 회복, MP 회복, 상태 이상 해제.',
  } satisfies ItemInstance;
  const manaPotion = {
    ...createBaseItemInstance(content.items.get('mana_potion')!, 'owned-mana-potion'),
    kind: 'consumable',
  } satisfies ItemInstance;
  const armor = {
    ...createBaseItemInstance(content.items.get('leather_armor')!, 'owned-armor'),
    kind: 'armor',
    defenseBonus: 2,
  } satisfies EquipmentItemInstance;
  const bow = {
    ...createBaseItemInstance(content.items.get('hunting_bow')!, 'owned-bow'),
    kind: 'weapon',
    range: 7,
    onHitStatusId: 'poisoned',
    onHitStatusChance: 0.5,
    onHitStatusDuration: 3,
    shootPierceCount: 1,
    aoeRadiusBonus: 1,
    rarity: 'rare',
  } satisfies EquipmentItemInstance;
  const templates: readonly ItemInstance[] = [armor, potion, bow, manaPotion];
  const targetInventorySize = options.inventorySize ?? 4;
  const inventory = Array.from({ length: targetInventorySize },
    /** 물품 네 종류를 순환하며 추가 물품에는 고유 ID를 부여한다. */
    (_, index) => {
      const template = templates[index % templates.length]!;
      return {
        ...template,
        id: index < templates.length ? template.id : `owned-extra-${index + 1}`,
      };
    });

  const floorIndex = base.currentFloor - 1;
  const floor = base.floors[floorIndex]!;
  const playerPos = base.player.pos;
  const shopPotion = {
    ...potion,
    id: 'shop-potion',
    name: '상점의 회복 물약',
  };
  const shopBow = {
    ...bow,
    id: 'shop-bow',
    name: '상점의 사냥용 활',
  };
  const shop = options.hasShop
    ? {
        id: 'l1-test-shop',
        name: '시험 상점',
        pos: playerPos,
        stock: [
          { item: shopPotion, price: 20, sold: options.soldOutPotion ?? false },
          { item: shopBow, price: 120, sold: false },
        ],
      }
    : undefined;
  const enemyPosition = options.hasVisibleEnemy
    ? [
        { x: playerPos.x - 1, y: playerPos.y },
        { x: playerPos.x + 1, y: playerPos.y },
        { x: playerPos.x, y: playerPos.y - 1 },
        { x: playerPos.x, y: playerPos.y + 1 },
      ].find(/** 거래를 막을 적을 놓기 좋은 인접 바닥을 찾는다. */ ({ x, y }) => floor.map.tiles[y]?.[x] === 'floor')
    : undefined;
  const visibleEnemy = options.hasVisibleEnemy ? floor.enemies[0] : undefined;
  if (options.hasVisibleEnemy && (!enemyPosition || !visibleEnemy)) {
    throw new Error('상점 거부 테스트용 시야 내 적을 만들 수 없습니다.');
  }
  const updatedFloor = {
    ...floor,
    enemies: enemyPosition && visibleEnemy
      ? [{ ...visibleEnemy, id: 'qa-visible-shop-enemy', pos: enemyPosition }]
      : [],
    shop,
    explored: floor.explored.map(/** 플레이어 위치를 탐색 기억에 넣을 행을 복제한다. */ (row, y) =>
      row.map(/** 이미 본 칸을 유지하고 현재 칸만 추가한다. */ (wasExplored, x) =>
        x === playerPos.x && y === playerPos.y ? true : wasExplored,
      ),
    ),
  };
  const rewardChoice = createBaseItemInstance(
    content.items.get('queen_venom_fang')!,
    'reward-venom-fang',
  );
  const state: GameState = {
    ...base,
    visible: Array.from({ length: floor.map.height }, /** 시험 층 크기에 맞춰 현재 시야를 구성한다. */ (_, y) =>
      Array.from({ length: floor.map.width }, /** 지정한 위협 위치만 보이는 것으로 둔다. */ (_, x) =>
        Boolean(enemyPosition && x === enemyPosition.x && y === enemyPosition.y),
      ),
    ),
    player: {
      ...base.player,
      gold: options.gold ?? 500,
      inventory: options.inventory ?? inventory,
    },
    floors: base.floors.map(/** 플레이어가 있는 층만 상점과 물품 설정에 맞게 교체한다. */ (entry, index) =>
      index === floorIndex ? updatedFloor : entry,
    ),
    pendingBossReward: options.hasReward
      ? {
          bossId: 'queen-test',
          bossName: '시험 여왕',
          choices: [rewardChoice],
        }
      : undefined,
    unlimitedInventory: options.unlimitedInventory ?? false,
  };
  return serializeSave(state);
}

/** 메뉴로 시험 저장을 불러와 렌더러의 0턴 표시까지 기다린다. */
async function loadSavedUiRun(page: Page, savedRun: string): Promise<void> {
  await page.addInitScript(/** 앱 시작 전 브라우저에 클래식 저장을 넣는다. */ (save) => {
    window.localStorage.setItem('gulmasil:save:v1', save);
  }, savedRun);
  await page.goto('/?mode=classic');
  const viewport = page.locator('.dungeon-viewport-frame');
  await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
    timeout: 15_000,
  });
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: '저장 불러오기' }).click();
  await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
  await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
}

test.describe('L1 장착 프리뷰와 아이템 인터페이스', /** 가방·거래·보상의 공통 미리보기와 키보드 탐색을 확인한다. */ () => {
  test('가방은 소모품 우선 표시, 같은 키 순서의 ID 선택, 실제 프리뷰와 0턴 탐색을 유지한다',
    /** 소모품 정렬과 단축키로 선택한 실물의 비교 정보가 턴 소모 없이 일치해야 한다. */
    async ({
      page,
    }) => {
      await loadSavedUiRun(page, makeEquipmentUiSave());
      const viewport = page.locator('.dungeon-viewport-frame');
      await page.keyboard.press('KeyI');

      const dialog = page.getByRole('dialog', { name: /가방/ });
      const options = dialog.getByRole('option');
      await expect(options).toHaveCount(4);
      await expect(options.nth(0)).toContainText('[a]');
      await expect(options.nth(0)).toContainText('치유 물약');
      await expect(options.nth(1)).toContainText('[b]');
      await expect(options.nth(1)).toContainText('마나 물약');
      await expect(options.nth(2)).toContainText('[c]');
      await expect(options.nth(2)).toContainText('가죽 갑옷');

      await page.keyboard.press('KeyC');
      await expect(options.nth(2)).toHaveClass(/selected/);
      await options.nth(3).click();
      await expect(options.nth(3)).toHaveClass(/selected/);
      const details = dialog.locator('.modal-action-bar .item-preview-details');
      await focusWithKeyboard(page, details.locator('summary'));
      await page.keyboard.press('Enter');
      await expect(details).toHaveAttribute('open', '');
      await expect(dialog.locator('.modal-action-bar')).toContainText('기본 사격 가능');
      await expect(dialog.locator('.modal-action-bar')).toContainText(/원거리 위력 \d+→\d+ \([+-]\d+\)/);
      await expect(dialog.locator('.modal-action-bar')).toContainText('상태 이상');
      await expect(dialog.locator('.modal-action-bar')).toContainText('효과 획득');

      await page.setViewportSize({ width: 540, height: 720 });
      expect(
        await page.evaluate(
          /** 가방 표시가 문서 가로폭을 넘겼는지 검사한다. */
          () => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.game-layout')).toBeFocused();
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    });

  test('상점 양쪽 목록은 두 분류와 복합 효과를 보여 주고 구매·판매 뒤 포커스를 유지한다',
    /** 상점의 구매·판매 목록에서 분류와 복합 효과, 거래 직후 초점을 확인한다. */
    async ({
      page,
    }) => {
      await loadSavedUiRun(page, makeEquipmentUiSave({ hasShop: true }));
      const viewport = page.locator('.dungeon-viewport-frame');
      await page.getByRole('button', { name: '상점 (F)' }).click();
      const dialog = page.locator('.shop-modal');
      await expect(dialog).toBeVisible();

      const cards = dialog.locator('.morgue-card');
      await expect(cards.nth(0)).toContainText('소모품 (1)');
      await expect(cards.nth(0)).toContainText('장비 (1)');
      await expect(cards.nth(0)).toContainText('HP +10 회복 · MP +3 회복 · 상태 이상 해제');
      await expect(cards.nth(0)).toContainText('구매 (20G)');
      await expect(cards.nth(1)).toContainText('소모품 (2)');
      await expect(cards.nth(1)).toContainText('장비 (2)');
      await expect(cards.nth(0)).toContainText('구매 (120G)');
      await expect(cards.nth(0)).toContainText('희귀');

      await page.setViewportSize({ width: 600, height: 720 });
      expect(
        await page.evaluate(
          /** 상점 양쪽 목록이 화면 밖으로 넘치는지 본다. */
          () => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
      await dialog.getByRole('button', { name: '구매 (20G)' }).click();
      await expect(page.locator('.status-banner')).toContainText('아이템을 구매했습니다 (0턴)');
      await expect(cards.nth(1)).toContainText('내 가방 (5/12)');
      expect(
        await dialog.evaluate(
          /** 구매한 뒤 초점이 지정 영역 안에 있는지 본다. */
          (element) => element.contains(document.activeElement)),
      ).toBe(true);

      await cards.nth(1).getByRole('button', { name: /판매 \(/ }).first().click();
      await expect(page.locator('.status-banner')).toContainText('아이템을 판매했습니다 (0턴)');
      await expect(cards.nth(1)).toContainText('내 가방 (4/12)');
      expect(
        await dialog.evaluate(
          /** 판매한 뒤에도 초점이 지정 영역에 남는지 본다. */
          (element) => element.contains(document.activeElement)),
      ).toBe(true);
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    });

  test('상점은 품절·잔액 부족·가방 만석의 사유와 비활성 구매를 표시한다',
    /** 품절·만석·잔액 부족과 적 노출 때의 거부 안내와 거래 버튼을 비교한다. */
    async ({ page }) => {
      await loadSavedUiRun(
        page,
        makeEquipmentUiSave({
          hasShop: true,
          inventorySize: 12,
          soldOutPotion: true,
        }),
      );
      await page.keyboard.press('KeyF');
      let dialog = page.getByRole('dialog', { name: /시험 상점/ });
      await expect(dialog.getByRole('button', { name: '품절' })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: '120G (가득)' })).toBeDisabled();
      await expect(dialog).toContainText('내 가방 (12/12)');
      await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute(
        'data-rendered-turn',
        '0',
      );

      await page.keyboard.press('Escape');
      await page.keyboard.press('KeyM');
      await page.evaluate(/** 골드가 없는 저장으로 바꿔 가격별 부족 표시를 검사한다. */ (save) => {
        window.localStorage.setItem('gulmasil:save:v1', save);
      }, makeEquipmentUiSave({ hasShop: true, gold: 0 }));
      await page.getByRole('button', { name: '저장 불러오기' }).click();
      await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
      await page.keyboard.press('KeyF');
      dialog = page.getByRole('dialog', { name: /시험 상점/ });
      await expect(dialog.getByRole('button', { name: '20G (부족)', exact: true })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: '120G (부족)', exact: true })).toBeDisabled();
      await expect(dialog).toContainText('보유 골드: 0G');

      await page.keyboard.press('Escape');
      await page.keyboard.press('KeyM');
      await page.evaluate(/** 적이 보이는 상점 저장으로 바꿔 거래를 제한한다. */ (save) => {
        window.localStorage.setItem('gulmasil:save:v1', save);
      }, makeEquipmentUiSave({ hasShop: true, hasVisibleEnemy: true }));
      await page.getByRole('button', { name: '저장 불러오기' }).click();
      await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
      await page.keyboard.press('KeyF');
      dialog = page.getByRole('dialog', { name: /시험 상점/ });
      await expect(dialog.getByRole('alert')).toContainText('적이 시야에 있을 때는 상점 거래를 할 수 없습니다.');
      await expect(dialog.getByRole('button', { name: '구매 (20G)', exact: true })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: /판매 \(/ }).first()).toBeDisabled();
    });

  test('키보드 F와 Enter로 상점 구매·판매를 완료하고 0턴을 유지한다',
    /** F와 Enter로 매매를 마치고 렌더러가 같은 턴을 유지해야 한다. */
    async ({ page }) => {
      await loadSavedUiRun(page, makeEquipmentUiSave({ hasShop: true }));
      const viewport = page.locator('.dungeon-viewport-frame');
      await page.keyboard.press('KeyF');
      const dialog = page.getByRole('dialog', { name: /시험 상점/ });
      const buyButton = dialog.getByRole('button', { name: '구매 (20G)', exact: true });
      await focusWithKeyboard(page, buyButton);
      await page.keyboard.press('Enter');
      await expect(page.locator('.status-banner')).toContainText('아이템을 구매했습니다 (0턴)');
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

      const sellButton = dialog.locator('.morgue-card').nth(1).getByRole('button', { name: /판매 \(/ }).first();
      await focusWithKeyboard(page, sellButton);
      await page.keyboard.press('Enter');
      await expect(page.locator('.status-banner')).toContainText('아이템을 판매했습니다 (0턴)');
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    });

  test('빈 섹션과 무제한 가방의 12개 초과 항목을 방향키로 탐색한다',
    /** 빈 가방의 두 분류와 단축키 범위 밖 13번째 항목까지의 이동을 점검한다. */
    async ({ page }) => {
      await loadSavedUiRun(page, makeEquipmentUiSave({ inventorySize: 0 }));
      await page.keyboard.press('KeyI');
      let dialog = page.getByRole('dialog', { name: /가방/ });
      await expect(dialog).toContainText('소모품 (0)');
      await expect(dialog).toContainText('장비 (0)');
      await expect(dialog.getByText('없음')).toHaveCount(2);
      await page.keyboard.press('Escape');

      await page.reload();
      await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute('data-renderer-status', 'ready');
      await page.keyboard.press('KeyM');
      await page.getByRole('button', { name: '저장 불러오기' }).click();
      await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
      // Load a separate unlimited fixture without changing any game rules during the UI journey.
      await page.evaluate(/** 물품 열세 개가 있는 무제한 가방 저장으로 전환한다. */ (save) => {
        window.localStorage.setItem('gulmasil:save:v1', save);
      }, makeEquipmentUiSave({ inventorySize: 13, unlimitedInventory: true }));
      await page.keyboard.press('KeyM');
      await page.getByRole('button', { name: '저장 불러오기' }).click();
      await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
      await page.keyboard.press('KeyI');
      dialog = page.getByRole('dialog', { name: /가방/ });
      const options = dialog.getByRole('option');
      await expect(dialog.locator('#inventory-modal-title')).toContainText('13/∞');
      await expect(options).toHaveCount(13);
      await expect(options.nth(12)).toContainText('[↑↓]');
      await expect(options.nth(12)).not.toContainText('[m]');
      for (let index = 0; index < 12; index += 1) {
        await page.keyboard.press('ArrowDown');
      }
      await expect(options.nth(12)).toHaveClass(/selected/);
      await expect.poll(/** 방향키 선택 뒤 물품 목록이 스크롤될 때까지 확인한다. */ () =>
        dialog.locator('.modal-item-list').evaluate(/** 목록 상단에서 이동한 픽셀을 읽는다. */ (element) => element.scrollTop),
      ).toBeGreaterThan(0);
      await page.keyboard.press('KeyM');
      await expect(page.locator('#game-menu-title')).toHaveCount(0);
      await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute(
        'data-rendered-turn',
        '0',
      );
    });

  test('보상은 같은 장비 프리뷰를 쓰고 닫기·수령 모두 포커스와 턴을 보존한다',
    /** 보상 비교 후 닫기와 수령이 각각 초점과 턴을 유지하는지 확인한다. */
    async ({ page }) => {
      await loadSavedUiRun(page, makeEquipmentUiSave({ hasReward: true }));
      const viewport = page.locator('.dungeon-viewport-frame');
      const rewardButton = page.getByRole('button', { name: '보스 보상 선택' });
      await rewardButton.click();
      const dialog = page.getByRole('dialog', { name: /보스 처치 보상/ });
      await expect(dialog).toContainText('고유');
      await dialog.locator('.item-preview-details > summary').click();
      await expect(dialog).toContainText('효과');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.game-layout')).toBeFocused();

      await rewardButton.click();
      await dialog.getByRole('button', { name: '선택 획득' }).click();
      await expect(page.locator('.status-banner')).toContainText('보상');
      await expect(page.locator('.game-layout')).toBeFocused();
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    });

  test('보상 후보가 소지 장비와 같으면 중복 안내를 프리뷰와 함께 제공한다',
    /** 보유 장비와 겹치는 보상에 중복 안내와 비교 정보가 함께 나와야 한다. */
    async ({ page }, testInfo) => {
      const duplicate = createBaseItemInstance(
        content.items.get('queen_venom_fang')!,
        'owned-reward-duplicate',
      );
      await loadSavedUiRun(
        page,
        makeEquipmentUiSave({ hasReward: true, inventory: [duplicate] }),
      );
      const viewport = page.locator('.dungeon-viewport-frame');
      await page.getByRole('button', { name: '보스 보상 선택' }).click();
      const dialog = page.getByRole('dialog', { name: /보스 처치 보상/ });
      const candidate = dialog.locator('.modal-item-row');
      await expect(candidate).toContainText('이미 보유한 장비와 같은 효과·옵션입니다.');
      await expect(candidate.getByRole('button', { name: '선택 획득' })).toBeEnabled();
      await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
      if (process.env.QA_GUI_SCREENSHOTS === '1') {
        await page.screenshot({ path: testInfo.outputPath('reward-duplicate.png') });
      }
    });
});
