import { createHash } from 'node:crypto';
import { z } from 'zod';
import { cemetery, firstBurial } from '../src/application/burialSites.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { walking } from '../src/application/fieldPlan.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { buildSite } from '../src/application/site.ts';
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

/** 두 시범 구간에는 출구 전 필수 조우가 없다. 직교·8방향 보행 모두 원래 계단·관문까지 센다. */
function survey(floor: FloorState) {
  const { map } = floor;
  const exit = map.stairsDownPos ?? floor.portals?.find(p => p.targetNodeId === 'sc_bone_2')?.pos;
  if (!exit) throw new Error('출구 누락');
  const route = walking(map, map.startPos);
  const path = findPath(map.startPos, exit, map.width, map.height, p => map.tiles[p.y]?.[p.x] !== 'wall',
    (a, b) => Boolean(groundWaypoint(map.tiles, map.ground, a, b)));
  if (!path) throw new Error('보행 경로 단절');
  return { area: route.count, steps: path.length, orthogonal: route.distance(exit) };
}

function distribution(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { mean, deciles: [.1, .5, .9].map(f => sorted[Math.floor(f * values.length)]) };
}

const samples = z.coerce.number().int().min(1).max(10000).parse(process.argv[2] ?? '100');
for (const site of ['ossuary', 'cemetery'] as const) {
  const variants = new Set<string>();
  type Measures = ReturnType<typeof survey>;
  const rows: { seed: string; before: Measures; after: Measures; detour: number }[] = [];
  let retries = 0;
  for (let i = 0; i < samples; i++) {
    const seed = 'sites-' + i;
    const base = source(seed, site === 'ossuary');
    const { value, reasons } = buildSite(base, seed, site === 'ossuary' ? firstBurial : cemetery, pack);
    retries += reasons.length;
    const { tiles, ground } = value.map;
    // 적·함정·전리품 위치만 다른 경우에는 고유 지형 수를 늘리지 않는다.
    const geometry = [tiles.map(row => row.map(t => t === 'wall')), ground];
    variants.add(createHash('sha256').update(JSON.stringify(geometry)).digest('hex'));
    const before = survey(base), after = survey(value);
    rows.push({ seed, before, after, detour: after.steps - before.steps });
  }
  const measures = (side: 'before' | 'after') => Object.fromEntries(
    (['area', 'steps', 'orthogonal'] as const).map(k => [k, distribution(rows.map(r => r[side][k]))]));
  console.log(JSON.stringify({ site, samples, shapes: variants.size, retries,
    before: measures('before'), after: measures('after'), worst: rows.sort((a, b) => b.detour - a.detour)[0] }));
}
