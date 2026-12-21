import { beforeWave } from './fixtures/heartWave.ts';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { flyThrough, liftOf } from '../src/application/soar.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';

const pack = getNodeContentPack();
type State = ExperimentalClockState;
/** 고정 시드의 수호자 연습 전장을 지정한 영웅으로 시작한다. 규칙 87 이하의 단계 경계 픽스처를 유지한다. */
function start(stage: string, hero = 'orc') {
  return startAdventure(createNewRun('battle-1', pack, undefined, 'practice_' + stage, hero), pack, 87);
}
/**
 * 수호자 전투의 일련의 입력을 실행한다.
 * @throws 거부 시 재생 사유를 알린다.
 */
function play(state: State, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
/**
 * 전투 중 저장을 왕복하고 같은 시각에 재개한다.
 * @throws 복원 또는 재개 불가 시 중단한다.
 */
function restore(state: State) {
  const save = decodeAdventure(encodeAdventure(state), pack);
  if (!save) throw new Error('수호자 전투 복원 실패');
  return play(save.state, { at: state.timeMs, command: 'resume' });
}
/** 공개된 수호자·예고·영웅 정보를 읽는다. */
const view = (state: State) => observeExperimentalClock(state, pack).observation;
/** 비교할 전투 시각을 밀리초로 지정한다. */
const advance = (at: number) => ({ command: 'advance', at } as const);
/** 지정한 시각에 진행 방향을 바꾸고 null이면 정지한다. */
const steer = (at: number, yaw: number | null) => ({ command: 'steer', yaw, at } as const);
/** 북쪽을 바라보며 라디안 단위로 조준 높이를 정한다. */
const aim = (at: number, pitch = 0) => ({ command: 'look', yaw: 0, pitch, at } as const);
/** 같은 시각에 기본 공격을 눌렀다 놓는 입력 쌍을 만든다. */
const swing = (at: number) => [
  { command: 'primary', down: true, at }, { command: 'primary', down: false, at },
] as const;

it('강하 중·착지 후 복원해도 예고가 추적하지 않으며 오크가 피한 뒤 지상에서 친다',
  /** 고정된 강하 지점을 벗어나 착지 직후 반격한 결과를 복원 전후로 대조한다. */
  () => {
    const initial = start('08');
    const { x, y } = initial.game.player.pos;
    const high = play(initial, steer(0, 0), steer(1400, null));
    expect(view(high).visibleEnemies.find(
      /** 접근한 시점의 비행 높이를 읽는다. */
      e => e.stature === 'gallery')?.lift).toBeGreaterThan(5);
    expect(view(high).meleeTargets).toEqual([]);
    expect(view(high).visibleTelegraphs[0]).toMatchObject({ targetPos: { x, y: y - 5 }, earliestImpactAt: 2500 });
    const falling = play(high, steer(1650, Math.PI), steer(2080, null), advance(2300));
    const diving = view(falling).visibleEnemies.find(
      /** 강하 중 회랑 수호자의 위치와 고도를 확인한다. */
      e => e.stature === 'gallery');
    expect(diving?.pos.y).toBeGreaterThan(y - 7);
    expect(diving?.pos.y).toBeLessThan(y - 5);
    expect(diving?.lift).toBeLessThan(3);
    const low = play(falling, advance(2500));
    expect(play(restore(falling), advance(2500))).toEqual(low);
    expect(view(low).player.hp).toBe(high.game.player.hp);
    expect(view(low).visibleEnemies.find(
      /** 착지한 몸체와 예고된 지점을 대조한다. */
      e => e.stature === 'gallery')).toMatchObject({ pos: { x, y: y - 5 }, lift: 0 });
    /** 2500ms에 북쪽을 겨눠 지상 반격하고 3200ms까지 진행한다. */
    const counter = (s: State) => play(s, aim(2500), ...swing(2500), advance(3200));
    expect(counter(restore(low))).toEqual(counter(low));
    expect(view(counter(low)).visibleBoss?.hp).toBe(126);
  });

it('착지한 망령은 추격할 때도 몸집만큼 비우고, 예전 간격의 원정은 원래 위치에서 이어진다', () => {
  const game = createNewRun('court-1', pack, undefined, 'practice_08', 'pyromancer');
  // 강하를 북동쪽으로 피하고 멈추면 다음 추격의 목적지까지 0.89칸이 남는다.
  const inputs = [steer(0, 0), steer(1450, Math.PI / 4), steer(1750, null), advance(4800)];
  const old = play(startAdventure(game, pack, 45), ...inputs);
  const current = play(startAdventure(game, pack), ...inputs);
  const distance = (s: State) => {
    const guardian = getCurrentFloorState(s.game).enemies.find(e => e.stature === 'gallery');
    if (!guardian || !s.position) throw new Error('망령 추격 위치 누락');
    return Math.hypot(s.position.x - guardian.pos.x, s.position.y - guardian.pos.y);
  };
  expect(distance(old)).toBeCloseTo(.89);
  expect(distance(current)).toBeGreaterThanOrEqual(.9);
  for (const state of [old, current]) {
    expect(play(restore(state), advance(5600))).toEqual(play(state, advance(5600)));
  }
  expect(decodeAdventure(encodeAdventure({ ...old, rules: current.rules }), pack)).toBeUndefined();
});

it('벽을 끼고 도는 몸체는 기둥과 낮은 천장을 뚫지 않는다', /** 기둥 옆과 천장 아래의 비행 가능성 및 고도 제한을 검사한다. */ () => {
  const state = start('08');
  const floor = getCurrentFloorState(state.game);
  const actor = floor.enemies.find(/** 비행 판정에 쓸 회랑 수호자의 몸체를 찾는다. */ e => e.stature === 'gallery');
  if (!actor) throw new Error('회랑 수호자 누락');
  const entry = floor.map.startPos;
  /** 입구 기준 가로 변위만 바꿔 같은 고도의 비행 경로를 검사한다. */
  const through = (s: State, dx: number) => flyThrough(s, actor, actor.pos, { x: entry.x + dx, y: entry.y - 4 }, 5.6, 5.6);
  expect(through(state, 0)).toBe(true);
  expect(through(state, 2)).toBe(false);
  const ground = floor.map.ground?.map(
    /** 비행 경로에 천장을 추가할 행을 복제한다. */
    (row, y) => row.map(
      /** 입구에서 북쪽 여섯 칸인 행에만 천장을 둔다. */
      cell => y === entry.y - 6 ? { ...cell, ceiling: 7 } : cell));
  const low = { ...floor, map: { ...floor.map, ground } };
  expect(through({ ...state, game: { ...state.game, floors: [low] } }, 0)).toBe(false);
  const roof = floor.map.ground?.map(
    /** 전역 천장 높이 제한을 적용할 행을 만든다. */
    row => row.map(
      /** 모든 지면 칸의 천장을 높이 4로 맞춘다. */
      cell => ({ ...cell, ceiling: 4 })));
  const covered = { ...floor, map: { ...floor.map, ground: roof } };
  expect(liftOf({ ...state, game: { ...state.game, floors: [covered] } }, actor)).toBeLessThan(.62);
});

/** 단계 경계 직전의 체력만 고정하고 피해는 실제 입력으로 낸다. */
function wound(state: State, hp: number, phase = 1): State {
  const floors = state.game.floors.map(
    /** 전장별 적 목록에 단계 경계 조건을 적용한다. */
    floor => ({ ...floor, enemies: floor.enemies.map(
      /** 심장 수호자의 체력과 단계만 지정한다. */
      e =>
        e.stature === 'heart' ? { ...e, hp, bossPhase: phase } : e) }));
  return { ...state, game: { ...state.game, floors } };
}

it.each([[225, 1, 0], [224, 2, 3], [113, 2, 3], [112, 3, 3], [0, undefined, 0]] as const)(
  '한 번의 큰 타격으로 HP %i가 남으면 단계 %s, 증원 %i명이다',
    /** 첫 화살 피해로 단계 경계를 건너뛴 뒤 증원 수와 사망 시 정리를 대조한다. */
    (hp, phase, count) => {
      // 충돌점까지 4칸 안으로 전진해 거리 감쇠와 단계 경계를 분리한다.
      const s = play(start('10', 'goblin_archer'), steer(0, 0), steer(800, null), aim(800));
      // 최대 HP에서 한 화살이 두 경계를 넘거나 즉사시킬 수 있도록 첫 공격력만 올린다.
      const player = { ...s.game.player, attack: s.game.player.attack + (320 - hp - 8) };
      const hit = play({ ...s, game: { ...s.game, player } }, ...swing(800));
      const wave = { ...hit, game: { ...hit.game, player: { ...hit.game.player, attack: s.game.player.attack } } };
      /** 현재 전장에 남은 증원만 읽는다. */
      const adds = (state: State) => getCurrentFloorState(state.game).enemies.filter(
        /** 기존 병력과 소환된 적을 구분한다. */
        e => e.isSummoned);
      expect(view(wave).visibleBoss?.hp ?? 0).toBe(hp);
      expect(view(wave).visibleBoss?.phase).toBe(phase);
      expect(adds(wave)).toHaveLength(count);
      expect(adds(wave).every(/** 증원 자체에 별도 경험치가 설정되지 않았는지 본다. 처치 때 최소 보상은 따로 적용한다. */ e => e.xpValue === 0)).toBe(true);
      /** 1600ms에 다시 공격한 뒤 2600ms의 증원을 비교한다. */
      const next = (state: State) => play(state, ...swing(1600), advance(2600));
      const later = next(wave);
      expect(next(restore(wave))).toEqual(later);
      expect(adds(later)).toHaveLength(hp ? 3 : 0);
    });

it('핵은 같은 몸체보다 큰 피해를 주며 처치 시 증원과 예고가 사라져도 회수와 탈출은 남는다',
  /** 같은 사격의 몸통·핵 피해와 처치 뒤 전장 및 남은 회수 목표를 확인한다. */
  () => {
    const approach = play(start('10', 'goblin_archer'), steer(0, 0), steer(650, null), aim(650));
    const wave = play(wound(approach, 120), ...swing(650));
    expect(view(play(wave, ...swing(1450))).visibleBoss?.hp).toBe(104);
    expect(view(play(wave, aim(1450, .58), ...swing(1450))).visibleBoss?.hp).toBe(96);
    const open = play(wound(wave, 8, 3), ...swing(1450));
    expect(view(open)).toMatchObject({ status: 'playing', gateSealed: false, relicCollected: false,
      visibleBoss: null, visibleTelegraphs: [] });
    const rear = getCurrentFloorState(approach.game).enemies.filter(
      /** 전투 전 적 중 심장 수호자를 뺀다. */
      e => e.stature !== 'heart').map(
      /** 처치 뒤에도 남아야 할 병력을 식별한다. */
      e => e.id).sort();
    expect(open.enemies.map(/** 처치 직후 행동 일정의 개체를 비교한다. */ e => e.id).sort()).toEqual(rear);
    expect(open.enemyTimers.map(/** 적 타이머에도 같은 병력만 남아야 한다. */ t => t.id).sort()).toEqual(rear);
    expect(view(play(restore(open), advance(6500))).player.hp).toBe(open.game.player.hp);
  });

it.each([{ rules: 48, at: 2700 }, { rules: undefined, at: 3600 }] as const)(
  '규칙 $rules 오크는 갑옷 아래에 갇히지 않고 팔이 내려온 회복 구간을 노려 두 배로 친다',
  /** 오크가 갑옷 아래에서 빠져나와 팔을 내린 수호자에게 가한 피해를 비교한다. */
  ({ rules, at }) => {
    const initial = startAdventure(createNewRun('battle-1', pack, undefined, 'practice_10', 'orc'), pack, rules);
    const near = play(wound(initial, 112, 3), steer(0, 0), steer(1850, null), aim(1850));
    expect(view(play(near, ...swing(1900), advance(2550))).visibleBoss?.hp).toBe(92);
    const warning = play(near, advance(at));
    expect(view(warning).visibleEnemies[0]?.warning).toMatchObject({ strike: 'sweep', danger: true });
    expect(view(play(warning, ...swing(at), advance(at + 650))).visibleBoss?.hp).toBe(102);
    const away = play(restore(warning), steer(at, Math.PI), steer(at + 600, null), advance(at + 700));
    expect(view(away).player.hp).toBe(warning.game.player.hp);
    expect(view(away).position.y).toBeGreaterThan(getCurrentFloorState(near.game).map.startPos.y - 4);
  });

// 규칙 48의 즉시 출발은 척후가 사수에게 돌아서 둘이 뒤처진다. 100ms 뒤에 출발하면 같은 혼전이 생긴다.
for (const hero of ['orc', 'goblin_archer', 'fire_elemental']) it.each([
  { rules: 47, delay: 0 }, { rules: 48, delay: 0 }, { rules: undefined, delay: 100 },
] as const)(hero + ' $rules +$delay ms 중정에서 종을 울리고 내분 여부와 급강하 회피·반격을 확인한다',
  /** 종소리 조사부터 대장·사수 앞에서의 회피와 망령 처치까지 재생한다. */
  ({ rules, delay }) => {
    const entry = startAdventure(createNewRun('route-1', pack, undefined, 'practice_02', hero), pack, rules);
    const bell = play(entry, steer(delay, 0), steer(600 + delay, Math.PI / 2), steer(3600 + delay, 0), steer(9000 + delay, -Math.PI / 2),
      steer(10200 + delay, null), { at: 10200 + delay, command: 'submit', intent: { kind: 'pickup' } }, advance(10300 + delay));
    expect(view(bell).visibleEnemies.find(/** 종을 울린 직후 비행 적의 반응을 살핀다. */ e => e.flight)?.reaction).toBe('조사');
    const chase = bell.enemies.find(/** 소리와 직접 목격을 구분할 추격자의 일정을 찾는다. */ e => e.id === 'court-chase');
    expect(chase?.sound?.pos).toEqual(bell.game.player.pos);
    expect(chase?.sighting).toBeUndefined();
    const ring = play(bell, advance(11300 + delay));
    const foes = view(ring).visibleEnemies;
    if (rules === 48) {
      expect(ring.game.eventLog).toContainEqual(expect.objectContaining({
        type: 'attacked', attackerId: 'court-19-15', targetId: 'court-goblin_archer',
      }));
      expect(foes.some(e => e.rank === 'bow')).toBe(false);
    } else expect(foes.map(/** 급강하 직전 보이는 수비대 계급을 모은다. */ e => e.rank)).toEqual(expect.arrayContaining(['captain', 'bow']));
    expect(foes.find(/** 회피 전 비행 적의 고도를 확인한다. */ e => e.flight)?.lift).toBeGreaterThan(2.8);
    const dodge = play(ring, steer(11300 + delay, 0), steer(11750 + delay, null),
      { at: 11900 + delay, command: 'look', yaw: Math.PI, pitch: 0 }, advance(12200 + delay));
    expect(view(dodge).player.hp).toBe(view(ring).player.hp);
    expect(view(dodge).visibleEnemies.find(/** 회피 후 망령이 지면에 닿았는지 본다. */ e => e.flight)?.lift).toBe(0);
    const counter = play(dodge, ...swing(12250 + delay), ...swing(13300 + delay), advance(14100 + delay));
    expect(counter.publicEvents).toContainEqual(expect.objectContaining({ type: 'actor_died', actorId: 'court-wraith' }));
  });

it('입구에서 보이는 탄막은 숨은 사수의 이름 없이 고정되며 몸체가 빠진 틈은 피격되지 않는다', () => {
  const s = start('10', 'ranger');
  const aim = view(play(s, advance(600)));
  expect(aim.visibleEnemies).toHaveLength(0);
  expect(aim.barrage).toMatchObject({ pattern: 'fan', stage: 'aim', at: 1200, danger: true });
  expect(JSON.stringify(aim.barrage)).not.toContain('heart-keeper');
  expect(aim.barrage?.points.every(p => s.game.visible[Math.round(p.y)]?.[Math.round(p.x)])).toBe(true);
  const fixed = play(s, advance(1200));
  expect(view(fixed).barrage).toMatchObject({ stage: 'lock', at: 1950, danger: true });
  const step = play(fixed, steer(1400, Math.PI / 2), steer(1800, null));
  expect(view(step).barrage?.danger).toBe(false);
  expect(play(step, advance(3500)).game.player.hp).toBe(24);
  expect(play(fixed, advance(2909)).game.player.hp).toBe(24);
  expect(play(fixed, advance(2910)).game.player.hp).toBe(19);
  // 같은 걸음으로 한 줄을 피한 자리도 연사는 다시 겨눈다. 같은 쪽으로 매번 한 걸음 옮긴다.
  expect(play(step, advance(7500)).game.player.hp).toBe(12);
  const evade = play(step, steer(4150, -Math.PI / 2), steer(4350, null), steer(5000, -Math.PI / 2),
    steer(5200, null), steer(5850, -Math.PI / 2), steer(6050, null), advance(7500));
  expect(evade.game.player.hp).toBe(24);
});

it('거리 경계 왕복은 한 줄만 발사하며 기둥 뒤에서는 다음 조준도 막힌다', () => {
  const s = start('10', 'ranger');
  const back = play(s, steer(0, 0), steer(1500, Math.PI), advance(1950));
  expect(back.bolts).toHaveLength(7);
  const reset = play(back, steer(3000, null), advance(3600));
  expect(view(reset).barrage).toMatchObject({ pattern: 'series', stage: 'aim', shot: 1 });
  expect(reset.game.player.hp).toBe(19);
  const cover = play(s, steer(1400, Math.PI / 2), steer(2310, null), advance(7500));
  expect(cover.game.player.hp).toBe(24);
  expect(view(cover).barrage).toBeUndefined();
});

it('조준·방향 고정·비행과 연사 중 정지와 시간 분할이 같은 네 번의 피격으로 이어진다', () => {
  const initial = start('10', 'warrior');
  const end = play(initial, advance(7900));
  expect(end.publicEvents.filter(e => e.type === 'attacked').map(e => e.damage)).toEqual([3, 2, 2, 2]);
  let split = initial;
  for (const at of [787, 1413, 2107, 4611, 5123, 5300, 6009]) {
    const saved = decodeAdventure(encodeAdventure(play(split, advance(at))), pack);
    if (!saved) throw new Error('탄막 저장 거부 ' + at);
    expect(replayClock(saved.state, [advance(at + 1)], pack)).toMatchObject({ ok: false, reason: 'clock_stopped' });
    split = play(saved.state, { command: 'resume', at });
  }
  expect(play(split, advance(7900))).toEqual(end);
});

it('준비 중 단계가 바뀌어도 고정한 발은 유지하며 남은 연사는 기절로 끊긴다', () => {
  const approach = play(start('10', 'ranger'), steer(0, 0), steer(650, null), aim(650));
  const phase = play(wound(approach, 225), ...swing(1300));
  expect(view(phase).visibleBoss?.phase).toBe(2);
  expect(view(phase).barrage).toMatchObject({ pattern: 'fan', stage: 'lock', at: 1950 });
  expect(play(restore(phase), advance(1950)).bolts).toHaveLength(7);
  const second = play(approach, advance(4900));
  expect(view(second).barrage).toMatchObject({ pattern: 'series', stage: 'lock', shot: 2 });
  const floors = second.game.floors.map(f => ({ ...f, enemies: f.enemies.map(e =>
    e.stature === 'heart' ? { ...e, statuses: [{ statusId: 'stunned', remainingTurns: 2 }] } : e) }));
  const stop = play({ ...second, game: { ...second.game, floors } }, advance(6300));
  expect(view(stop).barrage).toBeUndefined();
  expect(stop.bolts).toBeUndefined();
  expect(stop.game.player.hp).toBe(15);
});

it.each([[1949, 24], [1950, 19], [4450, 15]])('수호자를 %ims에 쓰러뜨리면 그때까지 발사된 탄만 남는다', (at, hp) => {
  const approach = play(start('10', 'ranger'), steer(0, 0), steer(650, null), aim(650));
  // 처치 직전까지 체력을 유지해 이전 공격에서 증원이 먼저 처치하는 경우와 분리한다.
  const dead = play(wound(play(approach, advance(at - 1)), 1, 3), ...swing(at));
  expect(view(dead)).toMatchObject({ visibleBoss: null, gateSealed: false });
  expect(view(dead).barrage).toBeUndefined();
  const after = play(restore(dead), advance(7100));
  expect(after.game.player.hp).toBe(hp);
  expect(after).toEqual(play(dead, advance(7100)));
});

it('이전 규칙에 섞은 준비와 잘못된 탄수·위력·사수를 복원하지 않는다', () => {
  const ready = play(start('10'), advance(1400));
  expect(decodeAdventure(encodeAdventure({ ...ready, rules: 48 }), pack)).toBeUndefined();
  const saved = encodeAdventure(ready);
  expect(decodeAdventure(saved.replace('"shot":1', '"shot":2'), pack)).toBeUndefined();
  const fired = play(ready, advance(2050));
  for (const change of [{ power: 7 }, { owner: 'player' }, { slope: .5 }]) {
    const bolts = fired.bolts?.map(b => ({ ...b, ...change }));
    expect(decodeAdventure(encodeAdventure({ ...fired, bolts }), pack)).toBeUndefined();
  }
});

it('심장 안쪽에 플레이어가 있으면 보병을 겹쳐 놓지 않고 기존 북문에서 척후를 부른다', () => {
  const approach = play(start('10', 'ranger'), steer(0, 0), steer(1500, Math.PI / 2), steer(2150, 0), steer(2700, null));
  const boss = view(approach).visibleEnemies.find(e => e.stature === 'heart');
  if (!boss) throw new Error('심장 수호자 미발견');
  const { x, y } = view(approach).position;
  const yaw = Math.atan2(boss.pos.x - x, y - boss.pos.y);
  const wave = play(wound(approach, 225), { command: 'look', at: 2700, yaw, pitch: 0 }, ...swing(2700));
  const adds = getCurrentFloorState(wave.game).enemies.filter(e => e.isSummoned);
  expect(adds.map(e => e.company?.rank)).toEqual(['scout', 'scout', 'scout']);
  expect(adds.every(e => Math.hypot(e.pos.x - x, e.pos.y - y) >= 2)).toBe(true);
});

it('이전 저장의 척후는 유지하고 새 보병은 세 번째 탄에 돌아서며 회복 뒤 양쪽이 함께 복귀한다', () => {
  /** 같은 시점에 첫 증원을 부르고 오른쪽으로 걸어 연사를 유도한다. */
  function lure(s: State) {
    const at = s.timeMs;
    return play(restore(s), ...swing(at + 100), steer(at + 150, (s.gaze?.yaw ?? 0) + Math.PI / 2),
      steer(at + 500, null), advance(at + 3000));
  }
  const old = lure(beforeWave(pack, 49));
  expect(old.enemies.some(e => e.feud)).toBe(false);
  expect(view(old).visibleBoss?.hp).toBe(224);
  const duel = lure(beforeWave(pack, 87));
  const keeper = view(duel).visibleBoss;
  const boss = duel.enemies.find(e => e.id === keeper?.id);
  const until = boss?.feud?.until;
  if (!until) throw new Error('수호자의 맞보복 누락');
  expect(duel.enemies.filter(e => e.feud).map(e => e.feud?.until)).toEqual([until, until]);
  expect(view(duel).player.hp).toBe(16);
  const saved = restore(duel);
  const healed = play(saved, { at: saved.timeMs, command: 'submit', intent: { kind: 'potion', slot: 0 } }, advance(until));
  expect(healed.enemies.some(e => e.feud)).toBe(false);
  expect(view(healed).player.hp).toBe(24);
  expect(view(healed).visibleBoss?.hp).toBe(218);
  const back = play(healed, advance(until + 600));
  expect(view(back).barrage).toMatchObject({ pattern: 'fan', stage: 'aim', danger: true });
  const after = play(back, advance(until + 5000));
  expect(view(after).player.hp).toBe(20);
  expect(after.game.eventLog.filter(e => e.type === 'xp_gained')).toMatchObject([{ amount: 1 }]);
  expect(after.game.eventLog.filter(e => e.type === 'actor_died' && e.byActorId === keeper?.id)).toHaveLength(1);
});

it('탄막을 맞은 증원이 마지막 일격을 가해도 선택 경비를 남긴 채 마력원을 회수하고 생환한다', () => {
  const approach = play(start('10', 'ranger'), steer(0, 0), steer(650, null), aim(650), advance(700));
  const guards = getCurrentFloorState(approach.game).enemies.filter(e => e.stature !== 'heart').map(e => e.id).sort();
  // 양쪽 단계를 넘는 한 발로 1 HP만 남기는 경계 조건이다. 이후에는 손을 뗀다.
  const wave = play(wound(approach, 9), ...swing(700));
  const soldier = getCurrentFloorState(wave.game).enemies.find(e => e.isSummoned && e.company?.rank === 'soldier');
  if (!soldier) throw new Error('보병 누락');
  const open = play(wave, advance(5000));
  expect(open.game.eventLog).toContainEqual(expect.objectContaining({
    type: 'actor_died', actorId: view(wave).visibleBoss?.id, byActorId: soldier.id,
  }));
  expect(open.enemies.map(e => e.id).sort()).toEqual(guards);
  expect(open.enemyTimers.map(e => e.id).sort()).toEqual(guards);
  expect(view(open)).toMatchObject({ gateSealed: false, relicCollected: false });
  const exit = play(restore(open), steer(5000, 0), steer(8850, null),
    { command: 'submit', at: 8850, intent: { kind: 'pickup' } }, steer(9000, Math.PI), steer(13500, null));
  expect(view(exit).relicCollected).toBe(true);
  expect(play(exit, { command: 'submit', at: 13500, intent: { kind: 'use_exit' } }, advance(13600)).game.status).toBe('victory');
});
