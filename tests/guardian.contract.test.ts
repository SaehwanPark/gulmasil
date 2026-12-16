import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { flyThrough, liftOf } from '../src/application/soar.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';

const pack = getNodeContentPack();
type State = ExperimentalClockState;
function start(stage: string, hero = 'orc') {
  return startAdventure(createNewRun('battle-1', pack, undefined, 'practice_' + stage, hero), pack);
}
function play(state: State, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
function restore(state: State) {
  const save = decodeAdventure(encodeAdventure(state), pack);
  if (!save) throw new Error('수호자 전투 복원 실패');
  return play(save.state, { at: state.timeMs, command: 'resume' });
}
const view = (state: State) => observeExperimentalClock(state, pack).observation;
const advance = (at: number) => ({ command: 'advance', at } as const);
const steer = (at: number, yaw: number | null) => ({ command: 'steer', yaw, at } as const);
const aim = (at: number, pitch = 0) => ({ command: 'look', yaw: 0, pitch, at } as const);
const swing = (at: number) => [
  { command: 'primary', down: true, at }, { command: 'primary', down: false, at },
] as const;

it('강하 중·착지 후 복원해도 예고가 추적하지 않으며 오크가 피한 뒤 지상에서 친다', () => {
  const initial = start('08');
  const { x, y } = initial.game.player.pos;
  const high = play(initial, steer(0, 0), steer(1400, null));
  expect(view(high).visibleEnemies.find(e => e.stature === 'gallery')?.lift).toBeGreaterThan(5);
  expect(view(high).meleeTargets).toEqual([]);
  expect(view(high).visibleTelegraphs[0]).toMatchObject({ targetPos: { x, y: y - 5 }, earliestImpactAt: 2500 });
  const falling = play(high, steer(1650, Math.PI), steer(2080, null), advance(2300));
  const diving = view(falling).visibleEnemies.find(e => e.stature === 'gallery');
  expect(diving?.pos.y).toBeGreaterThan(y - 7);
  expect(diving?.pos.y).toBeLessThan(y - 5);
  expect(diving?.lift).toBeLessThan(3);
  const low = play(falling, advance(2500));
  expect(play(restore(falling), advance(2500))).toEqual(low);
  expect(view(low).player.hp).toBe(high.game.player.hp);
  expect(view(low).visibleEnemies.find(e => e.stature === 'gallery')).toMatchObject({ pos: { x, y: y - 5 }, lift: 0 });
  const counter = (s: State) => play(s, aim(2500), ...swing(2500), advance(3200));
  expect(counter(restore(low))).toEqual(counter(low));
  expect(view(counter(low)).visibleBoss?.hp).toBe(126);
});

it('벽을 끼고 도는 몸체는 기둥과 낮은 천장을 뚫지 않는다', () => {
  const state = start('08');
  const floor = getCurrentFloorState(state.game);
  const actor = floor.enemies.find(e => e.stature === 'gallery');
  if (!actor) throw new Error('회랑 수호자 누락');
  const entry = floor.map.startPos;
  const through = (s: State, dx: number) => flyThrough(s, actor, actor.pos, { x: entry.x + dx, y: entry.y - 4 }, 5.6, 5.6);
  expect(through(state, 0)).toBe(true);
  expect(through(state, 2)).toBe(false);
  const ground = floor.map.ground?.map((row, y) => row.map(cell => y === entry.y - 6 ? { ...cell, ceiling: 7 } : cell));
  const low = { ...floor, map: { ...floor.map, ground } };
  expect(through({ ...state, game: { ...state.game, floors: [low] } }, 0)).toBe(false);
  const roof = floor.map.ground?.map(row => row.map(cell => ({ ...cell, ceiling: 4 })));
  const covered = { ...floor, map: { ...floor.map, ground: roof } };
  expect(liftOf({ ...state, game: { ...state.game, floors: [covered] } }, actor)).toBeLessThan(.62);
});

/** 단계 경계 직전의 체력만 고정하고 피해는 실제 입력으로 낸다. */
function wound(state: State, hp: number, phase = 1): State {
  const floors = state.game.floors.map(floor => ({ ...floor, enemies: floor.enemies.map(e =>
    e.stature === 'heart' ? { ...e, hp, bossPhase: phase } : e) }));
  return { ...state, game: { ...state.game, floors } };
}

it.each([[225, 1, 0], [224, 2, 3], [113, 2, 3], [112, 3, 3], [0, undefined, 0]] as const)(
  '한 번의 큰 타격으로 HP %i가 남으면 단계 %s, 증원 %i명이다', (hp, phase, count) => {
    const s = play(start('10', 'goblin_archer'), steer(0, 0), steer(650, null), aim(650));
    // 최대 HP에서 한 화살이 두 경계를 넘거나 즉사시킬 수 있도록 첫 공격력만 올린다.
    const player = { ...s.game.player, attack: s.game.player.attack + (320 - hp - 8) };
    const hit = play({ ...s, game: { ...s.game, player } }, ...swing(650));
    const wave = { ...hit, game: { ...hit.game, player: { ...hit.game.player, attack: s.game.player.attack } } };
    const adds = (state: State) => getCurrentFloorState(state.game).enemies.filter(e => e.isSummoned);
    expect(view(wave).visibleBoss?.hp ?? 0).toBe(hp);
    expect(view(wave).visibleBoss?.phase).toBe(phase);
    expect(adds(wave)).toHaveLength(count);
    expect(adds(wave).every(e => e.xpValue === 0)).toBe(true);
    const next = (state: State) => play(state, ...swing(1450), advance(2600));
    const later = next(wave);
    expect(next(restore(wave))).toEqual(later);
    expect(adds(later)).toHaveLength(hp ? 3 : 0);
  });

it('핵은 같은 몸체보다 큰 피해를 주며 처치 시 증원과 예고가 사라져도 회수와 탈출은 남는다', () => {
  const approach = play(start('10', 'goblin_archer'), steer(0, 0), steer(650, null), aim(650));
  const wave = play(wound(approach, 120), ...swing(650));
  expect(view(play(wave, ...swing(1450))).visibleBoss?.hp).toBe(104);
  expect(view(play(wave, aim(1450, .58), ...swing(1450))).visibleBoss?.hp).toBe(96);
  const open = play(wound(wave, 8, 3), ...swing(1450));
  expect(view(open)).toMatchObject({ status: 'playing', gateSealed: false, relicCollected: false,
    visibleBoss: null, visibleTelegraphs: [] });
  const rear = getCurrentFloorState(approach.game).enemies.filter(e => e.stature !== 'heart').map(e => e.id).sort();
  expect(open.enemies.map(e => e.id).sort()).toEqual(rear);
  expect(open.enemyTimers.map(t => t.id).sort()).toEqual(rear);
  expect(view(play(restore(open), advance(6500))).player.hp).toBe(open.game.player.hp);
});

it('오크는 갑옷 아래에 갇히지 않고 팔이 내려온 회복 구간을 노려 두 배로 친다', () => {
  const near = play(wound(start('10'), 112, 3), steer(0, 0), steer(1850, null), aim(1850));
  expect(view(play(near, ...swing(1900), advance(2550))).visibleBoss?.hp).toBe(92);
  const warning = play(near, advance(2700));
  expect(view(warning).visibleEnemies[0]?.warning).toMatchObject({ strike: 'sweep', danger: true });
  expect(view(play(warning, ...swing(2700), advance(3350))).visibleBoss?.hp).toBe(102);
  const away = play(restore(warning), steer(2700, Math.PI), steer(3300, null), advance(3400));
  expect(view(away).player.hp).toBe(near.game.player.hp);
  expect(view(away).position.y).toBeGreaterThan(getCurrentFloorState(near.game).map.startPos.y - 4);
});

it.each(['orc', 'goblin_archer', 'fire_elemental'])('%s가 중정에서 종을 울리고 대장과 사수 앞에서 급강하를 피한 뒤 반격한다', hero => {
  const entry = startAdventure(createNewRun('route-1', pack, undefined, 'practice_02', hero), pack);
  const bell = play(entry, steer(0, 0), steer(600, Math.PI / 2), steer(3600, 0), steer(9000, -Math.PI / 2),
    steer(10200, null), { at: 10200, command: 'submit', intent: { kind: 'pickup' } }, advance(10300));
  expect(view(bell).visibleEnemies.find(e => e.flight)?.reaction).toBe('조사');
  const chase = bell.enemies.find(e => e.id === 'court-chase');
  expect(chase?.sound?.pos).toEqual(bell.game.player.pos);
  expect(chase?.sighting).toBeUndefined();
  const ring = play(bell, advance(11300));
  const foes = view(ring).visibleEnemies;
  expect(foes.map(e => e.rank)).toEqual(expect.arrayContaining(['captain', 'bow']));
  expect(foes.find(e => e.flight)?.lift).toBeGreaterThan(2.8);
  const dodge = play(ring, steer(11300, 0), steer(11750, null),
    { at: 11900, command: 'look', yaw: Math.PI, pitch: 0 }, advance(12200));
  expect(view(dodge).player.hp).toBe(view(ring).player.hp);
  expect(view(dodge).visibleEnemies.find(e => e.flight)?.lift).toBe(0);
  const counter = play(dodge, ...swing(12250), ...swing(13300), advance(14100));
  expect(counter.publicEvents).toContainEqual(expect.objectContaining({ type: 'actor_died', actorId: 'court-wraith' }));
});
