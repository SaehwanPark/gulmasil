import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';

const pack = getNodeContentPack();
/**
 * 공격 기록을 비교할 입력 구간을 재생한다.
 * @throws 공격 입력이 거부되면 사유를 전달한다.
 */
function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([
  ['goblin_archer', 0, 800], ['orc', 360, 900], ['fire_elemental', 300, 700],
] as const)('%s 반복 공격을 한꺼번에 받거나 판정 경계에서 분할·복원해도 공개 사건과 공격 ID가 같다',
  /** 영웅별 판정 경계에서 저장한 반복 공격과 일괄 진행의 사건·공격 기록을 대조한다. */
  (hero, impact, period) => {
    const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', hero), pack);
    const held = play(initial, [{ command: 'primary', down: true, at: 0 }]);
    const end = { command: 'advance', at: period + impact + 10 } as const;
    const batch = play(held, [end]);
    const split = play(held, [{ command: 'advance', at: period }]);
    expect(play(split, [end])).toEqual(batch);
    const restored = decodeAdventure(encodeAdventure(split), pack);
    if (!restored) throw new Error('복원 실패');
    const again = play(restored.state, [{ command: 'resume', at: period }, end]);
    expect(again.combat).toEqual(batch.combat);
    expect(again.publicEvents).toEqual(batch.publicEvents);
    expect(batch.combat?.flatMap(
      /** 공격이 있는 행에서 준비 시작과 판정 시각 쌍을 읽는다. */
      r => r.attack ? [[r.attack.start, r.at]] : []))
      .toEqual([[0, impact], [period, period + impact]]);
  });

it('장시간 공격은 최근 64개 판정만 남기며 원거리 명중에 대상 식별자를 더하지 않는다',
  /** 공개 명중 기록의 대상 비공개와 60초 연타 후 64건 보존 상한을 검사한다. */
  () => {
    const initial = startAdventure(createNewRun('battle-1', pack, undefined, 'practice_10', 'goblin_archer'), pack);
    const held = play(initial, [{ command: 'primary', down: true, at: 0 }]);
    expect(held.combat).toEqual([{ at: 0, from: 1, to: 1, attack: { start: 0, kind: 'shoot', outcome: 'hit' } }]);
    const court = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'orc'), pack);
    expect(play(court, [{ command: 'primary', down: true, at: 0 }, { command: 'advance', at: 60000 }]).combat).toHaveLength(64);
  });
