import { allowShortScenarios } from './shortScenario.ts';
import { expect, test, type Page } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { createExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov, createNewRun, mergeExplored, type Coord, type GameState } from '../src/engine/index.ts';

test.beforeEach(allowShortScenarios);

// 상호작용 위치에 배치하며 전투와 무관한 선택·취소를 확인한다.
/**
 * 지정한 지역과 좌표에서 전투를 제외한 저장을 넣고 정지 복원을 기다린다.
 * @throws 해당 깊이의 지역이 없으면 실패한다.
 */
async function loadAt(page: Page, game: GameState, depth: number, pos: Coord) {
  const current = game.floors[depth - 1];
  if (!current) throw new Error('대상 지역 누락');
  const visible = computeFov(current.map, pos, game.player.fovRadius);
  const clock = createExperimentalClock({ ...game, visible, currentFloor: depth, maxFloorReached: depth,
    player: { ...game.player, pos }, floors: game.floors.map(
      /** 현재 지역에서만 적을 비우고 새 시야를 기억에 더한다. */
      floor => floor === current
        ? { ...floor, enemies: [], explored: mergeExplored(floor.explored, visible) } : floor) });
  await page.addInitScript(
    /** 페이지 시작 전에 모험 저장 슬롯을 준비한다. */
    raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(clock, 0, 0));
  await page.goto('/?mode=adventure&resume=1');
  await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
}

test('잊힌 왕국의 편도 경고는 취소할 수 있고 확정 뒤 재개해야 이동한다',
  /** 편도 경고를 취소한 뒤 재확정하고 재개 시점의 지역 변화를 확인한다. */
  async ({ page }) => {
    const pack = getNodeContentPack();
    const game = startAdventure(createNewRun('audit-0', pack, undefined, 'forgotten_kingdom'), pack).game;
    const gate = game.floors[0]?.portals?.find(/** 입구에서 광산 상층으로 떠날 포탈을 찾는다. */ p => p.targetNodeId === 'fk_mine_1');
    if (!gate?.oneWayWarning) throw new Error('광산 경고 누락');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await loadAt(page, game, 1, gate.pos);
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('e');
    await expect(page.getByRole('article').filter({ hasText: '운반로' })).toContainText('금화·무기');
    await expect(page.getByRole('article').filter({ hasText: '회랑 매복' })).toContainText('성물·방어구');
    const route = page.getByRole('article').filter({ hasText: '발밑' });
    await route.getByText('편도 경로 확인').click();
    await expect(route.getByRole('alert')).toHaveText(gate.oneWayWarning);
    await route.getByText('취소').click();
    await expect(route.getByRole('alert')).toHaveCount(0);
    await route.getByText('편도 경로 확인').click();
    await route.getByText('편도 이동 확정').click();
    await expect(page.locator('header')).toContainText('왕국 입구');
    await page.keyboard.press('p');
    await page.clock.fastForward(350);
    await expect(page.locator('header')).toContainText('버려진 광산 상층');
  });

test('황금의 심연 대장간에서 제작한 장비는 확인 후 분해한다',
  /** 심연의 대장간에서 제작과 분해 확인을 거쳐 조각 잔량을 본다. */
  async ({ page }) => {
    const game = createNewRun('audit-0', getNodeContentPack(), undefined, 'golden_abyss');
    const floor = game.floors.find(/** 시험할 대장간이 있는 첫 층을 고른다. */ f => f.forge);
    const offer = floor?.forge?.offers[0];
    const item = offer?.choices[0];
    if (!floor?.forge || !offer || !item) throw new Error('대장간 후보 누락');
    await loadAt(page, { ...game, reforgeShards: offer.cost }, floor.depth, floor.forge.pos);
    await page.keyboard.press('e');
    await page.getByRole('button', { name: item.name + ' · 제작' }).first().click();
    await expect(page.getByText('대장간 · 남은 제작 0회')).toBeVisible();
    const owned = page.getByRole('article').filter({ hasText: item.name });
    await owned.getByText(/^분해 ·/).click();
    await owned.getByText(/^분해 확인/).click();
    await expect(owned).toHaveCount(0);
    await expect(page.locator('.pack-top')).toContainText(/재련 조각 [1-9]/);
  });

test('제단은 시간을 멈추지 않고 직접 선택하거나 취소한다',
  /** 제단 선택과 취소 중 시간이 흐르고 체력에 결과가 반영되는지 본다. */
  async ({ page }) => {
    const game = createNewRun('audit-0', getNodeContentPack(), undefined, 'deep_gauntlet');
    const shrine = game.floors[0]?.encounters.find(/** 피의 제단 위치를 찾아 시작점으로 쓴다. */ e => e.defId === 'blood_shrine');
    if (!shrine) throw new Error('제단 누락');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await loadAt(page, game, 1, shrine.pos);
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('e');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /피를 바친다/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('canvas')).toBeFocused();
    await page.keyboard.press('e');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /무시하고 지나간다/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.clock.fastForward(150);
    await expect(page.locator('footer')).not.toContainText(shrine.name);
    await expect(page.locator('aside')).toContainText('HP ' + game.player.hp + ' /');
  });
