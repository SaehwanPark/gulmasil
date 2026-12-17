import { allowShortScenarios } from './shortScenario.ts';
import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { createExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createBaseItemInstance, createNewRun } from '../src/engine/index.ts';

test.beforeEach(allowShortScenarios);

test('모험 가방에서 정지하고 물약을 예약해 재개 후 한 번만 사용한다',
  /** 가방에서 정지한 채 물약 사용을 예약하고 재개해 한 병만 쓰는지 확인한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure');
    await expect(page.getByText('탐험 시작')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('i');
    const pack = page.getByRole('dialog', { name: '가방' });
    await expect(pack).toContainText('치유 물약');
    await page.keyboard.press('p');
    await page.clock.fastForward(1000);
    await expect(page.locator('header')).toContainText('0.0 s');
    await pack.getByText('사용 예약').click();
    await expect(pack).toBeHidden();
    await expect(page.getByText(/한 행동 예약됨/)).toBeVisible();
    await page.keyboard.press('p');
    await page.clock.fastForward(200);
    await page.getByRole('button', { name: 'I 가방', exact: true }).click();
    await expect(pack).toContainText('가방 0/');
    await page.keyboard.press('Escape');
    await expect(page.getByText('탐험 계속')).toBeFocused();
  });

test('성기사의 철퇴는 기본 근접의 중량 범위와 주기를 표시한다',
  /** 성기사 철퇴의 근접 범위와 주기를 교체할 장비의 수치와 비교한다. */
  async ({ page }) => {
    const content = getNodeContentPack();
    const game = createNewRun('travel-1', content, undefined, 'deep_gauntlet', 'paladin');
    const spear = content.items.get('steel_spear');
    if (!spear) throw new Error('강철 창 정의 누락');
    const inventory = [...game.player.inventory, createBaseItemInstance(spear, 'comparison')];
    const clock = createExperimentalClock({ ...game, player: { ...game.player, inventory } });
    await page.addInitScript(
      /** 철퇴를 든 성기사의 저장을 모험 슬롯에 준비한다. */
      raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(clock, 0, 0));
    await page.goto('/?mode=adventure&resume=1');
    await page.getByText('저장된 모험 · 일시 정지').waitFor();
    await page.keyboard.press('i');
    const pack = page.getByRole('dialog', { name: '가방' });
    await expect(pack).toContainText('중량 · 거리 1.45칸 · 폭 120° · 타격 360ms · 주기 900ms');
    await expect(pack.locator('article .melee-comparison')).toHaveCount(1);
    await expect(pack.locator('article').filter({ hasText: '강철 창' })).toContainText(
      '교체 후 · 표준 · 거리 1.2칸 · 폭 80° · 타격 200ms · 주기 600ms');
  });

test('12칸 제한에서 발밑 물건을 하나 교환하고 다음 물건은 Esc로 남긴다',
  /** 가방이 가득 차면 첫 물품을 교환하고 둘째는 Esc로 남길 수 있어야 한다. */
  async ({ page }) => {
    const game = createNewRun('travel-1', getNodeContentPack(), undefined, 'deep_gauntlet');
    const potion = game.player.inventory[0];
    if (!potion) throw new Error('시작 물약 누락');
    const inventory = Array.from({ length: 12 },
      /** 가방 열두 칸을 서로 다른 ID의 물약으로 채운다. */
      (_, index) => ({ ...potion, id: 'bag-' + index }));
    const pos = { x: game.player.pos.x - 1, y: game.player.pos.y - 1 };
    const groundItems = ['첫 물약', '둘째 물약'].map(
      /** 같은 위치의 두 물약을 이름과 ID로 구별한다. */
      name => ({ pos, item: { ...potion, id: name, name } }));
    const clock = createExperimentalClock({ ...game, player: { ...game.player, inventory },
      floors: game.floors.map(
        /** 첫 층에만 순서가 정해진 교환 대상을 놓는다. */
        (floor, index) => index ? floor : { ...floor, groundItems }) });
    await page.addInitScript(
      /** 교환 직전 상태를 앱이 읽을 수 있게 저장한다. */
      raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(clock, -Math.PI / 4, 0));
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&resume=1');
    const limit = page.getByRole('checkbox', { name: '가방 12칸 제한' });
    await expect(limit).not.toBeChecked();
    await limit.check();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('w');
    await page.clock.fastForward(200);
    const dialog = page.getByRole('dialog', { name: '가방이 가득 찼습니다' });
    await expect(dialog.getByRole('heading')).toHaveText('첫 물약');
    await dialog.getByRole('button', { name: /내려놓고 획득/ }).first().click();
    await expect(dialog.getByRole('heading')).toHaveText('둘째 물약');
    await page.keyboard.press('Escape');
    await expect(page.getByText('탐험 계속')).toBeFocused();
    await page.keyboard.press('i');
    await expect(page.getByRole('dialog')).toContainText('가방 12/12');
    await expect(page.getByRole('button', { name: /줍기 예약/ })).toContainText('둘째 물약, 치유 물약');
  });
