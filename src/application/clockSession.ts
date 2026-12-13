import { supportsMode, compatibleAdventurePack } from './scenarioAccess.ts';
import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { createNewRun, ENGINE_VERSION } from '../engine/step.ts';
import { advanceExperimentalClock, startAdventure, type ExperimentalClockState } from './experimentalClock.ts';
import { clockTrace, replayClock, replayLimit } from './clockReplay.ts';

/** 입력 기록의 버전 허용 목록과 재생 규칙을 함께 관리한다. */
const replayRules = {
  '2.8.5': 8, '2.9.0': 8, '2.10.0': 9, '2.11.0': 10, '2.12.0': 10, '2.13.0': 10,
  '2.14.0': 10, '2.15.0': 11, '2.16.0': 12, '2.17.0': 13, '2.18.0': 14, '2.18.1': 14, '2.18.2': 14, '2.19.0': 14, '2.20.0': 14, '2.21.0': 14, '2.22.0': 14, '2.23.0': 14, '2.24.0': 14, '2.25.0': 14, '2.26.0': 14, '2.27.0': 14, '2.28.0': 14, '2.29.0': 14, '2.30.0': 14, [ENGINE_VERSION]: 14,
} as const;

export const clockSave = z.strictObject({
  schema: z.literal(1),
  mode: z.literal('adventure'),
  version: z.custom<keyof typeof replayRules>(value => typeof value === 'string' && Object.hasOwn(replayRules, value)),
  contentVersion: z.string(),
  seed: z.string().min(1).max(256),
  scenarioId: z.string(),
  classId: z.string(),
  inputs: clockTrace,
  timeMs: z.number().int().min(0).max(replayLimit.timeMs),
});
type Save = z.infer<typeof clockSave>;
export interface ClockSession {
  readonly state: ExperimentalClockState;
  readonly save: Save;
}

/** 입력과 진행 시각을 함께 기록해 정지와 같은 시각에 남은 사건도 순서대로 복원한다. */
export function runClockBatch(session: ClockSession, inputs: Save['inputs'], target: number, content: ContentPack) {
  if (session.save.inputs.length + inputs.length + 1 > replayLimit.entries - 1 || target > replayLimit.timeMs ||
    inputs.some((input) => input.at > target)) return { ok: false, reason: 'trace_limit' } as const;
  const replay = replayClock(session.state, inputs, content);
  if (!replay.ok) return replay;
  const advanced = advanceExperimentalClock(replay.state, target, content);
  if (!advanced.ok) return advanced;
  const state = advanced.state;
  const history: Save['inputs'] = [...session.save.inputs, ...inputs, { command: 'advance', at: state.timeMs }];
  return { ok: true, session: { state, save: { ...session.save, inputs: history, timeMs: state.timeMs } } } as const;
}

export function openClockSession(raw: unknown, content: ContentPack, restore: boolean): ClockSession | undefined {
  const parsed = clockSave.safeParse(raw);
  if (!parsed.success) return undefined;
  if (parsed.data.version === '2.8.5' && parsed.data.contentVersion !== '1.1.4.2.3.1') return undefined;
  const record = parsed.data;
  if (!compatibleAdventurePack(record.contentVersion, content.version, record.scenarioId, replayRules[record.version]) ||
    !content.classes.has(record.classId) || !supportsMode(content.scenarios.get(record.scenarioId), 'adventure') ||
    record.inputs.some(input => input.at > record.timeMs)) return undefined;
  const save: Save = { ...record, contentVersion: content.version,
    version: record.version === '2.8.5' ? '2.9.0' : record.version };
  const game = createNewRun(save.seed, content, undefined, save.scenarioId, save.classId);
  const rules = replayRules[save.version];
  const initial = startAdventure(game, content, rules);
  const replay = replayClock(initial, save.inputs, content);
  if (!replay.ok || replay.state.timeMs !== save.timeMs) return undefined;
  if (!restore || replay.state.paused) return { state: replay.state, save };
  if (save.inputs.length >= replayLimit.entries) return undefined;
  return {
    state: { ...replay.state, steering: undefined, paused: true },
    save: { ...save, inputs: [...save.inputs, { command: 'pause', at: save.timeMs }] },
  };
}
