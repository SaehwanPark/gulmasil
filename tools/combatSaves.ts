import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { clockSave, openClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';

const pack = getNodeContentPack();
const steer = (at: number, yaw: number | null) => ({ command: 'steer', at, yaw } as const);
const look = (at: number, yaw: number, pitch: number) => ({ command: 'look', at, yaw, pitch } as const);
const hit = (at: number) => [{ command: 'primary', at, down: true }, { command: 'primary', at, down: false }] as const;
type Inputs = Parameters<typeof replayClock>[1];
type Scene = [seed: string, scenario: string, hero: string, before: Inputs, pauseMs: number, after: Inputs, endMs: number];
const scenes: Scene[] = [
  ['court-1', 'practice_03', 'warrior', [steer(120, -Math.PI / 4), steer(540, 0)], 1650,
    [steer(1650, null), ...hit(1850)], 3700],
  ['court-1', 'practice_01', 'warrior', [look(0, 0, -.25), steer(0, 0), steer(1700, null), ...hit(1700)], 1820,
    hit(2450), 3100],
  ['court-1', 'practice_01', 'ranger', [look(0, 0, -.03), ...hit(250)], 600, hit(1350), 2600],
  ['court-1', 'practice_02', 'warrior', [steer(0, 0), steer(3000, null)], 3400,
    [steer(3400, Math.PI / 2), steer(3850, null), look(5400, -Math.PI / 2, -.2), ...hit(5400)], 5900],
  ['hound-1', 'deep_campaign', 'warrior', [look(0, Math.PI / 2, -.32)], 2200,
    [steer(2250, 0), steer(2550, null), look(3000, Math.PI * .6, -.32), ...hit(3100)], 4180],
  ['shell-0', 'golden_abyss', 'warrior', [look(0, 0, -.28)], 1550, hit(1700), 3900],
  ['shell-0', 'forgotten_kingdom', 'warrior', [look(0, 0, -.28)], 1100,
    [steer(1100, Math.PI / 2), steer(1400, null), ...hit(2450)], 3600],
  ['wing-1', 'practice_09', 'warrior', [look(0, 0, .31)], 1410,
    [steer(1450, Math.PI / 2), steer(1850, null), look(2100, -.5, -.15), ...hit(2300)], 3400],
  ['court-1', 'practice_08', 'pyromancer', [steer(0, 0), steer(1450, Math.PI / 4), steer(1750, null)], 4800,
    [], 5600],
];

/** JSON 전송 뒤 엔진 자체의 버전명만 뺀다. 규칙 번호·관찰·사건·난수·전투 시각은 모두 대조한다. */
function snapshot(state: ExperimentalClockState): unknown {
  const frame = observeExperimentalClock(state, pack);
  const observation = { ...frame.observation, version: undefined };
  return JSON.parse(JSON.stringify({ view: { ...frame, observation }, events: state.publicEvents,
    rng: state.game.rng, combat: state.combat }));
}

/** 각 체크아웃의 동일한 명령으로 재개한다. 외부 자료에서 입력을 추가로 가져오지 않는다. */
function finish(state: ExperimentalClockState, after: Inputs, end: number) {
  const result = replayClock(state, [{ command: 'resume', at: state.timeMs }, ...after, { command: 'advance', at: end }], pack);
  if (!result.ok) throw new Error(result.reason);
  return snapshot(result.state);
}

const recording = z.strictObject({ save: clockSave, browser: z.string(), start: z.unknown(), end: z.unknown() });
if (process.argv[2] === 'capture') {
  for (const [seed, scenarioId, classId, inputs, timeMs, after, end] of scenes) {
    const save = { mode: 'adventure', schema: 1, contentVersion: pack.version, version: ENGINE_VERSION,
      seed, scenarioId, classId, inputs: [...inputs, { command: 'advance', at: timeMs }], timeMs };
    const original = openClockSession(save, pack, false);
    const paused = openClockSession(save, pack, true);
    ok(original && paused, scenarioId);
    console.log(JSON.stringify({ save, browser: encodeAdventure(original.state),
      start: snapshot(original.state), end: finish(paused.state, after, end) }));
  }
} else if (process.argv[2] === 'compare') {
  let index = 0;
  for await (const line of createInterface({ input: process.stdin })) {
    const scene = scenes[index++];
    ok(scene);
    const [seed, scenarioId, hero, , at, after, endMs] = scene;
    const { save, browser, start, end } = recording.parse(JSON.parse(line));
    deepStrictEqual([save.seed, save.scenarioId, save.classId, save.timeMs], [seed, scenarioId, hero, at]);
    const original = openClockSession(save, pack, false);
    const paused = openClockSession(save, pack, true);
    const restored = decodeAdventure(browser, pack);
    ok(original && paused?.state.paused && restored?.state.paused, save.scenarioId);
    deepStrictEqual(snapshot(original.state), start);
    for (const state of [paused.state, restored.state]) deepStrictEqual(finish(state, after, endMs), end);
    console.log(save.version, original.state.rules, save.scenarioId, save.classId, save.timeMs, endMs);
  }
  equal(index, scenes.length);
} else throw new Error('capture | compare');
