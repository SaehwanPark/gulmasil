import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { cemetery, ossuary } from '../src/application/burialSites.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { LayoutError, walking } from '../src/application/fieldPlan.ts';
import { arrangeSites, checkSite } from '../src/application/site.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();

it('선형 층에서 지상만으로 제단·보상·계단에 닿고 같은 시드의 적과 재고, 다음 층의 RNG를 보존한다', () => {
  const base = createNewRun('sites-11', pack, undefined, 'deep_campaign');
  const game = arrangeSites(base, pack, () => ossuary);
  expect(game.rng).toEqual(base.rng);
  expect(arrangeSites(base, pack, () => ossuary).floors).toEqual(game.floors);
  for (const [i, floor] of game.floors.entries()) {
    const original = base.floors[i];
    if (!original) throw new Error('층 누락');
    expect(floor.enemies.map(e => e.id)).toEqual(original.enemies.map(e => e.id));
    expect(floor.groundItems.map(e => e.item)).toEqual(original.groundItems.map(e => e.item));
    expect(floor.shop?.stock).toEqual(original.shop?.stock);
    expect(floor.gateBossId).toBe(original.gateBossId);
    const goal = floor.map.stairsDownPos ?? floor.map.exitPos;
    if (!goal) throw new Error('계단 누락');
    expect(checkSite(floor).distance(goal)).toBeGreaterThan(0);
  }
  expect(decodeAdventure(encodeAdventure(createExperimentalClock(game)), pack)?.state.game.floors).toEqual(game.floors);
});

it('첫 출정과 거점 귀환 뒤에 같은 관문으로 재진입하면 첫 묘지의 적과 물품이 그대로 남는다', () => {
  const original = startAdventure(createNewRun('sites-40', pack, undefined, 'seven_citadels'), pack, 58);
  const arrival = visit(original, 'sc_bone_1');
  const game = arrangeSites(arrival.game, pack, () => cemetery);
  const field = getCurrentFloorState(game);
  const back = visit({ ...arrival, game }, 'sc_hub');
  const returned = visit(back, 'sc_bone_1');
  const again = getCurrentFloorState(arrangeSites(returned.game, pack, () => ossuary));
  expect(again.map).toEqual(field.map);
  expect(again.enemies).toEqual(field.enemies);
  expect(again.groundItems).toEqual(field.groundItems);
  expect(returned.game.player.pos).toEqual(field.portals?.find(p => p.targetNodeId === 'sc_hub')?.pos);
});

it('적과 보상이 겹치거나 벽·높이로 착지점이 고립되면 배치를 거부한다', () => {
  const base = createNewRun('sites-64', pack, undefined, 'deep_campaign');
  const field = getCurrentFloorState(arrangeSites(base, pack, f => f.depth === 1 ? ossuary : undefined));
  const item = field.groundItems[0];
  if (!item) throw new Error('보상 누락');
  expect(() => checkSite({ ...field, relicPos: item.pos })).toThrow(LayoutError);
  const { map } = field;
  const ground = map.ground?.map((row, y) => row.map((s, x) =>
    x === item.pos.x && y === item.pos.y ? { ...s, level: s.level + 2 } : s));
  expect(() => checkSite({ ...field, map: { ...map, ground } })).toThrow(LayoutError);
  const tiles = map.tiles.map((row, y) => row.map((t, x) => x === 1 && y === 1 ? 'floor' as const : t));
  expect(() => checkSite({ ...field, map: { ...map, tiles } })).toThrow(LayoutError);
});

it('보이는 칸의 적도 턱에 가려지면 예고·입력·피격에서 정체를 노출하지 않는다', () => {
  const targetPos = { x: 4, y: 5 };
  const enemy = { ...makeEnemy('concealed', 5, 4),
    pendingTelegraph: { targetPos, damage: 4, radius: 1, turnsRemaining: 1, label: 'concealed' } };
  const game = makeOpenArena(createNewRun('lip', pack, undefined, 'deep_campaign'), targetPos, [enemy]);
  const field = getCurrentFloorState(game);
  const ground = field.map.tiles.map((row, y) => row.map((_, x) => ({
    level: x <= 4 && y <= 4 ? 1.5 : 0, riseX: 0, riseY: 0, ceiling: null,
  })));
  const initial = createExperimentalClock({ ...game, floors: [{ ...field, map: { ...field.map, ground } }] });
  const state = { ...initial, position: { x: 4.2, y: 4.65 } };
  const view = observeExperimentalClock(state, pack).observation;
  expect(view.visibleEnemies).toEqual([]);
  expect(view.visibleTelegraphs).toMatchObject([{ actorId: 'unknown', label: '범위 공격', targetPos, earliestImpactAt: 600 }]);
  expect(replayClock(state, [{ command: 'submit', at: 0, intent: { kind: 'melee', targetId: enemy.id } }], pack))
    .toMatchObject({ ok: false, reason: 'no_target' });
  const next = replayClock(state, [{ command: 'advance', at: 600 }], pack);
  if (!next.ok) throw new Error(next.reason);
  expect(next.state.publicEvents.at(-1)).toMatchObject({ type: 'attacked', attackerId: 'unknown' });
  expect(JSON.stringify([view, next.state.publicEvents])).not.toContain(enemy.id);
});

it('묘지의 지형만 바꾸고 첫 출정의 병종·능력치·인장과 귀환 기억을 보존한다', () => {
  const base = createNewRun('sites-0', pack, undefined, 'seven_citadels', 'warrior');
  const old = visit(startAdventure(base, pack, 59), 'sc_bone_1');
  const current = visit(startAdventure(base, pack, 60), 'sc_bone_1');
  const before = getCurrentFloorState(old.game), after = getCurrentFloorState(current.game);
  expect(before.map.ground).toBeUndefined();
  expect(current.game.player.pos).toEqual(after.portals?.find(p => p.targetNodeId === 'sc_hub')?.pos);
  expect(after.map.ground?.flat().some(s => s.cover === 'grave')).toBe(true);
  expect(after.enemies.map(({ pos, ...e }) => e)).toEqual(before.enemies.map(({ pos, ...e }) => e));
  expect(after.groundItems.map(e => e.item)).toEqual(before.groundItems.map(e => e.item));
  expect(after.portals?.map(({ pos, ...p }) => p)).toEqual(before.portals?.map(({ pos, ...p }) => p));
  expect(current.game.collectedSeals).toEqual(old.game.collectedSeals);
  const restored = decodeAdventure(encodeAdventure(current), pack);
  if (!restored) throw new Error('외곽 복원 실패');
  const resume = replayClock(restored.state, [{ at: restored.state.timeMs, command: 'resume' }], pack);
  if (!resume.ok) throw new Error(resume.reason);
  const hub = visit(resume.state, 'sc_hub');
  const again = visit(hub, 'sc_bone_1');
  expect(getCurrentFloorState(again.game).map).toEqual(after.map);
  expect(hub.game.player.inventory).toEqual(current.game.player.inventory);
});

it('폭풍 고개의 고립됐던 사수 발판에 북쪽 계단으로 걸어 들어갈 수 있다', () => {
  const base = createNewRun('audit-0', pack, undefined, 'seven_citadels');
  const ledge = { x: 15, y: 14 };
  const distance = (rules: 59 | 60) => {
    const pass = getCurrentFloorState(visit(startAdventure(base, pack, rules), 'sc_storm_1').game);
    return walking(pass.map, pass.map.startPos).distance(ledge);
  };
  expect(distance(59)).toBe(-1);
  expect(distance(60)).toBeGreaterThan(0);
});

it('낮은 길과 제단으로 출구에 먼저 닿아도 세 구역의 보스를 지나칠 수 없다', () => {
  const original = createNewRun('audit-0', pack, undefined, 'deep_campaign');
  const { game } = startAdventure(original, pack);
  for (const depth of [4, 8, 12]) {
    const field = game.floors[depth - 1];
    const exit = field?.map.stairsDownPos ?? field?.map.exitPos;
    const guardian = field?.enemies.find(e => e.id === field.gateBossId);
    if (!field || !exit || !guardian) throw new Error('수호자 또는 출구 누락');
    const walk = checkSite(field);
    expect(walk.distance(guardian.pos)).toBeGreaterThan(0);
    expect(walk.distance(exit)).toBeGreaterThan(0);
    // 이동은 생략하고 보스가 살아 있는 제단 위에서 실제 계단 명령만 실행한다.
    const player = { ...game.player, pos: exit };
    const attempt = createExperimentalClock({ ...game, currentFloor: depth, player,
      visible: computeFov(field.map, player.pos, player.fovRadius) });
    expect(replayClock(attempt, [{ command: 'submit', at: 0, intent: { kind: 'descend' } }], pack))
      .toMatchObject({ ok: false, reason: 'gate_sealed' });
  }
});
