import { expect, test, type Page } from '@playwright/test';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';

const pack = getNodeContentPack();
const slot = 'gulmasil:adventure:save:v1';

/** 공개 입력으로 완주 또는 사망 직전까지 진행한 원정을 정지 복원한다. */
async function atBoundary(page: Page, scenario: string, hero: string) {
  const escape = scenario === 'deep_campaign';
  const seed = escape ? 'audit-0' : 'journey-0';
  // 2화 journey-0는 규칙 44에서 탈출한다. 패배 저장은 당시 규칙으로 재생하고 재도전은 최신 규칙을 검사한다.
  const rules = escape ? currentClockRules : 42;
  const { inputs, state } = simulateAdventure({ scenario, seed, hero, policy: 'defensive', rules, delay: 0 }, pack, 6000);
  expect(state.game.status).toBe(escape ? 'victory' : 'defeat');
  const last = inputs.at(-1);
  if (!last) throw new Error('원정 입력 누락');
  const initial = startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, rules);
  const result = replayClock(initial, [...inputs.slice(0, -1), { at: last.at, command: 'advance' }], pack);
  if (!result.ok) throw new Error(result.reason);
  await page.evaluate(/** 같은 프로필에 완료 전 저장만 옮긴다. */ ({ key, raw }) => localStorage.setItem(key, raw),
    { key: slot, raw: encodeAdventure(result.state) });
  await page.goto('/?mode=adventure&resume=1');
  await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
}

test('1화 탈출 뒤 2화 패배·재도전·저장 복원에도 첫 완주는 한 번 남는다',
  /** 두 원정의 마지막 구간은 실제 키 입력으로 실행하고 새 도전의 초기 장비와 성장을 비교한다. */
  async ({ page }) => {
    test.setTimeout(120_000);
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.getByRole('button', { name: '모험 시작' }).click();
    await expect(page.locator('.story')).toContainText('공동묘지');
    await expect(page.locator('.story')).not.toContainText('빈 받침대');
    await page.getByText('단축키 보기').press('Space');
    await expect(page.locator('.shortcuts')).toBeVisible();
    await page.reload();
    await expect(page.locator('.story button')).toHaveAttribute('aria-expanded', 'false');
    await atBoundary(page, 'deep_campaign', 'warrior');
    await expect(page.locator('.story')).toContainText('빈 받침대');
    await expect(page.locator('.story')).not.toContainText('보물왕의 보고');
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('e');
    await page.clock.fastForward(300);
    await page.clock.resume();
    await expect(page.locator('.story')).toContainText('보물왕의 보고');
    await page.getByRole('link', { name: /다음 화로/ }).click();
    await page.locator('.story-archive summary').click();
    await page.getByLabel('언어').selectOption('en');
    await expect(page.locator('.story-archive')).toContainText('gold dust');
    await expect(page.locator('.story-archive')).toContainText('Treasure King');
    await page.getByLabel('Language').selectOption('ko');
    await expect(page.locator('#chronicle h2')).toContainText('1/6');
    await expect(page.locator('#journey')).toHaveValue('golden_abyss');
    await expect(page.getByRole('radio', { name: '방패 전사' })).toBeChecked();
    await page.getByText('화염 술사', { exact: true }).click();
    await page.getByLabel('시드').fill('journey-0');
    await page.getByRole('button', { name: '모험 시작' }).click();
    await expect(page.locator('aside')).toContainText('화염 술사 Lv.1');
    await atBoundary(page, 'golden_abyss', 'pyromancer');
    await page.clock.pauseAt(new Date('2026-01-01T00:02:00Z'));
    await page.keyboard.press('p');
    await page.clock.fastForward(350);
    await page.clock.fastForward(350);
    await expect(page.getByRole('heading', { name: '탐험 종료' })).toBeVisible();
    await page.clock.resume();
    await page.getByRole('link', { name: '직업을 골라 재도전' }).click();
    await expect(page.getByRole('radio', { name: '화염 술사' })).toBeChecked();
    await expect(page.locator('#chronicle h2')).toContainText('1/6');
    await page.getByRole('button', { name: '모험 시작' }).click();
    await page.getByText('모험 저장', { exact: true }).click();
    const raw = await page.evaluate(/** 재도전 직후 저장 원문을 읽는다. */ key => localStorage.getItem(key), slot);
    const restored = decodeAdventure(raw ?? '', pack);
    if (!restored) throw new Error('재도전 저장 누락');
    expect(restored.state.rules).toBe(currentClockRules);
    const game = restored.state.game;
    const fresh = createNewRun(game.seed, pack, undefined, 'golden_abyss', 'pyromancer');
    const entrance = startAdventure(fresh, pack).game.player.pos;
    expect(game.player).toEqual({ ...fresh.player, pos: entrance });
    await page.getByText('시작 화면').click();
    await page.reload();
    await expect(page.locator('#chronicle li').first()).toContainText('완주 · 방패 전사');
    await page.getByRole('link', { name: '모험 이어하기' }).click();
    await expect(page.locator('aside')).toContainText('화염 술사 Lv.1');
  });

test('이전 종족 승리와 단기 이력을 구분하고 손상된 모드 기록은 덮어쓰지 않는다',
  /** 이전 이름 기반 기록, 유효하지 않은 조합, 다른 모드 및 반복 승리를 함께 대조한다. */
  async ({ page }) => {
    await page.goto('/');
    const old = { mode: 'adventure', rules: 36, scenario: '지옥 마실', hero: '오크 전사', seed: 'old',
      floor: 10, timeMs: 100, actions: 1, victory: true, result: '탈출 성공' };
    const records = JSON.stringify([
      { ...old, runId: 'first' }, { ...old, runId: 'second' },
      { ...old, runId: 'test', hero: '성기사', scenario: '심연의 시련: 속공 돌파' },
      { ...old, runId: 'unknown', scenario: '황금의 심연: 전설의 보고' },
    ]);
    await page.evaluate(/** 원래 순위표를 새 연대기 생성 전에 넣는다. */
      raw => localStorage.setItem('gulmasil:adventure:history:v1', raw), records);
    await page.reload();
    await expect(page.locator('#chronicle h2')).toContainText('1/6');
    await expect(page.locator('#chronicle li').last()).toContainText('완주 · 오크 전사');
    await expect(page.locator('#chronicle')).not.toContainText('방패 전사');
    await page.getByText('클래식', { exact: true }).click();
    await expect(page.locator('#chronicle h2')).toContainText('0/4');
    await page.evaluate(/** 모드별 유효하지 않은 JSON을 직접 저장해 오류 경계를 확인한다. */
      () => localStorage.setItem('gulmasil:chronicle:classic:v1', 'bad'));
    await page.goto('/?mode=classic');
    await expect(page.getByText('연대기 저장 실패')).toBeVisible();
    expect(await page.evaluate(/** 두 원문을 동시에 읽어 자동 초기화가 없었는지 확인한다. */
      () => [localStorage.getItem('gulmasil:chronicle:classic:v1'), localStorage.getItem('gulmasil:adventure:history:v1')]))
      .toEqual(['bad', records]);
  });

test('좁은 화면의 2화 도입과 현재 위치는 금광에서 시작한다',
  /** 자동 포커스가 의뢰문을 위로 밀어내거나 배경 지형을 목적지로 오인하게 하지 않는다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 });
    await page.goto('/?mode=adventure&scenario=golden_abyss&lang=en');
    await expect(page.getByRole('button', { name: 'Start Adventure' })).toBeFocused();
    await expect(page.locator('.story')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.location header')).toContainText('Gold Mine');
    await expect(page.locator('.story')).not.toContainText('Haeul');
    await page.reload();
    await expect(page.locator('.story button')).toHaveAttribute('aria-expanded', 'false');
  });
