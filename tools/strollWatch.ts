import { deepStrictEqual } from 'node:assert';
import { pursuing } from '../src/application/awareness.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import { travel } from './stroll/travel.ts';

const pack = getNodeContentPack();
type Inputs = Parameters<typeof replayClock>[1];

/** 사후 진단 전용. 100ms마다 직접 추격과 수색을 구분하고 마지막 추격 뒤에 재발견되지 않은 시간만 이탈로 센다. */
function inspect(initial: ExperimentalClockState, inputs: Inputs) {
  const end = inputs.at(-1)?.at ?? 0;
  let state = initial;
  let first: number | undefined, last: number | undefined;
  let firstLoss: number | undefined, lastClue: number | undefined;
  let peak = 0, cursor = 0;
  for (let sample = 0; sample < end + 100; sample += 100) {
    const at = Math.min(sample, end);
    const start = cursor;
    while (cursor < inputs.length && (inputs[cursor]?.at ?? Infinity) <= at) cursor++;
    const result = replayClock(state, [...inputs.slice(start, cursor), { at, command: 'advance' }], pack);
    if (!result.ok) throw new Error([at, start + result.index, result.reason].join(' '));
    state = result.state;
    const tracking = state.enemies.filter(/** 남아 있는 목격 단서 중 실제 추격에 해당하는 적만 고른다. */ e => pursuing(e.sighting));
    if (tracking.length) {
      first ??= at;
      last = at;
      peak = Math.max(peak, tracking.length);
    } else if (first !== undefined) firstLoss ??= at;
    if (state.enemies.some(/** 추격 해제 뒤에도 수색 단서가 있는지 확인한다. */ e => e.sighting)) lastClue = at;
  }
  /** 마지막 양성 표본 다음 시각을 종료 상한으로 삼되 끝까지 남거나 관찰되지 않으면 null을 쓴다. */
  const cleared = (t: number | undefined) => t !== undefined && t < end ? Math.min(t + 100, end) : null;
  return { state, report: {
    version: ENGINE_VERSION, rules: initial.rules, seed: initial.game.seed, scene: initial.game.scenarioId,
    first: first ?? null, peak, firstLoss: firstLoss ?? null, lastLoss: cleared(last), searchEnd: cleared(lastClue),
    count: inputs.length, end, hp: state.game.player.hp, pos: state.game.player.pos,
  } };
}

const west = -Math.PI / 2;
const court = .55, prison = .18;
const routes = [
  ['practice_02', 'advance', [[0, court], [3000, court + Math.PI], [6000, null]]],
  ['practice_02', 'lure', [[0, court], [1800, court + Math.PI], [2800, west], [3900, 0], [6900, null]]],
  ['practice_02', 'bypass', [[0, 0], [1200, west], [2400, 0], [4200, null]]],
  ['practice_03', 'advance', [[0, 0], [3000, Math.PI], [6000, null]]],
  ['practice_03', 'lure', [[0, prison], [1700, prison + Math.PI], [3700, west], [7900, 0], [9400, null]]],
  ['practice_03', 'bypass', [[0, west], [4200, 0], [5700, null]]],
] as const;

for (const [id, route, steps] of routes) {
  const initial = startAdventure(createNewRun('court-1', pack, undefined, id, 'orc'), pack);
  const inputs: Inputs = [...steps.map(
    /** 고정된 시각·방향 쌍을 이동 입력으로 바꿔 같은 경로를 재생한다. */
    ([at, yaw]) => ({ at, command: 'steer' as const, yaw })), { command: 'advance', at: 12000 }];
  console.log(JSON.stringify({ route, inputs, ...inspect(initial, inputs).report }));
}

// 미리 결정된 전방 돌파 입력을 그대로 재생한다. 시선을 읽는 진단이 조작이나 전투 결과를 바꾸면 실패한다.
for (const { id } of practices) {
  const run = travel({ classId: 'orc', route: id, seed: 'battle-1', aim: 'body' }, pack, 'clear');
  const { state, report } = inspect(run.initial, run.inputs);
  deepStrictEqual(state, run.state);
  console.log(JSON.stringify({ route: 'clear', ...report, outcome: run.summary.stop, failure: run.summary.interrupted }));
}
