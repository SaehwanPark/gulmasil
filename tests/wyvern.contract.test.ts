import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { clearPath } from '../src/application/direct.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { eyeHeight, projectilePath } from '../src/application/projectile.ts';
import { roomToFly } from '../src/application/wyvernBody.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { approach, heroes, hunt, pass } from '../tools/stroll/wyvern.ts';

const pack = getNodeContentPack();
const hub = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'warrior'), pack);
const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;
const advance = (at: number) => ({ command: 'advance' as const, at });
const steer = (at: number, yaw: number | null) => ({ command: 'steer' as const, at, yaw });

function play(s: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(s, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const square = play(hub, ...approach);

it.each(heroes)('%s가 초기 장비로 브레스를 피하고 두 번째 회복까지 처치한다', hero => {
  const { initial, state, inputs, hits } = hunt(hero, pack);
  expect(state.timeMs).toBeLessThan(23500);
  expect(state.publicEvents.some(e => e.type === 'attacked' && e.targetId === 'player')).toBe(false);
  expect(state.publicEvents.filter(e => e.type === 'actor_died' && e.actorName === '잿불비룡')).toHaveLength(1);
  expect(state.publicEvents.filter(e => e.type === 'gold_gained')).toHaveLength(1);
  expect(state.publicEvents.filter(e => e.type === 'xp_gained')).toHaveLength(1);
  if (hero === 'ranger' || hero === 'pyromancer') expect(hits.some(h => h.phase === 'glide')).toBe(true);
  else expect(hits[0]?.phase).toBe('rest');
  expect(play(initial, ...inputs).publicEvents).toEqual(state.publicEvents);
});

it.each([11050, 12200, 13200, 14000, 17150])('%ims에 정지한 뒤 복원해도 같은 직격·잔불·물기와 다음 이륙이 이어진다', at => {
  const paused = play(square, { command: 'pause', at });
  const saved = decodeAdventure(encodeAdventure(paused), pack);
  if (!saved) throw new Error('비룡전 복원 실패');
  expect(saved.state.paused).toBe(true);
  const resumed = play(saved.state, { command: 'resume', at }, advance(18350));
  const uninterrupted = play(square, advance(18350));
  expect(resumed.publicEvents).toEqual(uninterrupted.publicEvents);
  expect(view(resumed).fire).toEqual(view(uninterrupted).fire);
  expect(resumed.publicEvents.flatMap(e => e.type === 'attacked' ? [e.damage] : [])).toEqual([10, 2, 2, 2, 2, 4]);
});

it('불길 중심선에 있어도 기둥 뒤라면 직격과 잔불 모두 피한다', () => {
  const covered = play(hub, ...pass, steer(8270, 0), steer(9170, null), advance(10550));
  const w = covered.enemies.find(e => e.wyvern)?.wyvern;
  if (!w || !('to' in w)) throw new Error('광장 공격 누락');
  const p = view(covered).position;
  expect(Math.abs((p.x - w.to.x) * Math.cos(w.yaw) + (p.y - w.to.y) * Math.sin(w.yaw))).toBeLessThan(.55);
  expect(clearPath(getCurrentFloorState(covered.game).map.tiles, w.to, p)).toBe(false);
  expect(view(covered).fire).toBeUndefined();
  expect(play(covered, advance(14650)).game.player.hp).toBe(hub.game.player.hp);
});

it('기둥과 낮은 천장을 통과하는 활공, 다른 단계에 붙인 목적지와 구버전 화염은 거절한다', () => {
  const { map } = getCurrentFloorState(square.game);
  expect(roomToFly(map, { x: 31, y: 15 }, { x: 27, y: 21 })).toBe(false);
  const ground = map.ground?.map((row, y) => row.map((g, x) => x === 31 && y === 17 ? { ...g, ceiling: 5 } : g));
  expect(roomToFly({ ...map, ground }, { x: 31, y: 15 }, { x: 31, y: 19 })).toBe(false);
  expect(decodeAdventure(encodeAdventure(square).replace('"phase":"rise"', '"phase":"rest"'), pack)).toBeUndefined();
  const old = encodeAdventure(play(square, advance(13250))).replace('"rules":45', '"rules":44');
  expect(decodeAdventure(old, pack)).toBeUndefined();
});

const ranger = play(startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'ranger'), pack), ...approach);

it.each([12200, 13050])('발사 전후 %ims에 처치하면 발사한 불만 남고 복원 뒤에도 보상은 한 번이다', at => {
  // 마지막 일격만 고립한다. 이동과 조준, 보상, 사망 뒤 화염 처리는 실제 명령을 거친다.
  const floors = ranger.game.floors.map(f => ({ ...f, enemies: f.enemies.map(e => e.form === 'wyvern' ? { ...e, hp: 1 } : e) }));
  const before = play({ ...ranger, game: { ...ranger.game, floors } }, advance(at));
  const v = view(before);
  const w = v.visibleEnemies.find(e => e.wyvern);
  if (!w?.lift) throw new Error('활공 몸체 누락');
  const pitch = Math.atan2(w.lift + .1, v.position.y - w.pos.y);
  const after = play(before, { command: 'look', yaw: 0, pitch, at }, { command: 'primary', at, down: true });
  expect(view(after).visibleEnemies.some(e => e.wyvern)).toBe(false);
  const restored = decodeAdventure(encodeAdventure(after), pack);
  if (!restored) throw new Error('처치 후 복원 실패');
  const result = play(restored.state, { command: 'resume', at }, advance(19250));
  expect(result.publicEvents.flatMap(e => e.type === 'attacked' && e.targetId === 'player' ? [e.damage] : []))
    .toEqual(at < 12850 ? [] : [10, 2, 2, 2, 2]);
  expect(result.publicEvents.filter(e => e.type === 'gold_gained')).toHaveLength(1);
  expect(view(result).fire).toBeUndefined();
});

it('측면 사선은 머리와 낮은 꼬리에 각각 닿고 날개막과 목 아래는 통과한다', () => {
  const v = view(play(ranger, advance(13900)));
  const w = v.visibleEnemies.find(e => e.wyvern);
  if (!w) throw new Error('착지 누락');
  // 같은 공개 평지에서 동서 방향으로 광선을 수평 이동한다.
  const hit = (offset: number, height: number) => {
    const position = { x: w.pos.x - 3, y: w.pos.y + offset };
    const path = projectilePath({ ...v, position }, {
      kind: 'aim', attack: 'shoot', yaw: Math.PI / 2, pitch: Math.atan2(height - eyeHeight, 3),
    });
    return path?.targets.filter(e => e.wyvern).length;
  };
  expect([hit(1.5, 1.6), hit(-1.65, .56), hit(0, 1), hit(1.5, .3), hit(-1.65, 1.8)]).toEqual([1, 1, 1, 0, 0]);
});
