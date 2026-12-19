import { replayClock, type clockInput } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { marchRoute } from './marchRoute.ts';
import type { z } from 'zod';

const pack = getNodeContentPack();
const view = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation;
type Trial = ReturnType<typeof marchRoute>;
type Input = z.infer<typeof clockInput>;

/** 플레이어 명령이 거부되면 해당 시각에서 비교를 멈춘다. */
function play(state: ExperimentalClockState, ...commands: Input[]) {
  const next = replayClock(state, commands, pack);
  if (!next.ok) throw new Error(state.timeMs + ' ' + next.reason);
  return next.state;
}

/** 실제 전투를 거쳐 해당 관문 앞에 선 순간에서 분기한다. 수로의 상태나 입장 좌표를 덮어쓰지 않는다. */
function arrive(trial: Trial, node: string) {
  const gate = trial.checkpoints.find(s => view(s).portalHere?.targetNodeId === node);
  const portal = gate && view(gate).portalHere;
  if (!gate || !portal) throw new Error('진입 경로 없음 ' + node);
  const at = gate.timeMs;
  return play(gate, { command: 'submit', at, intent: {
    kind: 'portal', action: { type: 'travel_portal', portalId: portal.id },
  } }, { command: 'advance', at: at + 300 });
}

/** 100ms 간격으로 식별한 위협만 센다. 보이지 않는 적의 추적 여부와 시야 밖의 화살은 세지 않는다. */
function measure(entry: ExperimentalClockState, name: string, sneak: boolean,
  legs: readonly (readonly [yaw: number | null, ms: number])[]) {
  let s = entry;
  let seen = 0, pursuit = 0, warning = 0, arrow = 0;
  let first: number | undefined;
  for (const [yaw, ms] of legs) {
    const end = s.timeMs + ms;
    s = play(s, { command: 'steer', yaw, at: s.timeMs, sneak });
    while (s.timeMs < end) {
      const at = Math.min(end, s.timeMs + 100);
      s = play(s, { command: 'advance', at });
      const v = view(s);
      if (s.timeMs !== at || v.status !== 'playing') throw new Error('비교 중단 ' + name);
      if (v.visibleEnemies.length) seen++;
      if (v.visibleEnemies.some(e => e.reaction === '추격')) pursuit++;
      if (v.visibleTelegraphs.length || v.visibleEnemies.some(e => e.warning)) {
        first ??= s.timeMs - entry.timeMs;
        warning++;
      }
      if (v.bolts?.length) arrow++;
    }
  }
  const from = view(entry), to = view(s);
  console.log(JSON.stringify({ rules: to.rules, node: from.currentNodeId, name, sneak,
    start: from.player.pos, end: to.player.pos, ms: s.timeMs - entry.timeMs,
    seen, pursuit, warning, first: first ?? null, arrow, damage: from.player.hp - to.player.hp }));
}

const fort = marchRoute('survey-3', 'warrior', 'silver', 'fort');
const direct = arrive(fort, 'fort');
const side = arrive(marchRoute('survey-3', 'warrior', 'silver', 'fort', 'read'), 'fort');
const pass = arrive(marchRoute('survey-3', 'warrior', 'silver', 'pass'), 'pass');
const peaks = arrive(fort, 'peaks');
const west = -Math.PI / 2;
for (const [label, entrance] of [['front', direct], ['sluice', side], ['pass', pass]] as const) {
  measure(entrance, label + '-still', false, [[null, 3000]]);
  for (const sneak of [false, true]) {
    measure(entrance, label, sneak, [[entrance === side ? -west : 0, 3000]]);
    if (entrance === pass) measure(pass, 'pass-west', sneak, [[west, 1800], [0, 1200]]);
  }
}
measure(peaks, 'ridge', false, [[0, 5100]]);
measure(peaks, 'west', false, [[west, 1800], [0, 5100], [-west, 1800]]);
