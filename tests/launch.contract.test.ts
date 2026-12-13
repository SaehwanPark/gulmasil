import { expect, it } from 'vitest';
import { openClockSession } from '../src/application/clockSession.ts';
import { parseLaunch } from '../src/application/launch.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';

const content = getNodeContentPack();

it('두 모드의 주소와 모험 세션이 다섯 직업에 같은 시나리오 경계를 적용한다', () => {
  for (const scenario of content.scenarios.keys()) {
    const supported = ['deep_gauntlet', 'deep_campaign', 'crypt_relic', 'golden_abyss', 'forgotten_kingdom', 'seven_citadels'].includes(scenario);
    for (const hero of content.classes.keys()) {
      const seed = 'choice';
      const query = new URLSearchParams({ mode: 'classic', scenario, hero, seed });
      const run = { classId: hero, scenarioId: scenario, seed };
      expect(parseLaunch(query, content)).toEqual({ mode: 'classic', ...run });
      query.set('mode', 'adventure');
      expect(parseLaunch(query, content)).toEqual(supported ? { mode: 'adventure', ...run } : undefined);
      const session = openClockSession({
        schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: content.version,
        inputs: [], timeMs: 0, ...run,
      }, content, false);
      expect(session?.state.game.scenarioId).toBe(supported ? scenario : undefined);
    }
  }
});
