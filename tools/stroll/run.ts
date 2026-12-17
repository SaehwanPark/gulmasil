import type { ClockRules, CombatTrial } from '../../src/application/clockRules.ts';
import { type ContentPack } from '../../src/content/schema.ts';
import { createNewRun } from '../../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { decide, settings, type Memory, type Trial } from './policy.ts';

/**
 * 정책 표본의 목표 시각(ms)까지 진행한다.
 * @throws Error - 모험 시계가 시간 진행을 거부한 경우.
 */
function advance(state: ExperimentalClockState, at: number, pack: ContentPack) {
  const result = advanceExperimentalClock(state, at, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

type Stop = 'victory' | 'defeat' | 'abandoned' | 'timeout' | 'unsupported' | 'stalled' | 'rejected';

/** 정책에는 공개 관찰만 넘긴다. 거부 시 원자적 배치 전 상태와 실패 입력을 분리해 보관한다. */
export function run(spec: Trial, pack: ContentPack, timeoutMs?: number, rules?: ClockRules, layoutRules = rules, trial?: CombatTrial) {
  const defaults = settings(spec.policy);
  const config = { ...defaults, timeoutMs: timeoutMs ?? defaults.timeoutMs };
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs <= 0 || config.timeoutMs % config.sampleMs !== 0) {
    throw new Error('종료 시각은 150ms 단위의 양수여야 합니다.');
  }
  // 전투 대조에만 예전 배치를 고정한다. 정식 플레이와 저장 경로에는 선택지가 없다.
  const start = startAdventure(createNewRun(spec.seed, pack, undefined, spec.scenarioId, spec.classId), pack, layoutRules);
  const initial: ExperimentalClockState = { ...start, rules: rules ?? start.rules, ...(trial && { trial }) };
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
    const bodies = decision.targets.map(
      /** 정책이 인식한 좌표를 기록하되 식별되지 않은 몸체에는 적 정보를 덧붙이지 않는다. */
      t => ({
        pos: t.pos, id: t.enemy?.id, role: t.enemy?.role, hp: t.enemy?.hp, threat: t.enemy?.warning,
      }));
    samples.push({ timeMs, cover: decision.cover, pos: v.position, hp: v.player.hp, bodies, warnings: v.visibleTelegraphs,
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
    if (state.publicEvents.slice(before).some(
      /** 플레이어가 실제 피해를 준 공개 사건을 진행 정체 시간의 갱신 근거로 삼는다. */
      e => e.type === 'attacked' &&
        e.attackerId === v.player.id && e.damage > 0)) progress = state.timeMs;
  }
  for (const row of state.combat ?? []) if (!recorded.has(row)) timeline.push(row);
  const summary = { ...spec, stop, timeMs: state.timeMs, hp: state.game.player.hp, collectedAt, rejection };
  return { initial, state, summary, config, inputs, samples, timeline };
}
