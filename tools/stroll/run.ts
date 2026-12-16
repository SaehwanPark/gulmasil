import { type ContentPack } from '../../src/content/schema.ts';
import { createNewRun } from '../../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { decide, settings, type Memory, type Trial } from './policy.ts';

function advance(state: ExperimentalClockState, at: number, pack: ContentPack) {
  const result = advanceExperimentalClock(state, at, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

type Stop = 'victory' | 'defeat' | 'abandoned' | 'timeout' | 'unsupported' | 'stalled' | 'rejected';

/** 정책에는 공개 관찰만 넘긴다. 거부 시 원자적 배치 전 상태와 실패 입력을 분리해 보관한다. */
export function run(spec: Trial, pack: ContentPack, timeoutMs?: number) {
  const defaults = settings(spec.policy);
  const config = { ...defaults, timeoutMs: timeoutMs ?? defaults.timeoutMs };
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs <= 0 || config.timeoutMs % config.sampleMs !== 0) {
    throw new Error('종료 시각은 150ms 단위의 양수여야 합니다.');
  }
  const initial = startAdventure(createNewRun(spec.seed, pack, undefined, spec.scenarioId, spec.classId), pack);
  let state = initial;
  let memory: Memory = { home: observeExperimentalClock(initial, pack).observation.position };
  const inputs: ReturnType<typeof decide>['inputs'] = [];
  const samples = [];
  // 최근 창이 밀려도 150ms마다 새 판정을 수집한다. 동일 ms의 서로 다른 판정을 합치지 않는다.
  const timeline = [];
  const recorded = new Set<NonNullable<typeof state.combat>[number]>();
  let rejection;
  let stop: Stop = 'timeout';
  const visited = new Set<string>();
  let progress = 0;
  let collectedAt: number | undefined;
  while (state.timeMs <= config.timeoutMs) {
    for (const row of state.combat ?? []) {
      if (!recorded.has(row)) {
        timeline.push(row);
        recorded.add(row);
      }
    }
    const frame = observeExperimentalClock(state, pack);
    const { observation: v, timeMs } = frame;
    if (v.relicCollected) collectedAt ??= timeMs;
    if (v.status !== 'playing') { stop = v.status; break; }
    if (frame.decisionPending) { stop = 'unsupported'; break; }
    if (timeMs === config.timeoutMs) break;
    const key = [v.player.pos.x, v.player.pos.y, v.relicCollected].join('/');
    if (!visited.has(key)) progress = timeMs;
    visited.add(key);
    if (spec.policy !== 'wait' && timeMs - progress >= config.stallMs) { stop = 'stalled'; break; }
    const decision = decide(frame, memory, config);
    memory = decision.memory;
    const bodies = decision.targets.map(t => ({
      pos: t.pos, id: t.enemy?.id, role: t.enemy?.role, hp: t.enemy?.hp, threat: t.enemy?.warning,
    }));
    samples.push({ timeMs, pos: v.position, hp: v.player.hp, bodies, warnings: v.visibleTelegraphs,
      readyAt: frame.playerReadyAt, objective: memory.objective, collected: v.relicCollected });
    const before = state.publicEvents.length;
    state = advance(state, timeMs + config.delayMs, pack);
    if (state.game.status !== 'playing' || state.paused || state.game.pendingBossReward) continue;
    const next = replayClock(state, decision.inputs, pack);
    if (!next.ok) {
      rejection = { ...next, attempted: decision.inputs };
      stop = 'rejected';
      break;
    }
    inputs.push(...decision.inputs);
    state = advance(next.state, timeMs + config.sampleMs, pack);
    if (state.publicEvents.slice(before).some(e => e.type === 'attacked' &&
      e.attackerId === v.player.id && e.damage > 0)) progress = state.timeMs;
  }
  for (const row of state.combat ?? []) if (!recorded.has(row)) timeline.push(row);
  const summary = { ...spec, stop, timeMs: state.timeMs, hp: state.game.player.hp, collectedAt, rejection };
  return { initial, state, summary, config, inputs, samples, timeline };
}
