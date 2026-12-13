import { expect, test } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';

test('무음·동작 감소에서 골짜기와 성소를 거쳐 미처치 귀환 후 바로 재출정한다', async ({ page }, info) => {
  // 37걸음의 실제 버튼 입력과 네 장면 캡처가 CI의 소프트웨어 렌더링에서 30초를 넘길 수 있다.
  test.slow();
  await page.addInitScript(settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
    { ...defaults(true), volume: 0 });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&scenario=seven_citadels&seed=storm-1&hero=warrior');
  await expect(page.locator('header')).toContainText('인장 0/4');
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  async function travel(name: string) {
    await page.keyboard.press('e');
    const route = page.getByRole('article').filter({ hasText: name });
    await route.getByRole('button').click();
    await page.keyboard.press('p');
    await page.clock.fastForward(350);
  }
  async function walk(name: string, count: number) {
    const button = page.getByRole('button', { name, exact: true });
    for (let i = 0; i < count; i++) {
      await button.click();
      await page.clock.fastForward(350);
    }
  }
  await travel('폭풍의 성채로');
  await shot('고개');
  await walk('A 좌', 8);
  await walk('W 전진', 7);
  await shot('골짜기');
  await walk('W 전진', 11);
  await walk('D 우', 8);
  await walk('W 전진', 2);
  await expect(page.getByRole('img')).toHaveAccessibleName('지도 14, 4 · 북쪽');
  await page.keyboard.press('e');
  await page.clock.fastForward(350);
  await expect(page.locator('header')).toContainText('폭풍 기사의 성소');
  await shot('회랑');
  await page.keyboard.press('ArrowLeft');
  await walk('W 전진', 1);
  await page.keyboard.press('e');
  await expect(page.getByRole('alert')).toContainText('결사대 거점으로 귀환');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.keyboard.press('e');
  await page.getByText('편도 이동 확정').click();
  await page.clock.fastForward(350);
  await expect(page.locator('header')).toContainText('결사대 거점 · 인장 0/4');
  await shot('퇴각 후 광장');
  await travel('폭풍의 성채로');
  await expect(page.locator('header')).toContainText('폭풍의 성채 외곽');
});
