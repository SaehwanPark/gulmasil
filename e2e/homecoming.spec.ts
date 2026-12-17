import { test, expect, type Page } from '@playwright/test';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { travel } from '../tools/stroll/travel.ts';

const pack = getNodeContentPack();

/** 같은 시드의 공개 입력으로 전편과 연습을 각각 진행한다. */
function journey(route: 'practice_10' | 'hazard' | 'standard') {
  return travel({ route, classId: 'warrior', seed: 'route-1', aim: 'body' }, pack, 'clear');
}

/** 선택 직전까지만 재생해 정지 상태로 복원한다. */
async function beforeAction(page: Page, trip: ReturnType<typeof journey>, site: 'bell' | 'core' | 'fire' | 'exit') {
  const { initial, inputs } = trip;
  const practice = initial.game.scenarioId === 'practice_10';
  const pickups = inputs.flatMap(/** 도개교 다음은 종, 마지막은 마력원이다. */
    (input, index) => input.command === 'submit' && input.intent.kind === 'pickup' ? [index] : []);
  const boundary = site === 'fire' ? inputs.length - 1 : site === 'bell' ? pickups[1] : site === 'core' ? pickups.at(-1)
    : inputs.findIndex(/** 전편과 연습의 마지막 탈출 명령을 찾는다. */
      input => input.command === 'submit' && input.intent.kind === 'use_exit');
  if (boundary === undefined || boundary < 0) throw new Error('선택 시점 누락');
  const result = replayClock(initial, inputs.slice(0, boundary), pack);
  if (!result.ok) throw new Error(result.reason);
  const key = 'gulmasil:adventure:save:v1' + (practice ? ':practice' : '');
  await page.evaluate(/** 실제 정지 저장을 해당 원정의 칸에만 넣는다. */
    data => localStorage.setItem(data.key, data.save), { key, save: encodeAdventure(result.state) });
  await page.goto('/?mode=adventure&resume=' + (practice ? 'practice' : '1'));
  await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
  // 동적 모듈과 첫 정지 화면을 그린 뒤에만 입력 사이의 프레임 시간을 제어한다.
  const now = await page.evaluate(/** 브라우저 시험 시계의 현재 시각을 읽는다. */ () => Date.now());
  await page.clock.pauseAt(new Date(now + 1000));
}

/** 장치를 한 번 조작한 뒤 필요하면 정지해 기록을 읽는다. */
async function interact(page: Page, pause: boolean) {
  await page.keyboard.press('p');
  await page.keyboard.press('e');
  await page.clock.fastForward(200);
  if (pause) await page.keyboard.press('p');
  await page.clock.resume();
}

test('직접 울린 종과 마력원 회수를 기록하고 전편 탈출 뒤에 배달 의뢰를 연다',
  /** 같은 프로필의 전장 저장을 복원하고, 마지막 상호작용은 매번 직접 입력한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=hell_stroll&seed=route-1');
    const story = page.locator('.story');
    await expect(story).toContainText('승전의 종');
    await expect(story).toContainText('Space 점프');
    await expect(story).toContainText('M 큰 지도');
    const trip = journey('standard');
    await beforeAction(page, trip, 'bell');
    await expect(story).toContainText('고블린 궁수');
    await interact(page, true);
    await expect(story).toContainText('진격의 종');
    await beforeAction(page, trip, 'core');
    await expect(story).toContainText('수호자가 무너졌다');
    await interact(page, true);
    await expect(story).toContainText('처음 들어온 남쪽 문');
    await beforeAction(page, trip, 'exit');
    await interact(page, false);
    await expect(story).toContainText('지하에 아침');
    await expect(story).toContainText('배달');
    await page.getByRole('link', { name: '연대기' }).click();
    await expect(page.locator('#chronicle h2')).toContainText('1/6');
    await page.locator('.story-archive summary').press('Enter');
    await page.getByLabel('언어').selectOption('en');
    await expect(page.locator('.story-archive')).toContainText('You ring the bell');
    await expect(page.locator('.story-archive')).toContainText('Courier wanted');
  });

test('귀환 중 불길에 쓰러지거나 마지막 전장을 연습으로 탈출하면 전편 결말이 열리지 않는다',
  /** 연습 저장은 직전의 전편 사망 기록에 완주나 배달 의뢰를 추가할 수 없다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/');
    const story = page.locator('.story');
    await beforeAction(page, journey('hazard'), 'fire');
    await page.keyboard.press('p');
    await page.clock.fastForward(200);
    await page.clock.resume();
    await expect(page.getByRole('heading', { name: '탐험 종료' })).toBeVisible();
    await expect(story).toHaveCount(0);
    await beforeAction(page, journey('practice_10'), 'exit');
    await interact(page, false);
    await expect(page.getByRole('heading', { name: '연습 · 탈출 성공' })).toBeVisible();
    await expect(story).toHaveCount(0);
    await page.goto('/');
    await expect(page.locator('#chronicle h2')).toContainText('0/6');
    await expect(page.locator('.story-archive')).not.toContainText('배달');
    await expect(page.locator('.story-archive')).toContainText('처음 들어온 남쪽 문');
  });
