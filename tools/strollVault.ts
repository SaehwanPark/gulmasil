import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { eyeHeight, groundHeight } from '../src/engine/elevation.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { raidInputs } from './stroll/raid.ts';

const pack = getNodeContentPack();
type Input = Parameters<typeof replayClock>[1][number];

/** field-1 지점을 제공한 진단. 적 일정은 결과 기록에만 쓰고 사격은 공개된 대장의 중심을 향한다. */
function trial(gear: 'weapon' | 'armor', route: 'front' | 'quiet' | 'roof' | 'focus') {
  let state = startAdventure(createNewRun('field-1', pack, undefined, 'practice_02', 'goblin_archer'), pack);
  const field = getCurrentFloorState(state.game);
  const prize = field.groundItems.find(/** 검증할 장비 종류에 해당하는 보관소 물품을 찾는다. */ e => e.item.kind === gear);
  if (!prize) throw new Error(gear);
  const plan = raidInputs(0, field.map.startPos, prize.pos, 'court');
  const side = gear === 'weapon' ? -Math.PI / 2 : Math.PI / 2;
  const captain = field.enemies.find(
    /** 해당 보관소를 담당하는 부대의 대장을 식별한다. */
    e => e.company?.rank === 'captain' && e.company.band === 'court-' + gear);
  if (!captain) throw new Error('대장 누락');
  const leader = captain.id;
  const members = new Map(field.enemies.filter(
    /** 지정한 대장과 같은 부대에 속한 개체만 추린다. */
    e => e.company?.band === captain.company?.band).map(
    /** 경계·지원 측정을 위해 개체 ID에 원래 계급을 연결한다. */
    e => [e.id, e.company?.rank]));
  const assisted = new Set<string>();
  const ordered = new Set<string>();
  let seenAt: number | undefined, killedAt: number | undefined, peak = 0, after = 0;
  /**
   * 입력을 재생하고 경비대의 추적·지원·지휘 변화를 사후 계측한다.
   * @throws Error - 거부 원인과 해당 입력을 남기고 실행을 중단한다.
   */
  function apply(...batch: Input[]) {
    const r = replayClock(state, batch, pack);
    if (!r.ok) throw new Error(r.reason + JSON.stringify(batch[r.index]));
    state = r.state;
    const local = state.enemies.filter(/** 다른 구역의 적을 제외하고 지정 부대의 일정만 읽는다. */ e => members.has(e.id));
    if (!local.some(/** 대장이 사라진 시점을 기록하기 위해 잔존 명단을 확인한다. */ e => e.id === leader)) killedAt ??= state.timeMs;
    const following = local.filter(/** 충격에서 비롯된 단서를 직접 목격과 구별한다. */ e => e.sighting && !e.sighting.impact);
    if (following.length) seenAt ??= state.timeMs;
    peak = Math.max(peak, following.length);
    for (const e of local) {
      const rank = members.get(e.id);
      if (rank && e.support) assisted.add(rank);
      if (rank && e.commander) ordered.add(rank);
      if (killedAt && e.commander) after++;
    }
  }
  /** 종료나 목표 시각까지 최대 100ms 간격으로 경비 상태를 관찰한다. */
  function advance(ms: number) {
    const end = state.timeMs + ms;
    while (state.timeMs < end && state.game.status === 'playing') {
      apply({ command: 'advance', at: Math.min(end, state.timeMs + 100) });
    }
  }
  /** 라디안 방향과 칸 거리를 잠행 여부에 맞는 입력 유지 시간으로 환산한다. */
  function walk(yaw: number, distance: number, sneak = false) {
    const at = state.timeMs;
    apply({ command: 'look', at, yaw, pitch: 0 }, { command: 'steer', at, yaw, sneak });
    advance(Math.round(distance * (sneak ? 2000 / 3 : 300)));
    apply({ command: 'steer', at: state.timeMs, yaw: null, sneak });
  }
  if (route === 'front' || route === 'quiet') {
    apply(...plan.inputs.filter(/** 정면·잠행 비교에서는 도약 이전까지의 접근만 재사용한다. */ i => i.at < plan.launch));
    advance(plan.launch - state.timeMs);
    walk(0, 2, route === 'quiet');
    walk(side, 8, route === 'quiet');
  } else {
    apply(...plan.inputs.filter(/** 보상 직전까지 공통 경로를 재생한 후 진입 전략을 달리한다. */ i => i.at < plan.pickup));
    advance(plan.pickup - state.timeMs);
  }
  const pickup = state.timeMs;
  if (route === 'focus') {
    for (let i = 0; i < 75 && state.game.status === 'playing'; i++) {
      const { observation: v, timeMs: at, playerReadyAt } = observeExperimentalClock(state, pack);
      const target = v.visibleEnemies.find(/** 우선 대응 경로에서 현재 공개된 대장을 찾는다. */ e => e.rank === 'captain');
      if (target && playerReadyAt <= at) {
        const dx = target.pos.x - v.position.x, dy = v.position.y - target.pos.y;
        const height = groundHeight(v.ground, target.pos) + .75 - groundHeight(v.ground, v.position) - eyeHeight;
        apply({ command: 'look', at, yaw: Math.atan2(dx, dy), pitch: Math.atan2(height, Math.hypot(dx, dy)) },
          { command: 'primary', down: true, at }, { command: 'primary', down: false, at });
      }
      advance(200);
    }
  } else {
    walk(side, 2);
    walk(Math.PI, 4);
    walk(-side, 10);
    walk(0, 4);
    walk(side, 8);
  }
  const { pos, hp } = state.game.player;
  return { route, gear, pickup, equipped: observeExperimentalClock(state, pack).observation[gear]?.id === prize.item.id,
    seenAt, peak, assisted: [...assisted], ordered: [...ordered], killedAt, after, hp,
    distance: Math.hypot(pos.x - prize.pos.x, pos.y - prize.pos.y), status: state.game.status };
}
for (const gear of ['weapon', 'armor'] as const) {
  for (const route of ['front', 'quiet', 'roof', 'focus'] as const) console.log(JSON.stringify(trial(gear, route)));
}
