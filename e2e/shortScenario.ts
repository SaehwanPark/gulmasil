import { encodeAdventure } from '../src/application/adventureSave.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import type { Page } from '@playwright/test';

/** 단기 시드에 고정된 과거 입력 검사는 시작 전에 브라우저 설정을 명시한다. */
export async function allowShortScenarios({ page }: { page: Page }) {
  await page.addInitScript(
    /** 같은 테스트의 저장 복원과 재시작에서도 설정을 유지한다. */
    () => localStorage.setItem('gulmasil:test-mode', '1'));
}

/** 2.123.0의 복도·조준점과 명중 시각을 쓰는 입력은 당시 시련 저장으로 시작한다. */
export async function legacyGauntlet(page: Page, seed: string, hero = 'warrior', lang = 'ko') {
  const pack = getNodeContentPack();
  const state = startAdventure(createNewRun(seed, pack, undefined, 'deep_gauntlet', hero), pack, 82);
  await page.addInitScript(
    /** 시련의 원래 시야와 바라보는 방향을 보존한다. */
    save => localStorage.setItem('gulmasil:adventure:save:v1', save), encodeAdventure(state));
  return '/?mode=adventure&resume=1&lang=' + lang;
}
