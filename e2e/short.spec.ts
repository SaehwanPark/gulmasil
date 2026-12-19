import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { clockTrace } from '../src/application/clockReplay.ts';
import { allowShortScenarios } from './shortScenario.ts';

test.beforeEach(allowShortScenarios);

/** 북쪽을 보는 단기 모험의 고정 입력을 키로 보낸다. 조작 사이에 긴 프레임 정지가 끼지 않게 한다. */
async function escape(page: Page, filename: string, en: boolean, seal: boolean) {
  const pickup = seal ? en ? 'E Recover Seal of the Abyss' : 'E 심연의 인장 회수'
    : en ? 'E Recover Chalice of the Abyss' : 'E 심연의 성배 회수';
  const exit = seal ? en ? 'Take the seal to the north stairs' : '인장을 들고 북쪽 계단'
    : en ? 'Take the chalice to the stairs' : '성배를 들고 남쪽 입구';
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
        await expect(page.getByText(pickup)).toBeVisible();
      } else {
        await expect(page.getByText(en ? 'E Use stairs' : 'E 계단 이용')).toBeVisible();
      }
      await page.keyboard.press('e');
      if (input.intent.kind === 'pickup') {
        await page.clock.fastForward(100);
        time += 100;
        await expect(page.getByText(exit)).toBeVisible();
      }
    } else throw new Error('지원하지 않는 키 입력');
  }
  await page.clock.fastForward(100);
  await expect(page.getByText(en ? 'Escaped' : '탈출 성공', { exact: true })).toBeVisible();
}

for (const language of ['ko', 'en']) for (const [trace, time] of [
  ['relic', '22.0'], ['gauntlet', '8.9'], ['bypass', '13.4'],
]) test('travel-1 ' + language + ' · ' + trace + ' 유물 회수와 탈출 안내',
  /** 한영 목표 전환과 마지막 계단의 실제 도착 시각을 고정 입력과 비교한다. */
  async ({ page }) => {
    const en = language === 'en', seal = trace !== 'relic';
    const scenario = seal ? 'deep_gauntlet' : 'crypt_relic';
    await page.setViewportSize({ width: 800, height: 540 });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=' + scenario + '&seed=travel-1&lang=' + language);
    await page.getByText(en ? 'Start Adventure' : '탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    if (seal) await expect(page.getByText(en ? 'Fight the archer' : '중앙 궁수 돌파')).toBeVisible();
    await escape(page, 'tests/fixtures/clock-' + trace + '.json', en, seal);
    await expect(page.locator('header')).toContainText(time + ' s');
  });

for (const dodge of [false, true]) test('시련의 예고 뒤 날아오는 화살 ' + (dodge ? '횡이동' : '정지'),
  /** 발사 후에도 같은 사선에서 벗어나면 피격 표시와 체력 소모가 없다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=deep_gauntlet&seed=crypt-1728&hero=ranger');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    for (let i = 0; i < 6; i++) await page.clock.fastForward(400);
    await page.clock.fastForward(150);
    await expect(page.locator('.warning')).toContainText('사격 0.6초');
    for (const dt of [400, 200, 400, 150]) await page.clock.fastForward(dt);
    await expect(page.locator('aside')).toContainText('HP 24 / 24');
    if (dodge) await page.keyboard.down('d');
    await page.clock.fastForward(100);
    await expect(page.locator('aside')).toContainText(dodge ? 'HP 24 / 24' : 'HP 23 / 24');
    await expect(page.locator('.incoming')).toHaveCount(dodge ? 0 : 1);
  });
