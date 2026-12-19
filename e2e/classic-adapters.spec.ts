import { expect, test, type Page } from '@playwright/test';
import { chooseActionForPolicy } from '../tools/playtest.ts';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { deserializeSave, type GameState } from '../src/engine/index.ts';

/**
 * 메뉴에서 클래식을 저장한 뒤 그 원문을 엔진으로 복원한다.
 * @throws 저장이 없거나 해독할 수 없으면 중단한다.
 */
async function saveRun(page: Page): Promise<GameState> {
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: '브라우저 저장' }).click();
  await page.getByRole('button', { name: '닫기 (Esc)' }).click();
  const raw = await page.evaluate(
    /** 클래식 저장 키의 직렬화된 값을 읽는다. */
    () => window.localStorage.getItem('gulmasil:save:v1'));
  if (!raw) throw new Error('저장 결과가 없습니다');
  const loaded = deserializeSave(raw);
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.state;
}

test('브라우저 명령과 공통 세션은 거부와 대기 뒤 같은 상태를 저장한다',
  /** 거부된 명령과 대기 후 브라우저 저장을 같은 입력의 공통 세션과 대조한다. */
  async ({ page }) => {
    await page.goto('/?mode=classic');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready');
    const initial = await saveRun(page);
    const session = new GameSession('unused', getNodeContentPack());
    expect(session.loadSave(JSON.stringify(initial)).ok).toBe(true);

    const wait = session.act({ type: 'wait' });
    expect(wait.ok).toBe(true);
    await page.keyboard.press('Period');
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(initial.turn + 1));

    const rejected = session.act({ type: 'descend' });
    expect(rejected.ok).toBe(false);
    await page.keyboard.press('Enter');
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(initial.turn + 1));

    expect(session.act({ type: 'wait' }).ok).toBe(true);
    await page.keyboard.press('Period');
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(initial.turn + 2));
    expect(await saveRun(page)).toEqual(session.exportState());
  });

test('비용이 부족한 조우도 번호와 사유를 유지하고 두 번째 선택으로 진행한다',
  /** 실제 4층 조우를 저장한 뒤 두 번 누르기와 Enter·숫자 키가 턴과 선택을 바꾸는 범위를 확인한다. */
  async ({ page }) => {
    const session = new GameSession('audit-7', getNodeContentPack(), undefined, 'deep_campaign', 'warrior');
    const options = { pursuit: {} };
    let view = session.observe();
    for (let i = 0; i < 400 && view.status === 'playing' && view.encounterHere?.defId !== 'abandoned_forge'; i++) {
      chooseActionForPolicy(view, 'defensive', session, options);
      view = session.observe();
    }
    expect(view.encounterHere?.defId).toBe('abandoned_forge');
    await page.goto('/');
    await page.evaluate(/** 현재 조우까지 실행한 저장 원문만 옮긴다. */
      raw => localStorage.setItem('gulmasil:save:v1', raw), session.exportSave());
    await page.goto('/?mode=classic&resume=1&lang=en');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(view.turn));
    await page.keyboard.press('f');
    const choices = page.getByRole('listbox', { name: 'Encounter options' }).getByRole('option');
    await expect(choices.first()).toContainText('Not enough stamina');
    await page.keyboard.press('f');
    await expect(choices).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(view.turn));
    await page.keyboard.press('f');
    await expect(choices.first()).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Confirm (Enter)' })).toBeDisabled();
    await choices.first().dblclick({ force: true });
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(choices.nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('1');
    await expect(choices.first()).toHaveAttribute('aria-selected', 'true');
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(view.turn));
    await page.keyboard.press('2');
    await expect(choices).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', String(view.turn + 1));
  });
