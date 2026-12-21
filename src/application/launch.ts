import { episodes, isTestScenario } from './episodes.ts';
import { heroFor } from '../content/heroes.ts';
import { supportsMode } from './scenarioAccess.ts';
import type { ContentPack } from '../content/schema.ts';

export interface Launch {
  mode: 'classic' | 'adventure';
  seed: string;
  scenarioId: string;
  classId: string;
}

/** 직접 진입 시에도 검증을 거친다. 기존 실험 링크의 시드와 직업은 유지한다. */
export function parseLaunch(query: URLSearchParams, content: ContentPack, tests = false): Launch | undefined {
  const mode = query.get('mode');
  if (mode !== 'classic' && mode !== 'adventure') return undefined;
  const classId = query.get('hero') ?? 'warrior';
  const scenarioId = query.get('scenario') ?? episodes[0];
  if (isTestScenario(scenarioId) && !tests) return undefined;
  const scenario = content.scenarios.get(scenarioId);
  if (!supportsMode(scenario, mode) || !heroFor(content, scenarioId, classId, mode)) return undefined;
  const seed = query.get('seed')?.trim() ?? 'abyss-0';
  if (!seed || seed.length > 256) return undefined;
  return { mode, seed, scenarioId, classId };
}
