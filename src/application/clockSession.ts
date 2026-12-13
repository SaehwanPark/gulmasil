import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { createNewRun, ENGINE_VERSION } from '../engine/step.ts';
import { advanceExperimentalClock, createExperimentalClock, type ExperimentalClockState } from './experimentalClock.ts';
import { clockTrace, replayClock } from './clockReplay.ts';

export const clockSave = z.strictObject({
  schema: z.literal(1),
  mode: z.literal('adventure'),
  version: z.literal(ENGINE_VERSION),
  contentVersion: z.string(),
  seed: z.string().min(1).max(256),
  scenarioId: z.string(),
  classId: z.string(),
  inputs: clockTrace,
  timeMs: z.number().int().min(0).max(600_000),
});
type Save = z.infer<typeof clockSave>;
export interface ClockSession {
  readonly state: ExperimentalClockState;
  readonly save: Save;
}

/** 입력과 진행 시각을 함께 기록해 정지와 같은 시각에 남은 사건도 순서대로 복원한다. */
export function runClockBatch(session: ClockSession, inputs: Save['inputs'], target: number, content: ContentPack) {
  if (session.save.inputs.length + inputs.length + 1 > 4095 || target > 600_000 ||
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
  const save = parsed.data.contentVersion === '1.1.4.2.3.1' && content.version === '1.1.5.2.4.1'
    ? { ...parsed.data, contentVersion: content.version } : parsed.data;
  if (save.contentVersion !== content.version || !content.classes.has(save.classId) ||
    !content.scenarios.get(save.scenarioId)?.adventure || save.inputs.some((input) => input.at > save.timeMs)) return undefined;
  const game = createNewRun(save.seed, content, undefined, save.scenarioId, save.classId);
  const replay = replayClock(createExperimentalClock(game), save.inputs, content);
  if (!replay.ok || replay.state.timeMs !== save.timeMs) return undefined;
  if (!restore || replay.state.paused) return { state: replay.state, save };
  if (save.inputs.length >= 4096) return undefined;
  return {
    state: { ...replay.state, steering: undefined, paused: true },
    save: { ...save, inputs: [...save.inputs, { command: 'pause', at: save.timeMs }] },
  };
}
