import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { clockTrace } from '../src/application/clockReplay.ts';
import { allowShortScenarios } from './shortScenario.ts';

test.beforeEach(allowShortScenarios);

/** 북쪽을 보는 단기 모험의 고정 입력을 키로 보낸다. 조작 사이에 긴 프레임 정지가 끼지 않게 한다. */
async function escape(page: Page, filename: string, en: boolean) {
  const trace = clockTrace.parse(JSON.parse(readFileSync(filename, 'utf8')));
  let time = 0, walking = '';
  for (const input of trace) {
    while (time < input.at) {
      const dt = Math.min(450, input.at - time);
      await page.clock.fastForward(dt);
      time += dt;
    }
    if (input.command === 'steer') {
      if (walking) await page.keyboard.up(walking);
      walking = input.yaw === null ? '' : 'wdsa'[(Math.round(input.yaw * 2 / Math.PI) + 4) % 4] ?? '';
      if (walking) await page.keyboard.down(walking);
    } else if (input.command === 'jump' || input.command === 'primary') {
      const key = input.command === 'jump' ? 'Space' : 'q';
      if (input.down) await page.keyboard.down(key);
      else await page.keyboard.up(key);
    } else if (input.command === 'submit') {
      if (input.intent.kind === 'pickup') {
        await expect(page.getByText(en ? 'E Recover Chalice of the Abyss' : 'E 심연의 성배 회수')).toBeVisible();
      } else {
        await expect(page.getByText(en ? 'E Use stairs' : 'E 계단 이용')).toBeVisible();
      }
      await page.keyboard.press('e');
      if (input.intent.kind === 'pickup') {
        await page.clock.fastForward(100);
        time += 100;
        await expect(page.getByText(en ? 'Take the chalice to the stairs' : '성배를 들고 남쪽 입구')).toBeVisible();
      }
    } else throw new Error('지원하지 않는 키 입력');
  }
  await page.clock.fastForward(100);
  await expect(page.getByText(en ? 'Escaped' : '탈출 성공', { exact: true })).toBeVisible();
}

for (const language of ['ko', 'en']) test('travel-1 ' + language + ' · 석관과 단상을 지나 성배를 들고 남쪽으로 돌아온다',
  async ({ page }) => {
    const en = language === 'en';
    await page.setViewportSize({ width: 800, height: 540 });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=crypt_relic&seed=travel-1&lang=' + language);
    await page.getByText(en ? 'Start Adventure' : '탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await escape(page, 'tests/fixtures/clock-relic.json', en);
    await expect(page.locator('header')).toContainText('22.0 s');
  });
