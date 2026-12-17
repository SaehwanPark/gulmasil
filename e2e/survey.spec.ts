import { expect, test } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { surveyRoute } from '../tools/surveyRoute.ts';

test('은광 측량도를 들고 수문을 열면 저장 복원 뒤에도 해결 기록이 남는다',
  /** 측량도를 읽고 수문을 연 뒤 복원해 해결된 단서의 표시를 대조한다. */
  async ({ page }) => {
    const { checkpoints } = surveyRoute('survey-3', true, false);
    const state = checkpoints[1];
    if (!state) throw new Error('수문 앞 기록 누락');
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    await page.evaluate(
      /** 준비한 원정 지점에서 모험 슬롯을 갱신한다. */
      raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(state, 0, 0));
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('i');
    await expect(page.getByRole('article').filter({ hasText: '은광의 측량도' })).toContainText('입구 확인');
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'E 조사', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.clock.fastForward(300);
    await page.clock.fastForward(350);
    await page.keyboard.press('p');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.clock.resume();
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.keyboard.press('i');
    await expect(page.getByRole('article').filter({ hasText: '은광의 측량도' })).toContainText('해결');
    await expect(page.getByRole('button', { name: /수문 열기/ })).toHaveCount(0);
  });

test('주민 제보와 출정 요약을 정지 상태에서 읽고 취소한다',
  /** 정지한 채 주민 제보와 출정 요약을 읽고 화면을 닫을 수 있어야 한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=mist_march&seed=survey-3');
    await expect(page.locator('header')).toContainText('변경의 마을');
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('i');
    const map = page.getByRole('region', { name: '캠페인 지도' });
    for (const name of ['여관 주인', '정찰병', '대장장이']) await expect(map).toContainText(name);
    await expect(map).not.toContainText('옛 수로');
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'A 좌', exact: true }).click();
    await page.clock.fastForward(350);
    await page.keyboard.press('e');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.clock.fastForward(350);
    await expect(page.locator('footer')).toContainText('E 대화 · 여관 주인');
    await page.keyboard.press('e');
    await expect(map.locator('strong')).toHaveText('여관 주인');
    await page.getByRole('button', { name: '닫기 Esc' }).click();
    await expect(map).toHaveCount(0);
  });
