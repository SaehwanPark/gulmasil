import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';

for (const lang of ['ko', 'en']) {
  test('이전 원정에서 숨은 지도 키를 확인하고 교환을 취소하거나 적용한다 · ' + lang,
    /** 실제로 이전 규칙을 복원한 뒤 공통 설정을 공유하는 전장으로 옮긴다. */
    async ({ page }) => {
      const pack = getNodeContentPack();
      const state = startAdventure(createNewRun('parity-1', pack, undefined, 'deep_campaign'), pack, 55);
      await page.addInitScript(/** 원정 슬롯에 정지 복원할 상태를 둔다. */
        raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(state));
      await page.goto('/?mode=adventure&resume=1&lang=' + lang);
      const ko = lang === 'ko';
      const open = page.getByRole('button', { name: ko ? '도움말·설정' : 'Help and settings' });
      const dialog = page.locator('dialog.options');
      const forward = dialog.getByLabel(ko ? '전진' : 'Forward', { exact: true });
      await open.click();
      await expect(dialog).not.toContainText(/착지|landing/);
      await forward.selectOption('KeyM');
      await expect(dialog.getByRole('status')).toContainText(ko ? '큰 전장 지도 키 변경 · M → W' : 'Full field map changes from M to W');
      await dialog.getByRole('button', { name: ko ? '취소' : 'Cancel' }).click();
      await open.click();
      await expect(forward).toHaveValue('KeyW');
      await forward.selectOption('KeyM');
      await dialog.getByRole('button', { name: ko ? '적용' : 'Apply' }).click();
      await page.goto('/?mode=adventure&scenario=hell_stroll&hero=warrior&seed=parity-1&lang=' + lang);
      await page.locator('.pause').waitFor();
      await page.keyboard.press('w');
      await expect(page.locator('dialog.atlas')).toBeVisible();
    });
}
