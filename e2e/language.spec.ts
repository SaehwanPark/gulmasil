import { currentClockRules } from '../src/application/clockRules.ts';
import { allowShortScenarios } from './shortScenario.ts';
import { deserializeSave } from '../src/engine/save.ts';
import { decodeAdventure } from '../src/application/adventureSave.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { expect, test } from '@playwright/test';

test.beforeEach(allowShortScenarios);

for (const mode of ['adventure', 'classic']) {
  test(`${mode} 언어 변경 중 포커스·입력을 유지하고 선택한 설정으로 진입한다`,
    /** 모드별 언어 전환 전후의 입력·초점과 게임 진입 설정을 대조한다. */
    async ({ page }) => {
      await page.goto('/?mode=invalid&lang=invalid');
      await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
      if (mode === 'classic') await page.getByText('클래식', { exact: true }).click();
      await page.getByLabel('시나리오').selectOption('crypt_relic');
      await page.getByText('성기사', { exact: true }).click();
      await page.getByLabel('시드').fill('모험 {0} & seed');
      const selector = page.locator('[name=lang]');
      await selector.focus();
      if (mode === 'classic') await selector.selectOption('en');
      else await selector.press('e');
      await expect(selector).toBeFocused();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('alert')).toContainText('Unsupported');
      await expect(page.getByLabel('Scenario')).toHaveValue('crypt_relic');
      await expect(page.getByLabel('Seed')).toHaveValue('모험 {0} & seed');
      await expect(page.getByRole('radio', { name: 'Paladin' })).toBeChecked();
      await page.getByRole('button', { name: mode === 'classic' ? 'Start Classic' : 'Start Adventure' }).click();
      await expect(page.locator('canvas').first()).toBeVisible();
      const query = new URL(page.url()).searchParams;
      expect(Object.fromEntries(query)).toMatchObject({ mode, scenario: 'crypt_relic', hero: 'paladin', seed: '모험 {0} & seed' });
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await page.goto('/?mode=' + mode);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await page.goto('/');
      await expect(selector).toHaveValue('en');
      await selector.selectOption('ko');
      await expect(page.getByRole('heading', { name: '굴마실' })).toBeVisible();
    });
}

test('저장소 접근이 막혀도 선택한 언어로 실행한다',
  /** 브라우저 저장소를 읽을 수 없어도 선택한 언어로 시작해야 한다. */
  async ({ page }) => {
    await page.addInitScript(/** 페이지 시작 전에 저장소 접근 거부를 재현한다. */ () => Object.defineProperty(window, 'localStorage', {
      /** 저장소를 읽을 때 브라우저의 SecurityError를 던진다. */
      get() { throw new DOMException('blocked', 'SecurityError'); },
    }));
    await page.goto('/');
    await page.locator('[name=lang]').selectOption('en');
    await expect(page.getByText('Browser storage is unavailable.')).toBeVisible();
    await page.getByText('Start Adventure').click();
    await expect(page.locator('canvas')).toBeVisible();
    await page.getByRole('link', { name: 'Start screen' }).click();
    await expect(page.locator('[name=lang]')).toHaveValue('en');
  });

test('같은 입력 뒤 언어와 무관하게 두 모드의 저장이 런 식별자를 제외하고 일치한다',
  /** 두 언어로 같은 입력을 재생한 저장에서 실행별 ID만 제외하고 비교한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });

    /**
     * 모험 300ms 이동과 클래식 한 턴 대기 후 각각 저장해 비교할 상태를 꺼낸다.
     * @throws 저장을 해독할 수 없으면 중단한다.
     */
    const play = async (language: string) => {
      await page.goto('/?mode=adventure&seed=travel-1&lang=' + language);
      await expect(page.locator('.pause')).toBeVisible();
      await page.clock.pauseAt(new Date(language === 'ko' ? '2026-01-01T00:01:00Z' : '2026-01-01T00:02:00Z'));
      await page.keyboard.press('p');
      await page.keyboard.down('w');
      await page.clock.fastForward(300);
      await page.keyboard.up('w');
      await page.keyboard.press('p');
      await page.getByRole('button', { name: /모험 저장|Save Adventure/i }).click();
      const raw = await page.evaluate(
        /** 정지 후 저장한 모험 원문을 읽는다. */
        () => localStorage.getItem('gulmasil:adventure:save:v1'));
      const saved = decodeAdventure(raw ?? '', getNodeContentPack());
      if (!saved) throw new Error('Adventure save missing');
      expect(saved.state.timeMs).toBe(300);
      await page.clock.resume();
      await page.goto('/?mode=classic&seed=travel-1&scenario=crypt_relic&lang=' + language);
      await expect(page.locator('canvas').first()).toBeVisible();
      await page.keyboard.press('.');

      await page.keyboard.press('m');
      await page.getByRole('button', { name: /브라우저 저장|Save in browser/i }).click();
      const classic = deserializeSave(await page.evaluate(
        /** 브라우저에서 한 턴 경과한 클래식 저장을 읽는다. */
        () => localStorage.getItem('gulmasil:save:v1') ?? ''));
      if (!classic.ok) throw new Error(classic.message);
      expect(classic.state.turn).toBe(1);
      return {
        adventure: { ...saved.state, game: { ...saved.state.game, runId: '' } },
        classic: { ...classic.state, runId: '' },
      };
    };
    const ko = await play('ko');
    page.on('dialog', /** 두 번째 독립 원정으로 첫 저장을 교체하는 데 동의한다. */ dialog => dialog.accept());
    const en = await play('en');
    expect(en).toEqual(ko);
  });

test('한국어 모험을 영어로 이어도 원본 저장·기록과 한글 시드를 보존한다',
  /** 한국어 원정을 영어로 열어 한글 시드와 기존 저장·기록 원문이 남는지 확인한다. */
  async ({ page }) => {
    const record = {
      mode: 'adventure', runId: 'old', rules: 37, scenario: '지옥 마실', hero: '오크 전사', seed: '중독',
      floor: 3, timeMs: 19000, actions: 37, victory: false,
      result: '고블린 궁수의 중독 지속 피해로 사망 (피해 2) · 세 갈래 감옥 · 2개 전장 통과',
    };
    await page.goto('/?mode=adventure&seed=중독');
    await page.getByText('모험 저장', { exact: true }).click();
    const before = await page.evaluate(/** 한국어로 남긴 모험 기록을 브라우저 이력에 넣는다. */ entry => {
      localStorage.setItem('gulmasil:adventure:history:v1', JSON.stringify([entry]));
      return localStorage.getItem('gulmasil:adventure:save:v1');
    }, record);
    await page.getByText('시작 화면').click();
    await page.locator('[name=lang]').selectOption('en');
    await page.getByText(/Adventure history/).click();
    const row = page.locator('.adventure-history li');
    await expect(row).toContainText('Orc Warrior · Hell Stroll');
    await expect(row).toContainText('Goblin Archer’s Poison');
    await expect(row).toContainText('Three-Way Prison · Battlefields cleared · 2');
    await expect(row).toContainText('Seed 중독');
    await page.getByRole('link', { name: 'Resume Adventure' }).click();
    await expect(page.locator('.pause')).toContainText('Saved Adventure · Paused');
    await expect(page.locator('.pause')).toContainText('Seed 중독');
    expect(await page.evaluate(
      /** 언어 전환 후 저장과 이력의 직렬화 값을 함께 읽는다. */
      () => [localStorage.getItem('gulmasil:adventure:save:v1'),
        localStorage.getItem('gulmasil:adventure:history:v1')])).toEqual([before, JSON.stringify([record])]);
  });

test('영문 전장에서 물약·조작·큰 지도·XP의 표시 이름에 원문이나 ID가 새지 않는다',
  /** 영문 전장의 경험치·물약·조작과 큰 지도에서 미번역 텍스트가 없는지 검사한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.setViewportSize({ width: 800, height: 540 });
    await page.goto('/?mode=adventure&scenario=hell_stroll&hero=orc&seed=full-1&lang=en');
    /** 화면과 접근성 이름에 한글·내부 식별자·미치환 인수가 남는지 확인한다. */
    const checkText = async () => {
      const text = await page.evaluate(/** 페이지 본문과 이름 또는 제목 속성의 값을 모은다. */ () => [
        document.body.innerText, ...Array.from(document.querySelectorAll('[aria-label], [title]'),
          /** 접근성 이름을 우선하고 없으면 제목을 읽는다. */
          element => element.getAttribute('aria-label') ?? element.getAttribute('title')),
      ].join(' '));
      expect(text).not.toMatch(/[가-힣]|[a-z]_[a-z]|\{\d+\}/);
    };
    await expect(page.getByRole('progressbar', { name: 'Level experience' })).toBeVisible();
    // 지연 정지는 별도 시나리오에서 검사한다. 여기서는 같은 논리 시점의 영문 HUD를 비교한다.
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.getByRole('button', { name: 'Help and settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Help and settings' })).toBeVisible();
    await checkText();
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    await expect(page.getByRole('dialog', { name: 'Full field map' })).toBeVisible();
    await checkText();
    await page.keyboard.press('m');
    await page.keyboard.press('p');
    await expect(page.locator('footer')).toContainText('Healing Potion');
    await checkText();
  });

test('정규·단기·연습의 모험 순위를 규칙별로 나누고 언어 변경 후에도 섞지 않는다',
  /** 더 빠른 옛 기록이 새 규칙의 순위에 끼어들지 않아야 한다. */
  async ({ page }) => {
    const key = 'gulmasil:adventure:history:v1';
    const scenarios = getNodeContentPack().scenarios;
    /** 같은 시나리오에 과거 승리와 신규 규칙의 두 완주를 저장 순서대로 만든다. */
    function rows(id: string) {
      return [55, currentClockRules, currentClockRules].map((rules, i) => ({
        mode: 'adventure', rules, runId: id + i, scenario: scenarios.get(id)?.name, hero: '방패 전사', seed: id + '-' + i,
        floor: 1, timeMs: i === 0 ? 1000 : i === 1 ? 3000 : 2000, actions: 20, victory: true, result: '탈출 성공',
      }));
    }
    const run = JSON.stringify([...rows('deep_campaign'), ...rows('deep_gauntlet')]);
    const practice = JSON.stringify(rows('practice_02'));
    await page.addInitScript(({ key, run, practice }) => {
      localStorage.setItem(key, run);
      localStorage.setItem(key + ':practice', practice);
    }, { key, run, practice });
    await page.goto('/?lang=ko');
    const history = page.locator('.adventure-history');
    for (const [id, title] of [
      ['deep_campaign', '모험 기록 ·'], ['deep_gauntlet', '테스트 기록'], ['practice_02', '전장 연습 기록'],
    ] as const) {
      const group = history.locator('details').filter({ hasText: title });
      await group.locator('summary').click();
      await expect(group.locator('h3')).toHaveText(['모험 규칙 ' + currentClockRules, '모험 규칙 55']);
      await expect(group.locator('ol').first().locator('li')).toContainText([id + '-2', id + '-1']);
      await expect(group.locator('ol').last().locator('li')).toContainText(id + '-0');
    }
    await page.locator('[name=lang]').selectOption('en');
    await expect(history.getByText('Adventure ruleset 55', { exact: true })).toHaveCount(3);
    expect(await page.evaluate(k => [localStorage.getItem(k), localStorage.getItem(k + ':practice')], key)).toEqual([run, practice]);
  });
