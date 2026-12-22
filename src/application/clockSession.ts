import type { clockRules, currentClockRules } from './clockRules.ts';
import { heroFor } from '../content/heroes.ts';
import { supportsMode, compatibleAdventurePack } from './scenarioAccess.ts';
import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { createNewRun, type ENGINE_VERSION } from '../engine/step.ts';
import { advanceExperimentalClock, setExperimentalPaused, startAdventure, type ExperimentalClockState } from './experimentalClock.ts';
import { clockTrace, replayClock, replayLimit } from './clockReplay.ts';

/**
 * 이미 발행한 기록을 보존하도록 버전은 리터럴로 남긴다. 새 버전은 해당 규칙과 함께 추가한다.
 * 현재 버전이 빠지거나 다른 규칙을 가리키면 타입 검사에서 거부한다.
 */
const replayRules = {
  '2.8.5': 8, '2.9.0': 8, '2.10.0': 9, '2.11.0': 10, '2.12.0': 10, '2.13.0': 10,
  '2.14.0': 10, '2.15.0': 11, '2.16.0': 12, '2.17.0': 13, '2.18.0': 14, '2.18.1': 14, '2.18.2': 14, '2.19.0': 14, '2.20.0': 14, '2.21.0': 14, '2.22.0': 14, '2.23.0': 14, '2.24.0': 14, '2.25.0': 14, '2.26.0': 14, '2.27.0': 14, '2.28.0': 14, '2.29.0': 14, '2.30.0': 14, '2.31.0': 14, '2.31.1': 14, '2.32.0': 14, '2.32.1': 14, '2.33.0': 15, '2.34.0': 16, '2.35.0': 17, '2.36.0': 17, '2.37.0': 17, '2.38.0': 17, '2.39.0': 18, '2.40.0': 19, '2.41.0': 19, '2.42.0': 19, '2.43.0': 20, '2.44.0': 20, '2.45.0': 20, '2.46.0': 20, '2.46.1': 20, '2.47.0': 20, '2.48.0': 20, '2.49.0': 20, '2.50.0': 21, '2.51.2': 21, '2.51.3': 21, '2.51.4': 22, '2.51.5': 22, '2.52.0': 23, '2.53.0': 24, '2.54.0': 25, '2.55.0': 26, '2.56.0': 27, '2.57.0': 28, '2.58.0': 29, '2.59.0': 30, '2.60.0': 31, '2.61.0': 32, '2.62.0': 33, '2.63.0': 34, '2.64.0': 35, '2.64.1': 35, '2.65.0': 36, '2.65.1': 36, '2.66.0': 36, '2.67.0': 36, '2.68.0': 37, '2.68.1': 37, '2.69.0': 37, '2.69.1': 37, '2.70.0': 37, '2.71.0': 37, '2.72.0': 37, '2.73.0': 37, '2.74.0': 37, '2.75.0': 37, '2.75.1': 37, '2.76.0': 37, '2.77.0': 37, '2.77.1': 37, '2.78.0': 37, '2.79.0': 37, '2.80.0': 37, '2.80.1': 38, '2.80.2': 38, '2.81.0': 39, '2.82.0': 40, '2.83.0': 41, '2.84.0': 42, '2.85.0': 43, '2.86.0': 44, '2.87.0': 45, '2.87.1': 46, '2.88.0': 47, '2.89.0': 48, '2.90.0': 49,
  '2.91.0': 50, '2.91.1': 50, '2.91.2': 50, '2.92.0': 51, '2.93.0': 52, '2.94.0': 53, '2.95.0': 54, '2.96.0': 55, '2.97.0': 56, '2.98.0': 57, '2.99.0': 58, '2.100.0': 59, '2.101.0': 60, '2.102.0': 61, '2.103.0': 62, '2.104.0': 63, '2.105.0': 64, '2.106.0': 65, '2.107.0': 66, '2.108.0': 67, '2.109.0': 68, '2.110.0': 69, '2.111.0': 70, '2.112.0': 71, '2.113.0': 72, '2.114.0': 73, '2.115.0': 74, '2.116.0': 75, '2.117.0': 76, '2.118.0': 77, '2.119.0': 78, '2.120.0': 79, '2.121.0': 80, '2.122.0': 81, '2.123.0': 82,
  '2.124.0': 83, '2.124.1': 83, '2.124.2': 83, '2.124.3': 83, '2.124.4': 83, '2.124.5': 83, '2.124.6': 83, '2.124.7': 83, '2.124.8': 83,
  '2.124.9': 83, '2.124.10': 83, '2.124.11': 83, '2.124.12': 83, '2.125.0': 84, '2.126.0': 85, '2.127.0': 86, '2.127.1': 86, '2.128.0': 87, '2.129.0': 88, '2.129.1': 89,
} as const satisfies Record<string, z.infer<typeof clockRules>> & Record<typeof ENGINE_VERSION, typeof currentClockRules>;

export const clockSave = z.strictObject({
  schema: z.literal(1),
  mode: z.literal('adventure'),
  version: z.custom<keyof typeof replayRules>(
    /** 재생 규칙 표에 직접 등록된 버전 문자열만 받는다. */
    value => typeof value === 'string' && Object.hasOwn(replayRules, value)),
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
  /** 입력마다 구분자 한 글자를 포함한 JSON 길이. 매번 전체 기록을 직렬화하지 않는다. */
  readonly inputChars: number;
}

/** 입력별 JSON 길이와 구분자를 더해 저장 크기 한도를 점검할 문자 수를 구한다. */
function inputChars(inputs: Save['inputs']) {
  return inputs.reduce(
    /** 개별 입력에 구분자 한 글자를 포함해 누적한다. */
    (total, input) => total + JSON.stringify(input).length + 1, 0);
}

/** 입력과 진행 시각을 함께 기록해 정지와 같은 시각에 남은 사건도 순서대로 복원한다. */
export function runClockBatch(session: ClockSession, inputs: Save['inputs'], target: number, content: ContentPack) {
  if (session.save.inputs.length + inputs.length + 1 > replayLimit.entries - 1 || target > replayLimit.timeMs ||
    inputs.some(
      /** 진행 목표 시각 이후로 예약된 입력이 있으면 묶음을 거부한다. */
      (input) => input.at > target)) return { ok: false, reason: 'trace_limit' } as const;
  const chars = session.inputChars + inputChars(inputs);
  // 종료 시각과 복원용 pause, 이번 advance의 공간을 남긴다.
  const header = JSON.stringify({ ...session.save, inputs: [], timeMs: replayLimit.timeMs });
  if (header.length + chars + 2 * inputChars([{ command: 'advance', at: replayLimit.timeMs }]) > replayLimit.saveChars) {
    return { ok: false, reason: 'trace_limit' } as const;
  }
  const replay = replayClock(session.state, inputs, content);
  if (!replay.ok) return replay;
  const advanced = advanceExperimentalClock(replay.state, target, content);
  if (!advanced.ok) return advanced;
  const state = advanced.state;
  const end = { command: 'advance', at: state.timeMs } as const;
  const history = [...session.save.inputs, ...inputs, end];
  return { ok: true, session: { state, inputChars: chars + inputChars([end]), save: { ...session.save, inputs: history, timeMs: state.timeMs } } } as const;
}

/** 기록한 규칙으로 입력을 재생하고 복원 요청 시 정지까지 기록한다. 호환·시각·크기 검사에 실패하면 undefined를 반환한다. */
export function openClockSession(raw: unknown, content: ContentPack, restore: boolean): ClockSession | undefined {
  const parsed = clockSave.safeParse(raw);
  if (!parsed.success) return undefined;
  if (parsed.data.version === '2.8.5' && parsed.data.contentVersion !== '1.1.4.2.3.1') return undefined;
  const record = parsed.data;
  if (!compatibleAdventurePack(record.contentVersion, content.version, record.scenarioId, replayRules[record.version]) ||
    !heroFor(content, record.scenarioId, record.classId) || !supportsMode(content.scenarios.get(record.scenarioId), 'adventure') ||
    record.inputs.some(/** 저장 시각 뒤의 명령을 미리 적용하지 못하게 한다. */ input => input.at > record.timeMs)) return undefined;
  const save: Save = { ...record, contentVersion: content.version,
    version: record.version === '2.8.5' ? '2.9.0' : record.version };
  if (JSON.stringify(save).length > replayLimit.saveChars) return undefined;
  const game = createNewRun(save.seed, content, undefined, save.scenarioId, save.classId);
  const rules = replayRules[save.version];
  if (save.classId === 'swordsman' && rules < 84) return undefined;
  const initial = startAdventure(game, content, rules, save.version !== '2.37.0' && save.version !== '2.36.0');
  const replay = replayClock(initial, save.inputs, content);
  if (!replay.ok || replay.state.timeMs !== save.timeMs) return undefined;
  if (!restore || replay.state.paused) return { state: replay.state, save, inputChars: inputChars(save.inputs) };
  if (save.inputs.length >= replayLimit.entries) return undefined;
  const paused: Save = { ...save, inputs: [...save.inputs, { command: 'pause', at: save.timeMs }] };
  if (JSON.stringify(paused).length > replayLimit.saveChars) return undefined;
  return {
    inputChars: inputChars(paused.inputs),
    state: setExperimentalPaused(replay.state, true),
    save: paused,
  };
}
