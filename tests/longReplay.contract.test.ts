import { expect, it } from 'vitest';
import { openClockSession, runClockBatch } from '../src/application/clockSession.ts';
import { replayLimit } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';

const pack = getNodeContentPack();
const baseline = {
  schema: 1, mode: 'adventure', version: '2.31.0', contentVersion: '1.1.6.3.6.1',
  seed: 'survey-3', scenarioId: 'mist_march', classId: 'warrior', inputs: [], timeMs: 0,
};

/**
 * 긴 입력 기록의 대조를 위해 규칙 14 영지의 새 세션을 연다.
 * @throws Error - 기준 세션 구성에 실패했을 때.
 */
function start() {
  const session = openClockSession(baseline, pack, false);
  if (!session) throw new Error('규칙 14 시작 실패');
  return session;
}

/** 시작 시각 다음부터 같은 간격(ms)의 절대 전진 명령을 만든다. */
function advances(from: number, until: number, step: number) {
  return Array.from({ length: (until - from) / step }, /** 시작 시각을 중복 제출하지 않도록 첫 간격부터 더한다. */ (_, index) =>
    ({ command: 'advance' as const, at: from + (index + 1) * step }));
}

it.each([
  [18_000, 1],
  [5_400_000, 60_000],
])('마을에서 %ims 진행 중 복원해도 시간 분할과 무관하게 같은 상태가 된다',
  /** 작은 간격의 다수 입력과 긴 시간의 큰 간격 입력에서 중간 복원과 연속 재생을 비교한다. */
  (end, step) => {
    const initial = start();
    const middle = end / 2;
    const first = runClockBatch(initial, advances(0, middle, step), middle, pack);
    if (!first.ok) throw new Error(first.reason);
    const restored = openClockSession(JSON.parse(JSON.stringify(first.session.save)), pack, true);
    if (!restored) throw new Error('중간 복원 실패');
    const last = runClockBatch(restored, [
      { command: 'resume', at: middle }, ...advances(middle, end, step),
    ], end, pack);
    if (!last.ok) throw new Error(last.reason);
    const direct = runClockBatch(initial, advances(0, end, step === 1 ? 100 : 30_000), end, pack);
    if (!direct.ok) throw new Error(direct.reason);
    expect(last.session.state).toMatchObject({ timeMs: end, rules: 14 });
    expect(last.session.state).toEqual(direct.session.state);
    const save = last.session.save;
    expect(openClockSession(save, pack, false)?.state).toEqual(direct.session.state);
    expect(openClockSession({ ...save, inputs: save.inputs.slice(0, -2) }, pack, false)).toBeUndefined();
  });

it('누적 기록 및 단일 전진 한도 위반을 구분하고 원래 세션을 보존한다',
  /** 누적 한도와 한 번의 전진 한도에서 서로 다른 거부와 기존 세션 보존을 검증한다. */
  () => {
    const session = start();
    expect(runClockBatch(session, [], 60_001, pack)).toMatchObject({ ok: false, reason: 'time_budget' });
    expect(runClockBatch(session, [], replayLimit.timeMs + 1, pack)).toEqual({ ok: false, reason: 'trace_limit' });
    const inputs = advances(0, replayLimit.entries, 1);
    expect(runClockBatch(session, inputs, inputs.length, pack)).toEqual({ ok: false, reason: 'trace_limit' });
    expect(session.save).toEqual({ ...baseline, contentVersion: pack.version });
  });

it('건수 이내라도 복원 문자열 한도를 넘는 입력은 실행 전에 거부한다',
  /** 입력 개수는 허용 범위로 두고 직렬화 크기만 초과시켜 거부 이유를 분리한다. */
  () => {
    const intent = { kind: 'shoot', targetId: 'x'.repeat(256) } as const;
    const inputs = Array.from({ length: 30_000 },
      /** 시계 진행 없이 같은 큰 명령을 반복해 문자열 크기를 키운다. */
      () => ({ command: 'submit' as const, intent, at: 0 }));
    expect(runClockBatch(start(), inputs, 0, pack)).toEqual({ ok: false, reason: 'trace_limit' });
  });
