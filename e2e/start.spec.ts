import { expect, test } from '@playwright/test';

test('모드 선택 전에는 렌더러를 불러오지 않고 모험에 직업·시나리오·시드를 전달한다',
  /** 시작 화면에서 모드별 지연 로드와 모험 설정 전달을 확인한다. */
  async ({ page }) => {
    const chunks: string[] = [];
    page.on('request', /** 모드 진입 전후에 요청된 게임 번들 주소를 수집한다. */ request => {
      if (/\/assets\/(Adventure|App)-.*\.js/.test(request.url())) chunks.push(request.url());
    });
    await page.goto('/');
    await expect(page.getByRole('radio').first()).toBeChecked();
    await expect(page.getByRole('button', { name: '모험 시작' })).toBeEnabled();
    await page.getByText('클래식', { exact: true }).click();
    await page.getByLabel('시나리오').selectOption('golden_abyss');
    await page.getByText('모험', { exact: true }).click();
    await expect(page.getByLabel('시나리오')).toHaveValue('golden_abyss');
    await expect(page.locator('option:disabled')).toHaveCount(0);
    await page.getByText('설정', { exact: true }).click();
    await page.getByLabel('테스트 모드').check();
    await page.getByLabel('시나리오').selectOption('crypt_relic');
    await page.getByText('성기사', { exact: true }).click();
    await page.getByLabel('시드').fill('choice');
    expect(chunks).toEqual([]);
    await page.getByText('모험 시작').click();
    await expect(page.locator('aside')).toContainText('성기사');
    await expect(page.locator('section')).toContainText('고대 유물 회수 · 1/3층 · 시드 choice');
    expect(chunks).toEqual([expect.stringContaining('/Adventure-')]);
  });

test('지원하지 않는 모험 주소에서 설정을 다시 고르고 클래식에 진입한다',
  /** 잘못된 모험 주소를 열어도 모드와 직업을 다시 골라 실행할 수 있어야 한다. */
  async ({ page }) => {
    await page.goto('/?mode=adventure&scenario=unknown');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByText('클래식', { exact: true }).click();
    await page.getByText('독살자', { exact: true }).click();
    await page.getByText('클래식 시작').click();
    await expect(page.getByText(/독살자 Lv/)).toBeVisible();
  });

test('모험 거점에서 인장 잠금을 확인하고 성채 이동 예약을 저장·복원한다',
  /** 거점의 인장 요구량과 예약한 성채 이동의 저장·복원을 점검한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=seven_citadels');
    await expect(page.locator('header')).toContainText('인장 0/4');
    await page.keyboard.press('e');
    const routes = page.getByRole('article');
    await expect(routes.filter({ hasText: '마왕의 성으로' }).getByRole('button')).toBeDisabled();
    await routes.filter({ hasText: '뼈의 성채로' }).getByRole('button').click();
    await expect(page.getByText(/한 행동 예약됨/)).toBeVisible();
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.goto('/?mode=adventure&resume=1');
    await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.clock.fastForward(350);
    await expect(page.locator('header')).toContainText('뼈의 성채 외곽');
    await page.keyboard.press('e');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.clock.fastForward(350);
    await expect(page.locator('header')).toContainText('결사대 거점');
  });

test('영지는 일반 모험에서 다섯 직업으로 선택하고 클래식에서는 숨긴다',
  /** 영지가 모험의 다섯 직업에 열리고 클래식 목록에서는 제외돼야 한다. */
  async ({ page }) => {
    await page.goto('/');
    const scenario = page.getByLabel('시나리오');
    await scenario.selectOption('mist_march');
    await page.getByText('클래식', { exact: true }).click();
    await expect(scenario.locator('option[value="mist_march"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '클래식 시작' })).toBeDisabled();
    await page.getByText('모험', { exact: true }).click();
    await scenario.selectOption('mist_march');
    for (const name of ['방패 전사', '사냥꾼', '화염 술사', '독살자', '성기사']) {
      await page.getByText(name, { exact: true }).click();
      await expect(page.getByRole('button', { name: '모험 시작' })).toBeEnabled();
    }
    await page.getByLabel('시드').fill('survey-3');
    await page.getByText('모험 시작').click();
    await expect(page.locator('header')).toContainText('변경의 마을');
    await expect(page.locator('aside')).toContainText('성기사');
    await page.getByText('모험 저장', { exact: true }).click();
    await expect(page.getByText('모험 저장 완료')).toBeVisible();
    await page.goto('/');
    await page.getByText('모험 이어하기').click();
    await expect(page.locator('section')).toContainText('안개 너머의 영지');
    await page.goto('/?mode=classic&scenario=mist_march');
    await expect(page.getByRole('alert')).toBeVisible();
  });

test('단기 주소는 설정 전에는 열리지 않고 테스트 모드를 끄면 1화와 이전 저장 안내로 돌아온다',
  /** 두 모드 목록, 새로고침, 기존 저장 보존과 정규 기본 주소를 대조한다. */
  async ({ page }) => {
    const short = '/?mode=adventure&scenario=deep_gauntlet&seed=travel-1';
    await page.goto(short);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.getByText('설정', { exact: true }).click();
    await page.getByLabel('테스트 모드').check();
    await page.reload();
    await page.getByText('모험 저장', { exact: true }).click();
    await page.getByText('시작 화면').click();
    await page.getByText('클래식', { exact: true }).click();
    const select = page.getByLabel('시나리오');
    await expect(select.locator('optgroup option')).toHaveCount(2);
    await select.selectOption('crypt_relic');
    await page.getByText('설정', { exact: true }).click();
    await page.getByLabel('테스트 모드').uncheck();
    await expect(select).toHaveValue('deep_campaign');
    await expect(select.locator('option')).toHaveCount(4);
    await page.goto('/?mode=adventure&resume=1&lang=en');
    await expect(page.getByText(/Turn on Test mode/)).toBeVisible();
    await page.getByText('Settings', { exact: true }).click();
    await page.getByLabel('Test mode').check();
    await page.getByRole('link', { name: 'Resume Adventure' }).click();
    await expect(page.locator('.pause')).toContainText('travel-1');
    await page.goto('/?mode=adventure&lang=ko');
    await expect(page.locator('.pause')).toContainText('1/12층');
  });
