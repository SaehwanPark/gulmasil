import type { ContentPack } from '../../src/content/schema.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { observeExperimentalClock, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';

/** 전장 진입 시각(ms)을 기준으로 최대 교전 수와 연속 휴식 기록을 새로 시작한다. */
function field(floor: number, entry: number) {
  return { floor, entry, active: 0, activeAt: entry, visible: 0, warnings: 0, warningsAt: entry, bolts: 0,
    quietFrom: entry, quietMs: 0 };
}

/**
 * 확정된 입력을 150ms 간격으로 다시 재생하는 사후 진단. 적 일정을 사용하는 관여 수는 정책에 전달하지 않는다.
 * 휴식은 최근 한 행동 주기 내 직접 목격, 준비 동작, 지면 예고와 날아가는 탄이 모두 없는 연속 표본이다.
 */
export function pressure(initial: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1], pack: ContentPack) {
  let state = initial;
  const results: ReturnType<typeof field>[] = [];
  const end = inputs.at(-1)?.at ?? initial.timeMs;
  let cursor = 0;
  let quiet: number | undefined;
  for (let at = initial.timeMs; at <= end; at += 150) {
    const start = cursor;
    while (cursor < inputs.length && (inputs[cursor]?.at ?? Infinity) <= at) cursor++;
    const result = replayClock(state, [...inputs.slice(start, cursor), { command: 'advance', at }], pack);
    if (!result.ok) throw new Error([at, start + result.index, result.reason].join(' '));
    state = result.state;
    const v = observeExperimentalClock(state, pack).observation;
    let row = results.at(-1);
    if (!row || row.floor !== v.currentFloor) {
      row = field(v.currentFloor, at);
      results.push(row);
      quiet = undefined;
    }
    const active = state.enemies.filter(
      /** 준비 중이거나 최근 600ms 이내 충격 외 목격이 있던 적을 사후 관여 수에 포함한다. */
      e => e.windup ||
        e.sighting && !e.sighting.impact && at - e.sighting.at <= 600).length;
    const warnings = v.visibleEnemies.filter(
      /** 공개된 공격 예고가 있는 적을 지면 예고와 별도로 센다. */
      e => e.warning).length + v.visibleTelegraphs.length + (v.barrage ? 1 : 0);
    if (active > row.active) { row.active = active; row.activeAt = at; }
    if (warnings > row.warnings) { row.warnings = warnings; row.warningsAt = at; }
    row.visible = Math.max(row.visible, v.visibleEnemies.length);
    row.bolts = Math.max(row.bolts, v.bolts?.length ?? 0);
    if (active || warnings || state.bolts?.length) quiet = undefined;
    else {
      quiet ??= at;
      if (at - quiet > row.quietMs) {
        row.quietMs = at - quiet;
        row.quietFrom = quiet;
      }
    }
  }
  return results;
}
