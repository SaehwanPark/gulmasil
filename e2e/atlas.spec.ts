import { expect, test } from '@playwright/test';

test.use({ channel: 'chromium' });

test('중정에서 큰 지도는 정지와 포커스를 보존하고 걷기·공격을 놓은 채 잠금을 복구한다',
  /** 이동과 공격 중 큰 지도를 열고 닫아 초점·정지·포인터 잠금과 입력 해제를 대조한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=practice_02&hero=orc&seed=field-1');
    const toggle = page.getByRole('button', { name: '전장 지도 보기' });
    await toggle.focus();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('m');
    const atlas = page.getByRole('dialog', { name: '큰 전장 지도' });
    await expect(atlas).toBeVisible();
    await atlas.getByRole('img').focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(atlas.getByRole('status')).toContainText('약 1칸');
    await page.keyboard.press('m');
    await expect(toggle).toBeFocused();
    await page.keyboard.press('p');
    const canvas = page.locator('canvas');
    await canvas.click();
    /** 포인터 잠금이 전환될 때까지 대상 태그를 반복 조회할 수 있게 한다. */
    const lock = () => page.evaluate(/** 페이지에서 현재 잠긴 요소의 태그만 읽는다. */ () => document.pointerLockElement?.tagName);
    await expect.poll(lock).toBe('CANVAS');
    await page.keyboard.down('w');
    await page.mouse.down();
    await page.clock.fastForward(200);
    await page.keyboard.press('m');
    await expect.poll(lock).toBeUndefined();
    await page.keyboard.up('w');
    await page.mouse.up();
    await page.keyboard.press('f');
    await page.clock.fastForward(6000);
    await expect(page.locator('header')).toContainText('0.2 s');
    await page.keyboard.press('m');
    await expect.poll(lock).toBe('CANVAS');
    await expect(canvas).toBeFocused();
    const map = page.locator('.mini svg');
    const label = await map.getAttribute('aria-label');
    for (let i = 0; i < 4; i++) await page.clock.fastForward(300);
    await expect(page.locator('header')).toContainText('1.4 s');
    expect(await map.getAttribute('aria-label')).toEqual(label);
    await expect(page.locator('.combat-target')).toHaveCount(0);
  });

test('감옥에서 발견한 칸만 핀으로 고르고 작은 창에서도 확대·이동·전체 보기·해제를 쓴다',
  /** 작은 창에서 미탐색 칸을 거부한 뒤 핀과 확대·이동·전체 보기를 조작한다. */
  async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 540 });
    await page.goto('/?mode=adventure&scenario=practice_03&hero=orc&seed=field-102');
    await page.getByRole('button', { name: 'M 큰 지도' }).click();
    const atlas = page.getByRole('dialog', { name: '큰 전장 지도' });
    const svg = atlas.getByRole('img');
    const fit = await svg.getAttribute('viewBox');
    await svg.click({ position: { x: 3, y: 3 } });
    await expect(atlas.getByText('핀 해제')).toBeDisabled();
    const player = await svg.evaluate(
      /**
       * 지도 접근성 이름의 현재 칸 중심을 브라우저 클릭 좌표로 변환한다.
       * @throws 좌표나 SVG 요소를 찾지 못하면 실패한다.
       */
      element => {
        const match = element.getAttribute('aria-label')?.match(/현재 (\d+), (\d+)/);
        if (!match || !(element instanceof SVGSVGElement)) throw new Error('현 위치 없음');
        const point = new DOMPoint(Number(match[1]) + .5, Number(match[2]) + .5).matrixTransform(element.getScreenCTM() ?? undefined);
        return { x: point.x, y: point.y };
      });
    await page.mouse.click(player.x, player.y);
    await expect(atlas.getByRole('status')).toContainText('약 0칸');
    await page.mouse.wheel(0, -120);
    await expect(atlas.getByText(/전체 보기/)).toContainText('125%');
    const zoom = await svg.getAttribute('viewBox');
    await page.mouse.down();
    await page.mouse.move(player.x + 60, player.y - 10, { steps: 3 });
    await page.mouse.up();
    expect(await svg.getAttribute('viewBox')).not.toBe(zoom);
    await atlas.getByText(/전체 보기/).click();
    expect(await svg.getAttribute('viewBox')).toBe(fit);
    await atlas.getByText('핀 해제').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.mini svg')).not.toHaveAccessibleName(/목적지/);
  });

test('첫 전장 도약의 출발점과 공중 경로가 남고 화면 밖 입구도 같은 곳을 가리킨다',
  /** 작은 지도에서 점프한 네 칸과 입구 방향을 확인하고 큰 지도에 방문 여덟 칸이 남는지 본다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=hell_stroll&hero=orc&seed=full-1');
    const mini = page.locator('.mini svg');
    await expect(mini).toHaveAccessibleName(/지도 39, 48/);
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await page.keyboard.down('d');
    await page.keyboard.press('Space');
    for (const duration of [200, 400, 200]) await page.clock.fastForward(duration);
    await expect(mini).toHaveAccessibleName(/지도 42, 48/);
    for (const x of [39, 40, 41, 42]) await expect(mini.locator(`rect[x="${x}"][y="48"]`)).toBeVisible();
    for (const duration of [400, 400, 400, 100]) await page.clock.fastForward(duration);
    await page.keyboard.up('d');
    await expect(mini).toHaveAccessibleName(/입구 서쪽/);
    await page.keyboard.press('m');
    await expect(page.getByRole('dialog').getByRole('img')).toHaveAccessibleName(/방문 8칸/);
  });

test('정규 모험에서 큰 지도를 바로 닫으면 시점에 초점을 돌려주고 마우스 잠금도 복원한다',
  /** 정규 화의 재개 버튼은 전장 지도 앞에 놓이므로 복귀 대상은 시점이어야 한다. */
  async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&scenario=hell_stroll&hero=warrior&seed=field-1');
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.getByText('탐험 시작').click();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeFocused();
    await page.keyboard.press('m');
    await expect(page.getByRole('dialog', { name: '큰 전장 지도' })).toBeVisible();
    await page.keyboard.press('m');
    await expect(canvas).toBeFocused();
    /** 실제 잠금과 맞물릴 때만 늦게 도착하는 해제 알림도 확인한다. */
    const locked = () => canvas.evaluate(/** 현재 시점이 포인터를 소유하고 있는지 확인한다. */
      element => document.pointerLockElement === element);
    await canvas.click();
    await expect.poll(locked).toBe(true);
    await page.keyboard.press('m');
    await page.keyboard.press('m');
    await expect.poll(locked).toBe(true);
    await expect(canvas).toBeFocused();
    await page.clock.fastForward(200);
    await expect(page.locator('header')).toContainText('0.2 s');
    await page.evaluate(/** 이후의 직접 해제는 정상적으로 정지해야 한다. */ () => document.exitPointerLock());
    await expect(page.getByText('마우스 잠금 해제')).toBeVisible();
  });
