import { groundHeight } from '../src/engine/elevation.ts';
import { z } from 'zod';
import { clockInput, replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { offsetCoord, sameCoord } from '../src/engine/types.ts';
import { createNewRun } from '../src/engine/step.ts';
import { cell } from '../src/application/motion.ts';

const pack = getNodeContentPack();
const heroes = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'];
type View = ReturnType<typeof observeExperimentalClock>['observation'];

/** 미리 익힌 길을 따라 걷는다. 점유된 칸만 비우고 우회 전리품과 선택 조우는 건너뛴다. */
function action(view: View, valley: boolean): ClockIntent | undefined {
  const { x, y } = view.player.pos;
  const hub = view.isHub;
  const shrine = view.sealPending;
  const portal = hub ? view.visiblePortals.find(
    /** 허브에서 폭풍 성채 첫 지역으로 이어지는 관문을 찾는다. */
    p => p.targetNodeId === 'sc_storm_1') : view.portalHere;
  if (portal && portal.targetNodeId === (hub ? 'sc_storm_1' : shrine ? 'sc_hub' : 'sc_storm_2')) {
    return { kind: 'portal', action: { type: 'travel_portal', portalId: portal.id, confirmOneWay: true } };
  }
  const dir = shrine ? 'nw' : valley && y > 20 && x > 6 ? 'w' : valley && y <= 6 && x < 14 ? 'e' : 'n';
  const next = offsetCoord(view.player.pos, dir);
  const enemy = view.visibleEnemies.find(
    /** 미리 정한 동선에서 바로 다음 칸을 차지한 적만 상대한다. */
    e => sameCoord(cell(e.pos), next));
  if (enemy) {
    if (view.meleeTargets.includes(enemy.id)) return { kind: 'melee', targetId: enemy.id };
    if (view.shootRange) return { kind: 'shoot', targetId: enemy.id };
    return undefined;
  }
  return { kind: 'move', dir };
}

/** 지형 높이와 적의 떠 있는 높이를 반영해 사거리 안 첫 원거리 목표를 조준한다. 봉인 대기 중에는 공격을 보류한다. */
function firstShot(view: View): ClockIntent | undefined {
  if (!view.ground || view.sealPending) return undefined;
  const bolt = view.skills.find(
    /** 당장 쓸 수 있는 화염탄을 기본 사격보다 우선한다. */
    skill => skill.id === 'firebolt' && skill.usableNow);
  const range = bolt?.range ?? view.shootRange;
  for (const enemy of view.visibleEnemies) {
    const dx = enemy.pos.x - view.position.x;
    const dy = enemy.pos.y - view.position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > range || distance <= 1) continue;
    const rise = groundHeight(view.ground, enemy.pos) + (enemy.lift ?? 0) - groundHeight(view.ground, view.position);
    const angles = { yaw: Math.atan2(dx, -dy), pitch: Math.atan2(rise, distance) };
    return bolt ? { kind: 'aim', attack: 'skill', skillId: bolt.id, ...angles }
      : { kind: 'aim', attack: 'shoot', ...angles };
  }
  return undefined;
}

/** 50ms마다 공개 관찰을 읽는다. 노출은 적이 한 명 이상 보이는 표본 구간의 합이다. */
function trial(seed: string, hero: string, valley: boolean) {
  const game = createNewRun(seed, pack, undefined, 'seven_citadels', hero);
  // 후반 진단만 인장 세 개를 주입한다. 레벨과 장비, 조우 소진은 시작 때와 같다.
  const late = process.argv.includes('--late');
  let state = startAdventure(late ? { ...game, collectedSeals: ['seal_bone', 'seal_steel', 'seal_viper'] } : game, pack);
  let firedAt: number | undefined;
  const inputs: z.infer<typeof clockInput>[] = [];
  const seen = new Map<string, string>();
  let exposure = 0, waiting = 0, damage = 0, steps = 0, cursor = 0, potions = 0, air = 0, counter = 0;
  let stop = 'time_limit';
  for (let at = 0; at <= 30000; at += 50) {
    const tick = replayClock(state, [{ command: 'advance', at }], pack);
    if (!tick.ok) { stop = tick.reason; break; }
    state = tick.state;
    const clock = observeExperimentalClock(state, pack);
    const view = clock.observation;
    for (const event of state.publicEvents.slice(cursor)) {
      if (event.type === 'attacked' && event.targetId === view.player.id) damage += event.damage;
      if (event.type === 'status_ticked' && event.targetId === view.player.id) damage += event.damage;
      if (event.type === 'item_used') potions++;
      if (event.type === 'moved' && event.actorId === view.player.id) steps++;
    }
    cursor = clock.eventCount;
    if (view.status !== 'playing') { stop = view.status; break; }
    if (at > 100 && view.isHub) { stop = 'returned'; break; }
    if (view.visibleEnemies.length) exposure += 50;
    if (view.visibleEnemies.some(
      /** 급강하 중 공중에 남은 적이 보인 표본을 구별한다. */
      e => e.flight === 'dive' && e.lift)) air += 50;
    if (view.visibleEnemies.some(
      /** 급강하해 지면에 닿고 근접 범위에 들어온 적을 센다. */
      e => e.flight === 'dive' && !e.lift && view.meleeTargets.includes(e.id))) counter += 50;
    for (const e of view.visibleEnemies) {
      if (!seen.has(e.id)) seen.set(e.id, e.name + '@' + view.player.pos.x + ',' + view.player.pos.y);
    }
    if (at < clock.playerReadyAt + 50) continue;
    const shot = process.argv.includes('--shoot') && firedAt === undefined ? firstShot(view) : undefined;
    if (shot) firedAt = at;
    const intent = shot ?? action(view, valley);
    if (!intent) { waiting += 50; continue; }
    const input = { command: 'submit', at, intent } as const;
    inputs.push(input);
    const result = replayClock(state, [input], pack);
    if (!result.ok) { stop = result.reason; break; }
    state = result.state;
  }
  return { seed, hero, valley, ...(late && { stage: 4 }), firedAt, stop, ms: state.timeMs, steps, damage, exposure, waiting, potions, air, counter,
    encounters: [...seen.values()], inputs };
}

const seed = process.argv[2] ?? 'storm-1';
for (const hero of heroes) {
  for (const valley of [false, true]) {
    const { inputs, ...metrics } = trial(seed, hero, valley);
    console.log(JSON.stringify(process.argv[3] === 'trace' ? { ...metrics, inputs } : metrics));
  }
}
