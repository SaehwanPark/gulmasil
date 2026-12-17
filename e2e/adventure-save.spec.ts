import { allowShortScenarios } from './shortScenario.ts';
import { expect, test } from '@playwright/test';

test.beforeEach(allowShortScenarios);

test('이동 중 저장을 첫 화면에서 정지 복원하고 기존 클래식 데이터는 유지한다',
  /** 이동 도중 저장한 모험을 첫 화면에서 다시 열어 정지 상태와 클래식 슬롯 보존을 확인한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=travel-1');
    await page.getByText('탐험 시작').waitFor();
    await page.evaluate(/** 모험 저장 전에 클래식 게임과 기록에 구별할 값을 넣는다. */ () => {
      localStorage.setItem('gulmasil:save:v1', 'classic');
      localStorage.setItem('gulmasil:history:v1', 'previous');
    });
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.press('w');
    await page.clock.fastForward(40);
    await page.keyboard.press('p');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.clock.resume();
    await page.getByText('시작 화면').click();
    await page.getByText('모험 이어하기').click();
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T01:01:00Z'));
    await expect(page.getByRole('img')).toHaveAccessibleName('지도 20, 8 · 북서쪽');
    await page.keyboard.press('p');
    await page.clock.fastForward(80);
    await expect(page.getByRole('img')).toHaveAccessibleName('지도 19, 7 · 북서쪽');
    expect(await page.evaluate(
      /** 복원 후 클래식 저장과 이력을 브라우저에서 직접 읽는다. */
      () => [localStorage.getItem('gulmasil:save:v1'), localStorage.getItem('gulmasil:history:v1')]))
      .toEqual(['classic', 'previous']);
  });

test('읽을 수 없는 모험은 새 런을 만들거나 원본을 지우지 않는다',
  /** 깨진 저장을 이어가면 새 모험을 시작하거나 원문을 덮어쓰지 않아야 한다. */
  async ({ page }) => {
    await page.addInitScript(
      /** 앱이 초기화되기 전에 해독할 수 없는 모험을 저장한다. */
      () => localStorage.setItem('gulmasil:adventure:save:v1', 'broken'));
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByRole('alert')).toContainText('읽을 수 없습니다');
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(await page.evaluate(
      /** 오류 표시 뒤에도 원래 모험 슬롯의 값을 확인한다. */
      () => localStorage.getItem('gulmasil:adventure:save:v1'))).toBe('broken');
  });
