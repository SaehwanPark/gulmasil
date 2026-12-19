import { createHash } from 'node:crypto';
import { z } from 'zod';
import { cemetery, firstBurial } from '../src/application/burialSites.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { planFor } from '../src/application/deployment.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { walking } from '../src/application/fieldPlan.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { buildSite, type SitePlan } from '../src/application/site.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { FloorState } from '../src/engine/types.ts';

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
function survey(floor: FloorState) {
  const { map } = floor;
  const exit = map.stairsDownPos ?? map.exitPos ?? floor.portals?.find(p => p.targetNodeId === 'sc_bone_2')?.pos;
  if (!exit) throw new Error('출구 누락');
  const boss = floor.enemies.find(e => e.id === floor.gateBossId);
  const area = walking(map, map.startPos).count;
  let from = map.startPos, steps = 0, orthogonal = 0;
  for (const goal of [boss?.pos, floor.relicPos, exit]) {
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
const scenario = z.enum(['deep_campaign', 'golden_abyss', 'crypt_relic', 'deep_gauntlet']).optional().parse(process.argv[3]);
type Measures = ReturnType<typeof survey>;
type RecordRow = { seed: string; before: Measures; after: Measures; detour: number };
const groups = new Map<string, { variants: Set<string>; rows: RecordRow[]; retries: number }>();

/** 한 번 생성한 원본에서 각 층의 적·보상·시설과 목표를 유지한 채 지형만 교체한다. */
function record(site: string, seed: string, base: FloorState, plan: SitePlan) {
  const group = groups.get(site) ?? { variants: new Set<string>(), rows: [], retries: 0 };
  const { value, reasons } = buildSite(base, seed, plan, pack);
  group.retries += reasons.length;
  const { tiles, ground } = value.map;
  // 적·함정·전리품 위치만 다른 경우에는 고유 지형 수를 늘리지 않는다.
  const geometry = [tiles.map(row => row.map(t => t === 'wall')), ground];
  group.variants.add(createHash('sha256').update(JSON.stringify(geometry)).digest('hex'));
  const before = survey(base), after = survey(value);
  group.rows.push({ seed, before, after, detour: after.steps - before.steps });
  groups.set(site, group);
}

for (let i = 0; i < samples; i++) {
  const seed = 'sites-' + i;
  if (scenario) {
    const game = createNewRun(seed, pack, undefined, scenario);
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
  console.log(JSON.stringify({ site, samples, shapes: variants.size, retries,
    before: measures('before'), after: measures('after'), worst: rows.sort((a, b) => b.detour - a.detour)[0] }));
}
