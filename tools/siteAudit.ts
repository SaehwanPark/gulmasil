import { createHash } from 'node:crypto';
import { z } from 'zod';
import { cemetery, firstBurial } from '../src/application/burialSites.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { marchPlan } from '../src/application/marchSites.ts';
import { enterExpedition } from '../src/application/expedition.ts';
import { planFor } from '../src/application/deployment.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { walking } from '../src/application/fieldPlan.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { buildSite, type SitePlan } from '../src/application/site.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState, stepGame } from '../src/engine/step.ts';
import type { Coord, FloorState, GameState } from '../src/engine/types.ts';

const pack = getNodeContentPack();

/** 발생한 모든 적을 그대로 둔 채 거점 출정 명령으로 실제 첫 원정의 배치 예산을 얻는다. */
function source(seed: string, linear: boolean) {
  const game = createNewRun(seed, pack, undefined, linear ? 'deep_campaign' : 'seven_citadels');
  if (linear) return getCurrentFloorState(game);
  const start = startAdventure(game, pack, 58);
  const gate = getCurrentFloorState(start.game).portals?.find(p => p.targetNodeId === 'sc_bone_1');
  if (!gate) throw new Error('뼈의 성채 출정 불가');
  const arrived = replayClock(start, [{ at: 0, command: 'submit', intent: { kind: 'portal',
    action: { type: 'travel_portal', portalId: gate.id, confirmOneWay: true } } }, { at: 100, command: 'advance' }], pack);
  if (!arrived.ok) throw new Error(arrived.reason);
  return getCurrentFloorState(arrived.state.game);
}

/** 보스와 유물이 있으면 먼저 그 자리까지 간다. 전투·수집 시간과 적 점유는 포함하지 않는다. */
function survey(floor: FloorState, origin = floor.map.startPos) {
  const { map } = floor;
  const doors = floor.portals?.filter(p => map.tiles[p.pos.y]?.[p.pos.x] === 'stairs_down');
  const onward = doors?.find(p => p.targetNodeId === 'abbey' || !p.bidirectional) ?? doors?.[0];
  // 곁길은 되돌아갈 문을 기준으로 한다. 보상이 있으면 먼저 회수하러 걸어간다.
  const back = floor.portals?.[0]?.pos;
  const exit = map.stairsDownPos ?? map.exitPos ?? onward?.pos ?? back;
  if (!exit) throw new Error('출구 누락');
  const boss = floor.enemies.find(e => e.id === floor.gateBossId ||
    e.isBoss && (floor.grantsSealId !== undefined || onward?.requiredBossIds?.includes(e.kind)));
  const area = walking(map, origin).count;
  let from = origin, steps = 0, orthogonal = 0;
  // 별도 탈출구가 있는 옥좌의 강화 제단은 필수 회수 거리에 넣지 않는다.
  const prize = !map.stairsDownPos && !map.exitPos && !onward && back ? floor.encounters[0]?.pos : undefined;
  for (const goal of [boss?.pos, floor.relicPos, prize, exit]) {
    if (!goal) continue;
    const path = findPath(from, goal, map.width, map.height, p => map.tiles[p.y]?.[p.x] !== 'wall',
      (a, b) => Boolean(groundWaypoint(map.tiles, map.ground, a, b)));
    const distance = walking(map, from).distance(goal);
    if (!path || distance < 0) throw new Error('보행 경로 단절');
    steps += path.length;
    orthogonal += distance;
    from = goal;
  }
  return { area, steps, orthogonal };
}

function distribution(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { mean, deciles: [.1, .5, .9].map(f => sorted[Math.floor(f * values.length)]) };
}

const samples = z.coerce.number().int().min(1).max(10000).parse(process.argv[2] ?? '100');
const scenario = z.enum(['deep_campaign', 'golden_abyss', 'crypt_relic', 'deep_gauntlet', 'forgotten_kingdom', 'mist_march', 'seven_citadels']).optional().parse(process.argv[3]);
const stage = z.coerce.number().int().min(1).max(7).parse(process.argv[4] ?? '1');
if (stage !== 1 && scenario !== 'seven_citadels') throw new Error('출정 단계는 일곱 성채 전용이다');
type Measures = ReturnType<typeof survey>;
type RecordRow = { seed: string; before: Measures; after: Measures; detour: number };
const groups = new Map<string, { variants: Set<string>; rows: RecordRow[]; retries: number }>();

/** 한 번 생성한 원본에서 각 층의 적·보상·시설과 목표를 유지한 채 지형만 교체한다. */
function record(site: string, seed: string, base: FloorState, plan: SitePlan, previous = base, origin?: Coord) {
  const group = groups.get(site) ?? { variants: new Set<string>(), rows: [], retries: 0 };
  const { value, reasons } = buildSite(base, seed, plan, pack);
  group.retries += reasons.length;
  const { tiles, ground } = value.map;
  // 적·함정·전리품 위치만 다른 경우에는 고유 지형 수를 늘리지 않는다.
  const geometry = [tiles.map(row => row.map(t => t === 'wall')), ground];
  group.variants.add(createHash('sha256').update(JSON.stringify(geometry)).digest('hex'));
  const before = survey(previous, origin), after = survey(value, origin);
  group.rows.push({ seed, before, after, detour: after.steps - before.steps });
  groups.set(site, group);
}

/** 지형 표본 전용이다. 보스·보행을 생략하고 원본 그래프에서 각 노드까지의 첫 경로만 생성한다. */
function branch(game: GameState, seen: Set<string>) {
  const floor = getCurrentFloorState(game);
  const { nodeId, portals } = floor;
  if (!nodeId || seen.has(nodeId)) return;
  seen.add(nodeId);
  const march = game.scenarioId === 'mist_march';
  const plan = march ? marchPlan(nodeId, currentClockRules) : planFor(game.scenarioId, floor, currentClockRules);
  if (plan) {
    // 영지는 변경 전에도 모험 전용 방을 썼다. 같은 시드·노드에서 그 방을 먼저 조립해 비교한다.
    const previous = march ? getCurrentFloorState(enterExpedition(game, pack, 69))
      : nodeId === 'sc_storm_2' ? getCurrentFloorState(enterExpedition(game, pack, 74)) : floor;
    const key = game.scenarioId + '/' + nodeId;
    if (march && nodeId === 'castle') {
      // 영주의 성은 공통 시작점에 발을 디디지 않는다. 동서문은 같은 지형의 별도 경로다.
      record(key + '/west', game.seed, floor, plan, previous, { x: 3, y: 19 });
      record(key + '/east', game.seed, floor, plan, previous, { x: 17, y: 19 });
    } else {
      record(key, game.seed, floor, plan, previous);
      if (march && nodeId === 'fort') record(key + '/side', game.seed, floor, plan, previous, { x: 4, y: 12 });
    }
  }
  for (const portal of portals ?? []) {
    if (seen.has(portal.targetNodeId) || floor.map.tiles[portal.pos.y]?.[portal.pos.x] === 'stairs_up') continue;
    const explored = floor.explored.map((row, y) => y === portal.pos.y
      ? row.map((known, x) => known || x === portal.pos.x) : row);
    // 지형 진단에 한해 목적지를 제외한 다른 인장으로 출정 단계를 구성한다. 실제 정복과 관문 검증은 별도로 한다.
    const seals = floor.isHub && game.scenarioId === 'seven_citadels'
      ? ['bone', 'steel', 'storm', 'viper', 'flame', 'wraith', 'gold']
        .filter(name => portal.targetNodeId !== 'sc_' + name + '_1')
        .slice(0, portal.requiredSealCount ?? stage - 1).map(name => 'seal_' + name) : game.collectedSeals;
    const step = stepGame({ ...game, player: { ...game.player, pos: portal.pos },
      defeatedBossIds: [...game.defeatedBossIds, ...portal.requiredBossIds ?? []],
      collectedSeals: floor.grantsSealId ? [floor.grantsSealId] : seals,
      floors: game.floors.map(f => f === floor ? { ...f, gateBossId: undefined, explored } : f),
    }, { type: 'travel_portal', portalId: portal.id, confirmOneWay: true }, pack);
    if (!step.ok) throw new Error(nodeId + ' ' + step.message);
    branch(step.state, seen);
  }
}

for (let i = 0; i < samples; i++) {
  const seed = 'sites-' + i;
  if (scenario) {
    const game = createNewRun(seed, pack, undefined, scenario);
    if (scenario === 'forgotten_kingdom' || scenario === 'mist_march' || scenario === 'seven_citadels') {
      branch(game, new Set());
      continue;
    }
    for (const floor of game.floors) {
      const plan = planFor(scenario, floor, currentClockRules);
      if (plan) record(scenario + '/' + floor.depth, seed, floor, plan);
    }
  } else {
    record('ossuary', seed, source(seed, true), firstBurial);
    record('cemetery', seed, source(seed, false), cemetery);
  }
}
if (!groups.size) throw new Error('배포된 비교 대상 없음');
for (const [site, { variants, rows, retries }] of groups) {
  const measures = (side: 'before' | 'after') => Object.fromEntries(
    (['area', 'steps', 'orthogonal'] as const).map(k => [k, distribution(rows.map(r => r[side][k]))]));
  console.log(JSON.stringify({ site, ...(scenario === 'seven_citadels' && { stage }), samples, shapes: variants.size, retries,
    before: measures('before'), after: measures('after'), worst: rows.sort((a, b) => b.detour - a.detour)[0] }));
}
