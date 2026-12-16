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
  const prize = field.groundItems.find(e => e.item.kind === gear);
  if (!prize) throw new Error(gear);
  const plan = raidInputs(0, field.map.startPos, prize.pos, 'court');
  const side = gear === 'weapon' ? -Math.PI / 2 : Math.PI / 2;
  const captain = field.enemies.find(e => e.company?.rank === 'captain' && e.company.band === 'court-' + gear);
  if (!captain) throw new Error('대장 누락');
  const leader = captain.id;
  const members = new Map(field.enemies.filter(e => e.company?.band === captain.company?.band).map(e => [e.id, e.company?.rank]));
  const assisted = new Set<string>();
  const ordered = new Set<string>();
  let seenAt: number | undefined, killedAt: number | undefined, peak = 0, after = 0;
  function apply(...batch: Input[]) {
    const r = replayClock(state, batch, pack);
    if (!r.ok) throw new Error(r.reason + JSON.stringify(batch[r.index]));
    state = r.state;
    const local = state.enemies.filter(e => members.has(e.id));
    if (!local.some(e => e.id === leader)) killedAt ??= state.timeMs;
    const following = local.filter(e => e.sighting && !e.sighting.impact);
    if (following.length) seenAt ??= state.timeMs;
    peak = Math.max(peak, following.length);
    for (const e of local) {
      const rank = members.get(e.id);
      if (rank && e.support) assisted.add(rank);
      if (rank && e.commander) ordered.add(rank);
      if (killedAt && e.commander) after++;
    }
  }
  function advance(ms: number) {
    const end = state.timeMs + ms;
    while (state.timeMs < end && state.game.status === 'playing') {
      apply({ command: 'advance', at: Math.min(end, state.timeMs + 100) });
    }
  }
  function walk(yaw: number, distance: number, sneak = false) {
    const at = state.timeMs;
    apply({ command: 'look', at, yaw, pitch: 0 }, { command: 'steer', at, yaw, sneak });
    advance(Math.round(distance * (sneak ? 2000 / 3 : 300)));
    apply({ command: 'steer', at: state.timeMs, yaw: null, sneak });
  }
  if (route === 'front' || route === 'quiet') {
    apply(...plan.inputs.filter(i => i.at < plan.launch));
    advance(plan.launch - state.timeMs);
    walk(0, 2, route === 'quiet');
    walk(side, 8, route === 'quiet');
  } else {
    apply(...plan.inputs.filter(i => i.at < plan.pickup));
    advance(plan.pickup - state.timeMs);
  }
  const pickup = state.timeMs;
  if (route === 'focus') {
    for (let i = 0; i < 75 && state.game.status === 'playing'; i++) {
      const { observation: v, timeMs: at, playerReadyAt } = observeExperimentalClock(state, pack);
      const target = v.visibleEnemies.find(e => e.rank === 'captain');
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
