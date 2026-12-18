import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { sentry } from '../src/application/court.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import type { Company } from '../src/engine/company.ts';

const pack = getNodeContentPack();
type Unit = readonly [Company['rank'], number, number, number?];

/** 남문을 등지고 같은 지상 전투를 분리한다. HP를 지정한 경우만 마지막 일격 직전 진단이다. */
function scene(units: readonly Unit[], cover = false) {
  const { game } = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'goblin_archer'), pack, 29);
  const floor = game.floors[0];
  if (!floor) throw new Error('중정 누락');
  const enemies = units.map(/** 계급과 좌표에 맞는 같은 부대원을 만들고 지정한 경우에만 체력을 덮어쓴다. */ ([rank, x, y, hp]) => ({
    ...sentry(pack, rank, { x, y }, rank, 'test'), ...(hp !== undefined && { hp }),
  }));
  const tiles = floor.map.tiles.map(
    /** 엄폐 조건을 적용할 중정 지도를 행별로 복제한다. */
    (row, y) => row.map(
      /** 엄폐 사례에서는 (12, 22)에 벽을 세운다. */
      (tile, x) => cover && y === 22 && x === 12 ? 'wall' : tile));
  return createExperimentalClock({ ...game, floors: [{ ...floor, map: { ...floor.map, tiles }, enemies }] });
}

/**
 * 부대 교전 입력을 재생해 마지막 상태를 돌려준다.
 * @throws 거부된 입력은 사유와 함께 실패시킨다.
 */
function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 공격 판정과 비교할 절대 시각을 밀리초 단위로 지정한다. */
const advance = (at: number) => ({ at, command: 'advance' } as const);
/**
 * 진행 중인 부대 명령을 저장·복원하고 같은 시각에 재개한다.
 * @throws 저장이 유효하지 않거나 재개가 거부되면 중단한다.
 */
function resume(state: ExperimentalClockState) {
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('부대 복원 실패');
  return play(saved.state, { at: state.timeMs, command: 'resume' });
}

it.each([
  ['shield', 23, 1400, Math.PI],
  ['bow', 20, 1960, Math.PI / 2],
  ['hex', 20, 1800, 0],
] as const)('%s의 판정 직전까지 안전하며 준비 후 이동으로 피한다',
  /** 계급별 판정 직전 체력과 준비 중 이동으로 피한 결과를 대조한다. */
  (rank, y, impact, yaw) => {
    const initial = scene([[rank, 12, y]]);
    const warning = play(initial, advance(750));
    const view = observeExperimentalClock(warning, pack).observation;
    const aim = view.visibleEnemies[0]?.warning;
    expect(aim?.impactAt ?? view.visibleTelegraphs[0]?.earliestImpactAt).toBe(rank === 'bow' ? 1350 : impact);
    const before = play(warning, advance(impact - 1));
    const hp = initial.game.player.hp;
    expect(before.game.player.hp).toBe(hp);
    const hit = play(before, advance(impact));
    expect(hit.game.player.hp).toBeLessThan(hp);
    expect(play(resume(before), advance(impact)).publicEvents).toEqual(hit.publicEvents);
    const dodge = play(warning, { at: 870, command: 'steer', yaw }, advance(impact));
    expect(dodge.game.player.hp).toBe(hp);
    if (rank !== 'shield') {
      expect(play(scene([[rank, 12, y]], true), advance(impact)).game.player.hp).toBe(hp);
    }
  });

it('집결·측면 준비·대장 처치 직후를 복원하고 발사된 화살만 남긴다',
  /** 지휘관을 쓰러뜨린 시점별 복원 뒤 남은 화살 피해와 척후 움직임을 비교한다. */
  () => {
    const start = scene([['captain', 12, 21, 7], ['bow', 11, 21], ['scout', 13, 20]]);
    const ready = play(start, advance(1500));
    expect(play(resume(start), advance(1500)).game).toEqual(ready.game);
    const view = observeExperimentalClock(ready, pack).observation;
    const leader = view.visibleEnemies.find(/** 방향과 지휘 상태를 읽을 대장을 찾는다. */ e => e.rank === 'captain');
    if (!leader) throw new Error('대장 누락');
    expect(leader.order).toBe('측면 준비');
    expect(view.bolts).toHaveLength(1);
    const yaw = Math.atan2(leader.pos.x - view.position.x, view.position.y - leader.pos.y);
    /** 1500ms에 대장을 조준하고 기본 공격을 한 번 누른다. */
    const kill = (s: ExperimentalClockState) => play(s, { command: 'look', yaw, pitch: 0, at: 1500 },
      { command: 'primary', down: true, at: 1500 }, { command: 'primary', down: false, at: 1500 });
    const broken = kill(ready);
    expect(kill(resume(ready)).game).toEqual(broken.game);
    expect(observeExperimentalClock(broken, pack).observation.visibleEnemies.map(
      /** 대장이 쓰러진 뒤 보이는 부대원의 명령을 읽는다. */
      e => e.order))
      .toEqual(['지휘 상실', '지휘 상실']);
    const after = play(broken, advance(2700));
    expect(play(resume(broken), advance(2700)).publicEvents).toEqual(after.publicEvents);
    expect(after.game.player.hp).toBe(start.game.player.hp - 1);
    const intact = play(ready, advance(2700));
    expect(intact.game.player.hp).toBeLessThan(after.game.player.hp);
    /** 지휘 유지 여부에 따라 달라지는 척후의 관찰 위치를 구한다. */
    const scout = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation.visibleEnemies.find(
      /** 현재 보이는 척후를 고른다. */
      e => e.rank === 'scout')?.pos;
    expect(scout(intact)).not.toEqual(scout(after));
  });

it('벽 뒤 부대가 공개 관찰과 공격 일정에 흔적을 남기지 않는다',
  /** 가려진 부대가 있을 때와 없을 때의 공개 정보를 대조한다. */
  () => {
    /** 동일한 엄폐 지형에서 병력만 바꿔 관찰한다. */
    const view = (units: Unit[]) => observeExperimentalClock(play(scene(units), advance(2000)), pack);
    expect(view([['captain', 3, 12], ['scout', 3, 13]])).toEqual(view([]));
  });

it.each(['court-1', 'court-2'])('%s 광장에 들어선 뒤 사수는 직접 볼 때까지 집결만 하고 대장과 다른 각도로 준비한다',
  /** 규칙별 광장 진입 후 사수와 대장의 공격 준비 및 회피 결과를 비교한다. */
  seed => {
    const game = createNewRun(seed, pack, undefined, 'practice_02', 'orc');
    /** 규칙 26 또는 27에서 지정한 방향으로 진입해 목표 시각에 멈춘다. */
    const enter = (yaw: number, at: number, rules: 26 | 27) => play(startAdventure(game, pack, rules),
      { command: 'steer', yaw, at: 0 }, { command: 'steer', yaw: null, at });
    const old = enter(0, 2500, 26);
    const start = enter(0, 2500, 27);
    const joining = start.enemies.filter(/** 시야 확보 전 집결을 지시받은 부대원을 센다. */ e => e.support);
    expect(joining).toHaveLength(1);
    expect(joining[0]?.sighting).toBeUndefined();
    expect(joining[0]?.windup).toBeFalsy();
    expect(JSON.stringify(observeExperimentalClock(start, pack))).not.toContain('"support"');
    const moved = play(start, advance(2600));
    expect(moved.enemies.filter(
      /** 이전 위치가 남아 있는 이동 중인 적을 고른다. */
      e => e.from).map(
      /** 동시에 움직인 두 적의 ID를 수집한다. */
      e => e.id).sort()).toEqual(['court-captain', 'court-goblin_archer']);
    /** 대장의 다음 판정 시각과 공격 준비를 조회한다. */
    const captain = (s: ExperimentalClockState) => s.enemies.find(
      /** 중정 대장에게 속한 일정을 고른다. */
      e => e.id === 'court-captain');
    expect(captain(play(old, advance(9600)))?.at).toBe(10400);
    const archer = play(moved, advance(seed === 'court-1' ? 5400 : 6000));
    expect(archer.enemies.find(
      /** 원거리 준비를 검사할 고블린 사수를 찾는다. */
      e => e.id === 'court-goblin_archer')?.windup?.ranged).toBe(true);
    const close = play(archer, advance(6600));
    expect(captain(close)).toMatchObject({ at: 7400, windup: { ranged: false } });
    const end = play(start, advance(12000));
    expect(play(resume(start), advance(5381), advance(12000))).toEqual(end);
    const retreat = play(close, { at: 6720, command: 'steer', yaw: Math.PI }, advance(7400));
    expect(retreat.game.player.hp).toBeGreaterThan(play(close, advance(7400)).game.player.hp);
    for (const [yaw, at] of [[0, 0], [0, 2000], [-.588, 2500]] as const) {
      expect(play(enter(yaw, at, 27), advance(12000)).game.player.hp).toBe(32);
    }
    expect(play(enter(.588, 2500, 27), advance(12000)).game.player.hp).toBeLessThan(32);
  });

// 새 안쪽 사수는 집결 전에 직접 목격한다. 이전 안쪽 초소와 현행 바깥 초소의 집결을 각각 보존한다.
const sentryPosts = [['court-1', 50], ['court-2', undefined]] as const;

it.each(sentryPosts)('%s 동쪽 진입 때 선두가 준비하는 동안 후속 척후는 옆으로 벌어진다',
  /** 동쪽 접근에 척후 하나가 준비하면 다른 척후는 이동 중이어야 한다. */
  (seed, rules) => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_02', 'orc'), pack, rules);
    const front = play(start, { at: 0, command: 'steer', yaw: .588 }, { at: 2500, command: 'steer', yaw: null }, advance(3000));
    const scouts = observeExperimentalClock(front, pack).observation.visibleEnemies.filter(
      /** 관찰한 적 중 척후만 비교한다. */
      e => e.rank === 'scout');
    expect(scouts.filter(/** 공격 경고가 보이는 선두를 센다. */ e => e.warning)).toHaveLength(1);
    expect(scouts.some(/** 경고 없이 이동하는 후속 척후를 찾는다. */ e => e.stepProgress !== undefined && !e.warning)).toBe(true);
  });

it('지휘 범위 밖·다른 부대·벽 뒤에는 집결 명령이 닿지 않는다',
  /** 집결 명령이 거리·소속·가림 조건에 따라 전파되지 않는지 본다. */
  () => {
    const initial = scene([['captain', 12, 21], ['bow', 12, 14], ['shield', 12, 19], ['scout', 10, 21]]);
    const floors = initial.game.floors.map(/** 대장과 동료 사이의 시야와 소속을 바꾼 전장을 만든다. */ floor => ({
      ...floor,
      map: { ...floor.map, tiles: floor.map.tiles.map(
        /** 한 칸의 시야 차단을 위한 타일 행을 복사한다. */
        (row, y) => row.map(
          /** 대장과 방패병 사이에 벽을 놓는다. */
          (tile, x) =>
            x === 12 && y === 20 ? 'wall' as const : tile)) },
      enemies: floor.enemies.map(/** 척후만 별도 부대로 옮긴다. */ e => e.id === 'scout' && e.company ?
        { ...e, company: { ...e.company, band: 'other' } } : e),
    }));
    const after = play({ ...initial, game: { ...initial.game, floors } }, advance(600));
    expect(after.enemies.find(/** 집결을 발령한 대장의 시각을 읽는다. */ e => e.id === 'captain')?.rallyAt).toBe(600);
    expect(after.enemies.some(/** 대상을 벗어난 부대원에게 지원 명령이 남았는지 본다. */ e => e.support)).toBe(false);
  });

it('규칙 36 집결 중 플레이어가 이탈하면 새 위치를 공유하지 않고 수색을 마친다',
  /** 규칙 36에서 플레이어가 이탈하면 9초 안에 추적과 준비가 끝나야 한다. */
  () => {
    const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'orc'), pack, 36);
    const after = play(start, { at: 0, command: 'steer', yaw: 0 }, { at: 2500, command: 'steer', yaw: Math.PI },
      { at: 3900, command: 'steer', yaw: -1.8 }, { at: 5300, command: 'steer', yaw: null }, advance(9000));
    expect(after.enemies.some(
      /** 지원·공격 준비·목격·지휘 중 남은 상태를 찾는다. */
      e => e.support || e.windup || e.sighting || e.commander)).toBe(false);
    expect(after.game.player.hp).toBe(32);
  });

it.each(sentryPosts)('%s 중정 대장이 열린 길에서는 계속 추격하고 석상 뒤로 서진하면 부대에 위치를 알리지 않고 수색한다',
  /** 열린 길의 재발견과 석상 뒤의 마지막 목격 위치 수색을 구분한다. */
  (seed, rules) => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_02', 'orc'), pack, rules);
    const rally = play(start, { at: 0, command: 'steer', yaw: 0 }, { at: 2500, command: 'steer', yaw: Math.PI }, advance(3500));
    /** 경로별로 대장의 목격 기록을 비교한다. */
    const captain = (s: ExperimentalClockState) => s.enemies.find(
      /** 시간 상태에서 중정 대장을 식별한다. */
      e => e.id === 'court-captain');
    expect(rally.enemies.filter(/** 이탈하기 전 집결에 응한 병사를 센다. */ e => e.support)).toHaveLength(1);
    const open = play(rally, { at: 3900, command: 'steer', yaw: -1.8 }, { at: 5300, command: 'steer', yaw: null });
    const lost = play(open, advance(7000));
    expect(captain(lost)?.sighting?.lostAt).toBeDefined();
    expect(captain(play(lost, advance(7500)))?.sighting).toEqual({ at: 7500, pos: open.game.player.pos });
    const west = play(rally, { at: 3500, command: 'steer', yaw: -Math.PI / 2 }, advance(4200));
    const last = captain(west)?.sighting;
    expect(last?.lostAt).toBeDefined();
    expect(last?.pos).not.toEqual(west.game.player.pos);
    const search = play(west, advance(7500));
    expect(captain(search)?.sighting).toEqual(last);
    expect(search.game.floors[0]?.enemies.find(
      /** 마지막 목격 지점과 비교할 대장의 실제 위치를 찾는다. */
      e => e.id === 'court-captain')?.pos).toEqual(last?.pos);
    const out = play(search, advance(9000));
    expect(captain(out)?.sighting).toBeUndefined();
    expect(out.enemies.some(
      /** 수색 종료 뒤 지휘·지원·집결 흔적이 남는지 검사한다. */
      e => e.commander !== undefined || e.support !== undefined || e.rallyAt !== undefined)).toBe(false);
    expect(out.game.player.hp).toBe(32);
  });

it.each(sentryPosts)('%s 집결 칸을 대장이 지나가면 사수는 한 번 받은 명령을 마치고 직접 본 뒤에만 쏜다',
  /** 대장이 집결 지점을 지나도 사수는 직접 시야를 얻은 뒤에만 발사를 준비해야 한다. */
  (seed, rules) => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_02', 'orc'), pack, rules);
    /** 집결 명령부터 직접 목격까지 사수의 상태를 추적한다. */
    const bow = (s: ExperimentalClockState) => s.enemies.find(
      /** 중정 고블린 사수의 행동 일정을 찾는다. */
      e => e.id === 'court-goblin_archer');
    const rally = play(start, { at: 0, command: 'steer', yaw: 0 }, { at: 2500, command: 'steer', yaw: null }, advance(3000));
    const goal = bow(rally)?.support;
    expect(goal).toBeDefined();
    const crossing = play(rally, advance(3900));
    expect(crossing.game.floors[0]?.enemies.find(
      /** 집결 칸을 통과하는 대장의 좌표를 읽는다. */
      e => e.id === 'court-captain')?.pos).toEqual(goal?.pos);
    expect(bow(crossing)?.support).toEqual(goal);
    expect(bow(crossing)?.sighting).toBeUndefined();
    expect(bow(crossing)?.windup).toBeFalsy();
    const ready = play(crossing, advance(6000));
    expect(bow(ready)?.support).toBeUndefined();
    expect(bow(ready)?.sighting?.pos).toEqual(ready.game.player.pos);
    expect(bow(ready)?.windup?.ranged).toBe(true);
    expect(play(resume(crossing), advance(4732), advance(6000))).toEqual(ready);
  });
