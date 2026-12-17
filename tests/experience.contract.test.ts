import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { awardXp, createNewRun } from '../src/engine/step.ts';

const pack = getNodeContentPack();
const game = createNewRun('travel-1', pack, undefined, 'deep_gauntlet');

it.each([
  [0, 1, 0, 30],
  [30, 2, 30, 90],
  [45, 2, 30, 90],
  [187, 4, 180, 300],
])('한 번에 %i XP를 지급한 뒤 저장해도 최종 레벨의 구간을 표시한다',
  /** 한 번의 경험치 지급으로 넘은 레벨 수에 관계없이 저장 복원 뒤 현재 구간과 다음 레벨까지의 잔여량을 확인한다. */
  (total, level, start, next) => {
    const player = awardXp(game.player, total, [], pack, game.classId);
    const state = startAdventure({ ...game, player }, pack);
    const saved = decodeAdventure(encodeAdventure(state), pack);
    if (!saved) throw new Error('승급 후 복원 실패');
    for (const clock of [state, saved.state]) {
      const view = observeExperimentalClock(clock, pack).observation;
      expect(view.level).toBe(level);
      expect(view.player.experience).toEqual({ total, start, next, earned: total - start, required: next - start, remaining: next - total });
    }
  });
