import { expect, it } from 'vitest';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { decide, perceive, settings, trial } from '../tools/stroll/policy.ts';
import { run } from '../tools/stroll/run.ts';

const pack = getNodeContentPack();
const spec = trial.parse({ scenarioId: 'practice_02', classId: 'orc', seed: 'court-1', policy: 'tactical' });

it('시선 밖의 몸체는 공개 진단에서만 쓰고 지연과 회전 한도를 독립적으로 적용한다',
  /** 뒤돌아선 영웅의 즉시 진단과 기본 인지를 구분하고 지연과 회전 폭을 대조한다. */
  () => {
    const initial = startAdventure(createNewRun(spec.seed, pack, undefined, 'practice_10', spec.classId), pack);
    const turned = replayClock(initial, [{ command: 'look', at: 0, yaw: Math.PI, pitch: 0 },
      { command: 'steer', at: 0, yaw: 0 }, { command: 'advance', at: 900 }], pack);
    if (!turned.ok) throw new Error(turned.reason);
    const frame = observeExperimentalClock(turned.state, pack);
    const config = settings('basic');
    expect(perceive(frame.observation, settings('instant'))).toHaveLength(1);
    expect(perceive(frame.observation, config)).toHaveLength(0);
    const { inputs } = decide(frame, { home: frame.observation.position }, config);
    const look = inputs.find(/** 시각과 회전량을 읽을 시선 입력을 찾는다. */ i => i.command === 'look');
    expect(look?.at).toBe(900 + config.delayMs);
    expect(Math.abs((look?.yaw ?? 0) - Math.PI)).toBeCloseTo(3 * config.sampleMs / 1000);
    expect(inputs.some(/** 인지하지 못한 몸체에 공격을 시도했는지 검사한다. */ i => i.command === 'primary')).toBe(false);
  });

it('같은 관찰 정책의 지연 입력은 재현되고 일괄 재생의 전투 결과와 일치한다',
  /** 정책 반복 실행의 입력과 일괄 재생한 전투 기록이 일치해야 한다. */
  () => {
    const a = run(spec, pack);
    expect(a.inputs).toEqual(run(spec, pack).inputs);
    expect(a.summary.stop).toBe('victory');
    const replay = replayClock(a.initial, [...a.inputs, { command: 'advance', at: a.summary.timeMs }], pack);
    if (!replay.ok) throw new Error(replay.reason);
    expect(replay.state.publicEvents).toEqual(a.state.publicEvents);
    expect(replay.state.combat).toEqual(a.state.combat);
  });

it.each([
  ['pyromancer', 14520, 'flame_nova'],
  ['rogue', 19920, 'acid_flask'],
] as const)('%s가 가려진 바닥에서는 기본 공격을 쓰고 다시 보일 때 범위기를 쓴다', (classId, at, skillId) => {
  const { inputs, summary } = run({ ...spec, classId }, pack, 30000, 45, 45, 'base');
  expect(summary.rejection).toBeUndefined();
  expect(inputs).toContainEqual({ command: 'primary', down: true, at });
  expect(inputs.some(i => i.at > at && i.command === 'submit' &&
    i.intent.kind === 'cast' && i.intent.skillId === skillId)).toBe(true);
});
