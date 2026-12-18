import { replayClock } from '../../src/application/clockReplay.ts';
import type { ClockRules } from '../../src/application/clockRules.ts';
import { startAdventure } from '../../src/application/experimentalClock.ts';
import type { ContentPack } from '../../src/content/schema.ts';
import { createNewRun } from '../../src/engine/step.ts';
import { challenge } from '../../tools/stroll/duel.ts';

/**
 * 같은 사냥꾼이 실제로 걸어서 싸운 뒤 첫 증원 한 표본 전의 저장 지점으로 돌아온다.
 * @throws 연습 입력이 거부되거나 두 번째 단계까지 가지 못하면 중단한다.
 */
export function beforeWave(pack: ContentPack, rules?: ClockRules) {
  const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_10', 'ranger'), pack, rules);
  const { inputs, summary } = challenge(start, pack);
  const phase = summary.phases.find(p => p.phase === 2);
  if (!phase) throw new Error('첫 증원 미도달');
  const at = phase.at - 150;
  const replay = replayClock(start, [...inputs.filter(input => input.at <= at), { command: 'advance', at }], pack);
  if (!replay.ok) throw new Error(replay.reason);
  return replay.state;
}
