import { primaryAttack } from '../../src/application/clockLoot.ts';
import type { ContentPack } from '../../src/content/schema.ts';
import { advanceExperimentalClock, observeExperimentalClock, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { core, size } from '../../src/engine/stature.ts';

type Frame = ReturnType<typeof observeExperimentalClock>;
type Input = Parameters<typeof replayClock>[1][number];
/** 150ms 한 표본에서 각 축의 회전량을 ±0.45라디안으로 제한한다. */
const clamp = (x: number) => Math.max(-.45, Math.min(.45, x));

/** 150ms 관찰, 120ms 지연, 축당 3rad/s. 공개 방향과 신체를 사용하며 중앙 통로를 미리 아는 진단이다. */
function duel(frame: Frame, entry: Frame['observation']['position'], precise: boolean, sneak: boolean): Input[] {
  const { observation: view, timeMs } = frame;
  const at = timeMs + 120;
  const { position, gaze } = view;
  const melee = primaryAttack(view.classId).kind === 'melee';
  const boss = view.visibleEnemies.find(
    /** 공개된 보스와 같은 ID의 몸체에서 조준 좌표를 얻는다. */
    e => e.id === view.visibleBoss?.id);
  const scout = view.visibleEnemies.find(
    /** 3칸 안의 계급 보유 적을 보스보다 먼저 상대한다. */
    e => e.rank && Math.hypot(e.pos.x - position.x, e.pos.y - position.y) < 3);
  const enemy = scout ?? boss;
  const dx = (enemy?.pos.x ?? entry.x) - position.x;
  const dy = position.y - (enemy?.pos.y ?? entry.y - 8);
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dx, dy);
  const current = gaze?.yaw ?? 0, tilt = gaze?.pitch ?? 0;
  const delta = angle - current + .025 * Math.sin((timeMs / 150 + 1) * 1.3);
  const yaw = current + clamp(Math.atan2(Math.sin(delta), Math.cos(delta)));
  const weak = precise && enemy?.stature === 'heart' && enemy.phase === 3;
  const height = weak ? core.height * size.heart : (enemy?.lift ?? 0) + (enemy?.stature === 'gallery' ? 1.3 : .8);
  const desired = Math.atan2(height - .86, distance - (weak ? core.forward * size.heart : 0));
  const pitch = Math.max(-1.25, Math.min(1.25, tilt + clamp(desired - tilt)));
  const mark = view.visibleTelegraphs[0];
  const dive = boss?.stature === 'gallery';
  const danger = mark && Math.hypot(mark.targetPos.x - position.x, mark.targetPos.y - position.y) < mark.radius + .6;
  const reach = boss?.stature === 'heart' ? 2.25 : 1.35;
  let steer: number | null = null;
  // 중앙 통로에서 방향 고정을 본 뒤 한 보폭 옆으로 걷는다. 날아온 탄이 지날 때까지 다시 사선에 들어가지 않는다.
  if (view.barrage?.stage === 'lock' && view.barrage.danger && view.heading === null) {
    steer = position.x > entry.x + .05 ? -Math.PI / 2 : Math.PI / 2;
  } else if (view.barrage || view.bolts?.some(b => b.pattern)) steer = null;
  else if (danger && mark) steer = dive || mark.targetPos.y < entry.y - 3 ? Math.PI : 0;
  else if (boss?.warning?.strike === 'sweep') steer = distance < 3.85 ? Math.PI : null;
  else if (mark) steer = null;
  else if (!boss) steer = 0;
  else if (dive && boss.lift) steer = position.y > entry.y - 4 ? 0 : null;
  else if (!scout && distance > (melee ? reach : 4.8)) steer = angle;
  const inputs: Input[] = [{ command: 'look', yaw, pitch, at }, { command: 'steer', yaw: steer, at, ...(sneak && { sneak }) }];
  if (enemy && timeMs >= frame.playerReadyAt && Math.cos(yaw - angle) > .94 &&
    (!melee || !enemy.lift && distance < reach + .65)) {
    inputs.push({ at, command: 'primary', down: true }, { at, command: 'primary', down: false });
  }
  return inputs;
}

/** 120초 안의 적중·처치는 공개 사건 시각으로, 단계는 첫 관찰 시각으로 집계한다. */
export function challenge(initial: ExperimentalClockState, pack: ContentPack, precise = false, sneak = false) {
  let state = initial;
  const entry = observeExperimentalClock(initial, pack).observation.player.pos;
  const inputs: Input[] = [];
  const phases: { phase: number; at: number }[] = [];
  const hits: { at: number; damage: number }[] = [];
  const start = state.timeMs;
  let killedAt: number | undefined;
  let id: string | undefined;
  for (let i = 0; i < 800; i++) {
    const frame = observeExperimentalClock(state, pack);
    const { visibleBoss: boss, status, gateSealed } = frame.observation;
    if (status !== 'playing' || !gateSealed) break;
    if (boss && boss.phase !== phases.at(-1)?.phase) {
      id = boss.id;
      phases.push({ phase: boss.phase, at: state.timeMs - start });
    }
    const next = duel(frame, entry, precise, sneak);
    const before = state.publicEvents.length;
    const wait = advanceExperimentalClock(state, state.timeMs + 120, pack);
    if (!wait.ok) throw new Error(wait.reason);
    state = wait.state;
    if (state.game.status === 'playing') {
      const accepted = replayClock(state, next, pack);
      if (!accepted.ok) throw new Error(accepted.reason);
      inputs.push(...next);
      const end = advanceExperimentalClock(accepted.state, frame.timeMs + 150, pack);
      if (!end.ok) throw new Error(end.reason);
      state = end.state;
    }
    for (const row of state.combat ?? []) {
      if (row.to <= before) continue;
      for (const event of state.publicEvents.slice(row.from, row.to)) {
        if (event.type === 'attacked' && event.targetId === id && event.attackerId === state.game.player.id) {
          hits.push({ at: row.at - start, damage: event.damage });
        }
        if (event.type === 'actor_died' && event.actorId === id) killedAt = row.at - start;
      }
    }
  }
  inputs.push({ command: 'advance', at: state.timeMs });
  const summary = { id, start, precise, phases, firstHit: hits[0]?.at, killedAt, hits: hits.length,
    damage: [...new Set(hits.map(
      /** 명중마다 가한 피해량을 추려 서로 다른 값만 보고할 수 있게 한다. */
      hit => hit.damage))], hp: state.game.player.hp, duration: state.timeMs - start };
  return { state, summary, inputs };
}
