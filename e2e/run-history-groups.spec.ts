import { expect, test } from '@playwright/test';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  buildRunRecord,
  createNewRun,
  HISTORY_SCHEMA_VERSION,
  serializeRunHistory,
  serializeSave,
} from '../src/engine/index.ts';

test('재련 순위표와 이전 규칙의 기록을 키보드와 포인터로 열 수 있다',
  /** 키보드와 포인터로 현재 재련 순위와 옛 규칙 기록을 열고 턴을 확인한다. */
  async ({ page }) => {
    const content = getNodeContentPack();
    const active = createNewRun('현재 런', content, undefined, 'golden_abyss', 'warrior');
    const forgeFirst = buildRunRecord(
      { ...active, runId: 'forge-first', seed: 'forge-seed-first', status: 'victory', turn: 100 },
      content,
    );
    const forgeSecond = buildRunRecord(
      { ...active, runId: 'forge-second', seed: 'forge-seed-second', status: 'victory', turn: 130 },
      content,
    );
    const legacy = buildRunRecord(
      {
        ...active,
        runId: 'legacy',
        seed: 'legacy-seed',
        version: '1.7.0',
        reforgeEnabled: false,
        status: 'victory',
        turn: 50,
      },
      content,
    );
    if (!forgeFirst || !forgeSecond || !legacy) throw new Error('종료 기록 fixture가 필요합니다.');

    await page.addInitScript(/** 활성 저장과 다른 규칙의 기록을 한 브라우저에 준비한다. */ ({ activeSave, history }) => {
      localStorage.setItem('gulmasil:save:v1', activeSave);
      localStorage.setItem('gulmasil:history:v1', history);
    }, {
      activeSave: serializeSave(active),
      history: serializeRunHistory({
        schemaVersion: HISTORY_SCHEMA_VERSION,
        records: [forgeFirst, forgeSecond, legacy],
      }),
    });
    await page.goto('/?mode=classic');
    await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute('data-renderer-status', 'ready');
    await page.keyboard.press('KeyM');
    await page.getByRole('button', { name: '저장 불러오기' }).click();
    const viewport = page.locator('.dungeon-viewport-frame');

    await page.keyboard.press('Shift+H');
    const rows = page.locator('.history-table tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('100');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('morgue-detail')).toContainText('forge-seed-second');
    await page.keyboard.press('Escape');

    const previousRules = page.getByRole('button', { name: /이전 규칙/ });
    await previousRules.focus();
    await previousRules.press('Enter');
    await expect(previousRules).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(1);
    await rows.first().dblclick();
    await expect(page.getByTestId('morgue-detail')).toContainText('legacy-seed');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('#run-history-title')).toBeHidden();
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
  });
