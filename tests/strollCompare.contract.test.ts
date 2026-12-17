import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { pair, plan } from '../tools/stroll/compare.ts';
import { measure } from '../tools/stroll/metrics.ts';
import { run } from '../tools/stroll/run.ts';

it('같은 배치의 반복과 다른 시드·제어기를 구별하고 최초 입력 분기를 찾는다',
  /** 같은 시드 배치를 짝지어 최초 행동 차이를 찾고 다른 제어기를 거부해야 한다. */
  () => {
    const pack = getNodeContentPack();
    const spec = { scenarioId: 'practice_10', classId: 'orc', policy: 'basic' } as const;
    const short = measure(run({ ...spec, seed: 'battle-1' }, pack));
    expect(short.summary.stop).toBe('timeout');
    expect(short.phases.collectedBy).toBeNull();
    // 기존 30초 쌍 비교와 분리한다. 회수 이후의 지표도 확인할 수 있도록 같은 조건을 60초까지 진행한다.
    const result = measure(run({ ...spec, seed: 'battle-1' }, pack, 60_000));
    const repeat = measure(run({ ...spec, seed: 'battle-2' }, pack, 60_000));
    expect(result.start.condition).toBe(short.start.condition);
    expect(result.start.condition).not.toBe(repeat.start.condition);
    expect(result.phases).toEqual(repeat.phases);
    expect(result.phases.keeper).toBeLessThan(result.phases.collectedBy ?? 0);
    expect(result.phases.collectedBy).toBeLessThan(result.phases.escaped ?? 0);
    const report = {
      plan: plan.parse({ scenes: [spec.scenarioId], heroes: [spec.classId], policies: [spec.policy], seeds: ['battle-1'] }),
      results: [result], revision: 'base', controller: 'same',
    };
    expect(
      /** 같은 보고서에서 제어기만 바꿔 짝짓기를 시도한다. */
      () => pair(report, { ...report, controller: 'new' })).toThrow('제어기');
    expect(pair(report, report).changes[0]?.firstAction).toBeNull();
    const changed = { ...result, actions: result.actions.slice(1) };
    expect(pair(report, { ...report, results: [changed] }).changes[0]?.firstAction?.index).toBe(0);
  });

it.each(['orc', 'goblin_archer'] as const)('시장에서 %s는 인장 획득 뒤 동쪽 경비를 따라가지 않고 출발문으로 돌아온다',
  /** 시장 기본 정책으로 unseen-859를 실행해 승리 종료를 확인한다. */
  classId => {
    const { summary } = run({ classId, scenarioId: 'practice_04', seed: 'unseen-859', policy: 'basic' }, getNodeContentPack());
    expect(summary.stop).toBe('victory');
  });
