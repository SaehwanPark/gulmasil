import { test, expect, type Page } from '@playwright/test';
import { defaults } from '../src/adventure/options.ts';
import { encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { behindPillar, clearForest, visit } from '../tests/fixtures/expedition.ts';
import { marchRoute } from '../tools/marchRoute.ts';
import { surveyRoute } from '../tools/surveyRoute.ts';

/**
 * 원정의 중간 상태를 브라우저로 불러와 정지 화면에서 가상 시계를 고정한다.
 * @throws 시작할 장면이 빠졌으면 중단한다.
 */
async function resume(page: Page, state: ExperimentalClockState | undefined) {
  if (!state) throw new Error('재개할 장면 누락');
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.addInitScript(
    /** 원정 중간 지점의 모험 저장을 심는다. */
    raw => localStorage.setItem('gulmasil:adventure:save:v1', raw), encodeAdventure(state, 0, 0));
  await page.goto('/?mode=adventure&resume=1');
  await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
}

/** 정지를 풀고 350ms씩 두 번 진행한다. */
async function play(page: Page) {
  await page.keyboard.press('p');
  await page.clock.fastForward(350);
  await page.clock.fastForward(350);
}

const pack = getNodeContentPack();
test.beforeEach(/** 안개 원정 화면의 크기와 소리 조건을 통일한다. */ async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(
    /** 페이지 시작 때 무음 옵션을 설정한다. */
    settings => localStorage.setItem('gulmasil:adventure:options:v1', JSON.stringify(settings)),
    { ...defaults(true), volume: 0 });
});

test('기둥에 가린 적은 자동 휴식의 정지 사유에 나타나지 않는다', async ({ page }) => {
  const state = behindPillar();
  const player = { ...state.game.player, hp: state.game.player.hp - 3 };
  await resume(page, { ...state, game: { ...state.game, player } });
  await page.keyboard.press('p');
  await page.keyboard.press('r');
  await page.clock.fastForward(300);
  await expect(page.locator('aside')).toContainText('HP 30 / 32');
  await expect(page.getByText(/위협 발견|자동 행동 불가/)).toHaveCount(0);
});

test('세 지도에서 미확인 입구를 숨기고 조준 취소 후 시점으로 돌아간다',
  /** 세 종류 지도에서 숨은 입구 노출과 조준 취소 뒤 초점 복귀를 확인한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&hero=pyromancer&scenario=mist_march&seed=survey-3');
    await expect(page.getByText('탐험 시작')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await expect(page.locator('canvas')).toBeFocused();
    await expect(page.getByRole('img', { name: /지도 10, 19/ })).toBeVisible();
    await expect(page.locator('.mini small')).toContainText('탐색');
    await page.keyboard.press('x');
    await expect(page.locator('.mini small')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '전술 지도 Tab' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('.tactical')).toBeVisible();
    await expect(page.locator('.tactical')).not.toContainText('옛 수로');
    await page.keyboard.press('Escape');
    await page.keyboard.press('i');
    await expect(page.locator('.march-map')).not.toContainText('옛 수로');
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    await expect(page.locator('canvas')).toBeFocused();
  });

test('방문지 연결도에서 귀환 안내만 선택하고 이동 없이 해제한다',
  /** 연결도에서 귀환 안내를 선택하고 취소해 실제 이동과 구분한다. */
  async ({ page }) => {
    const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
    await resume(page, visit(start, 'road', pack));
    await page.keyboard.press('i');
    const graph = page.locator('.connections');
    await graph.locator('summary').click();
    await expect(graph.locator('[aria-current]')).toContainText('북쪽 가도');
    await expect(graph).not.toContainText('옛 수로');
    const home = graph.getByRole('button', { name: /변경의 마을/ });
    await home.focus();
    await page.keyboard.press('Enter');
    await expect(home).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('.mini small')).toContainText(/북동 · 변경의 마을/);
    await expect(page.locator('header')).toContainText('북쪽 가도');
    await page.keyboard.press('i');
    await graph.locator('summary').click();
    await home.click();
    await expect(home).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(page.locator('.mini small')).toContainText('탐색');
  });

for (const [id, road, choice] of [
  ['road', 'road', '부유의 장화 받기'], ['village', 'road', '지형 탁본 받기'], ['abbey', 'forest', '회복 물약 한 병 받기'],
] as const) {
  test(id + ' 서비스 또는 장비 선택 후 교체와 귀환',
    /** 길·마을·수도원의 서비스 또는 장비를 선택하고 귀환을 확인한다. */
    async ({ page }) => {
      const start = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack);
      const path = visit(start, road, pack);
      const town = id === road ? path : visit(road === 'forest' ? clearForest(path) : path, id, pack);
      const at = town.playerReadyAt;
      const walk = replayClock(town, [{ command: 'submit', at, intent: { kind: 'move', dir: 'w' } },
        { command: 'advance', at: at + 350 }], pack);
      if (!walk.ok) throw new Error(walk.reason);
      await resume(page, walk.state);
      await page.keyboard.press('p');
      await expect(page.locator('footer')).toContainText(choice);
      await page.keyboard.press('e');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.clock.fastForward(350);
      await page.clock.fastForward(350);
      await page.keyboard.press('i');
      await expect(page.getByRole('button', { name: new RegExp(choice) })).toHaveCount(0);
      if (id === 'road') {
        await page.getByRole('article').filter({ hasText: '부유의 장화' }).getByText('장착 예약').click();
        await play(page);
        await page.keyboard.press('i');
        await expect(page.getByText(/장착 중 ·/)).toContainText('부유의 장화');
        await expect(page.getByText(/교체하면 부유 길/)).toBeVisible();
      } else {
        await page.getByRole('button', { name: /변경의 마을 · 안전 이동/ }).click();
        await play(page);
        await expect(page.locator('header')).toContainText('변경의 마을');
      }
    });
}

test('측량도 읽기 전후의 소식에는 현장의 좌표가 없다',
  /** 측량도를 읽기 전후로 소식에 위치 좌표가 드러나지 않아야 한다. */
  async ({ page }) => {
    await resume(page, surveyRoute('survey-3', true, false).checkpoints[0]);
    await page.keyboard.press('i');
    await expect(page.locator('.march-map')).not.toContainText('갈라진 물레방아');
    await page.getByRole('button', { name: /옮겨 적기/ }).click();
    await play(page);
    await page.keyboard.press('i');
    const fact = page.locator('.march-map article').filter({ hasText: '은광의 측량도' });
    await expect(fact).toContainText('갈라진 물레방아');
    await expect(fact.locator('small')).toHaveCount(0);
    await test.info().attach('report', { body: await page.screenshot(), contentType: 'image/png' });
  });

test('측량도 없이 찾은 수로와 열지 않은 수문',
  /** 문서 없이 수로를 발견해도 수문을 열기 전에는 조작이 남아야 한다. */
  async ({ page }) => {
    await resume(page, surveyRoute('survey-3', false, true).checkpoints[0]);
    await page.keyboard.press('i');
    await expect(page.locator('.march-map article')).toContainText('입구 확인');
    await expect(page.locator('.march-map article')).not.toContainText('측량도');
    await page.keyboard.press('Escape');
    await play(page);
    await page.keyboard.press('i');
    await expect(page.getByRole('button', { name: /수문 열기/ })).toBeEnabled();
  });

for (const [i, rules] of [[0, 69], [0], [1], [2], [3]] as const) {
  test((rules ? '규칙 69 ' : '') + '산길에서 궁수의 첫 사격 예고 frost-' + i,
    /** 네 시드의 산길에서 첫 원거리 경고를 캡처하고 직후의 피해를 확인한다. */
    async ({ page }) => {
      const gate = marchRoute('frost-' + i, 'warrior', 'ruins', 'pass', 'skip', rules).checkpoints.at(-3);
      if (!gate) throw new Error('관문 누락');
      const pass = visit(gate, 'pass', pack);
      await resume(page, pass);
      await page.keyboard.press('p');
      for (let j = 0; j < 50 && !await page.locator('.warning').count(); j++) await page.clock.fastForward(150);
      await expect(page.locator('.warning')).toContainText('능선의 감시자');
      await test.info().attach('alarm-' + i, { body: await page.screenshot(), contentType: 'image/png' });
      await page.clock.fastForward(300);
      if (!rules) {
        // 예전 즉발 시점과 발사 직후에 아직 피해가 없다. 여섯 칸을 비행해야 명중한다.
        await expect(page.locator('aside')).toContainText('HP 42 / 42');
        for (let j = 0; j < 3; j++) await page.clock.fastForward(350);
        await expect(page.locator('aside')).toContainText('HP 42 / 42');
        await page.clock.fastForward(400);
      }
      await expect(page.locator('aside')).toContainText('HP 41 / 42');
    });
}

for (const [rules, before] of [[69, 74000], [undefined, 98000]] as const) {
  test((rules ? '규칙 69 ' : '') + 'frost-0에서 무대응 시 마지막 사격으로 사망하고 종료 기록이 남는다', async ({ page }) => {
    const gate = marchRoute('frost-0', 'warrior', 'ruins', 'pass', 'skip', rules).checkpoints.at(-3);
    if (!gate) throw new Error('관문 누락');
    const pass = visit(gate, 'pass', pack);
    // 사격 41회는 같은 시계로 전진하고 마지막 사격 직전 저장에서 브라우저를 재개한다.
    const injured = replayClock(pass, [{ command: 'advance', at: pass.timeMs + 60000 },
      { command: 'advance', at: pass.timeMs + before }], pack);
    if (!injured.ok) throw new Error(injured.reason);
    await resume(page, injured.state);
    await expect(page.locator('aside')).toContainText('HP 1 / 42');
    await play(page);
    await expect(page.getByText('탐험 종료')).toBeVisible();
    await expect(page.locator('section')).toContainText('기록 저장됨');
  });
}

for (const [road, gate, zone, x] of [['fort', '서문', '수문 요새', 3], ['pass', '동문', '산길 관문', 17]] as const) {
  test(gate + ' 경고를 취소하고 다시 확정하면 해당 방향으로 진입한다', async ({ page }) => {
    await resume(page, marchRoute('survey-3', 'warrior', 'silver', road).checkpoints.at(-2));
    await page.keyboard.press('e');
    const route = page.getByRole('article').filter({ hasText: '발밑' });
    await route.getByText('편도 경로 확인').click();
    await expect(route.getByRole('alert')).toContainText('돌아갈 수 없습니다');
    await route.getByText('취소').click();
    await route.getByText('편도 경로 확인').click();
    await route.getByText('편도 이동 확정').click();
    await expect(page.locator('header')).toContainText(zone);
    await play(page);
    await expect(page.locator('header')).toContainText('영주의 성');
    await expect(page.locator('header')).not.toContainText(/낮|밤|비|안개/);
    await expect(page.getByRole('img', { name: new RegExp('지도 ' + x + ', 19') })).toBeVisible();
  });
}

for (const rules of [71, undefined] as const) {
  test((rules ? '규칙 71 ' : '') + '영주에게 마지막 일격을 넣은 뒤에도 탈출 전에는 승리가 아니다',
    /** 영주 처치 직전까지 재생한 뒤 직접 공격해도 탈출 전에는 승리 표시가 없어야 한다. */
    async ({ page }) => {
      const { inputs } = marchRoute('survey-3', 'warrior', 'silver', 'fort', 'skip', rules);
      const last = inputs.map(
        /** 마지막 조준 공격 직전까지 자를 위치를 표시한다. */
        i => i.command === 'submit' && i.intent.kind === 'aim').lastIndexOf(true);
      const state = startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack, rules);
      const before = replayClock(state, inputs.slice(0, last), pack);
      if (!before.ok) throw new Error(before.reason);
      await resume(page, before.state);
      await expect(page.locator('.boss')).toContainText('안개의 영주');
      await expect(page.locator('.story')).not.toContainText('이송장');
      await page.keyboard.press('p');
      // 저장의 초기 시선은 북쪽이다. 새 서문에서 접근한 전사는 서쪽의 영주를 향해 돈다.
      if (!rules) {
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
      }
      await test.info().attach('lord', { body: await page.screenshot(), contentType: 'image/png' });
      await page.keyboard.press('f');
      await page.clock.fastForward(300);
      await expect(page.locator('.boss')).toHaveCount(0);
      await expect(page.getByText('탈출 성공')).toHaveCount(0);
    });
}

test('영주 처치 후 E로 탈출하고 첫 방문 순서를 기록한다',
  /** 영주 처치 후 E로 나가 승리와 첫 방문 경로의 기록을 확인한다. */
  async ({ page }) => {
    await resume(page, marchRoute('survey-3', 'warrior', 'silver', 'fort').checkpoints.at(-1));
    await expect(page.locator('.story')).toContainText('인간 요새');
    await expect(page.locator('.story')).not.toContainText('봉화 일곱');
    await page.keyboard.press('p');
    await page.keyboard.press('e');
    await page.clock.fastForward(300);
    await expect(page.getByRole('heading', { name: '탈출 성공' })).toBeVisible();
    await expect(page.locator('.story')).toContainText('봉화 일곱');
    await expect(page.locator('.journey-links')).toContainText('5화');
    await page.clock.resume();
    await page.getByText('시작 화면').click();
    await page.getByText(/모험 기록 ·/).click();
    await expect(page.locator('.adventure-history li')).toContainText('수문 요새 → 영주의 성');
    await page.locator('.adventure-history').scrollIntoViewIfNeeded();
    await test.info().attach('win', { body: await page.screenshot(), contentType: 'image/png' });
  });
