import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { groundHeight } from '../src/engine/elevation.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';
import { corridor } from './fixtures/pass.ts';

const pack = getNodeContentPack();
/** 기본적으로 잠행을 켠 채 지정 시각에 방향을 바꾸거나 정지한다. */
const steer = (at: number, yaw: number | null, sneak = true) => ({ command: 'steer', at, yaw, sneak } as const);
/** 잠행 중의 상태를 확인할 절대 시각을 지정한다. */
const to = (at: number) => ({ command: 'advance', at } as const);
/** 노출에 따른 경비 반응과 잠행 표시를 공개 관찰에서 읽는다. */
const view = (state: ExperimentalClockState) => observeExperimentalClock(state, pack).observation;
/**
 * 잠행과 시계 진행의 조합을 실행한다.
 * @throws 잘못된 입력은 거부 사유로 실패시킨다.
 */
function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 같은 오크로 현재 또는 규칙 36의 중정 연습을 시작한다. */
function court(rules?: 36) {
  return startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'orc'), pack, rules);
}

it('방향·속도 전환이 10ms 이동 경계를 늦추지 않고 대각선·벽 충돌과 자원 비용을 유지한다',
  /** 방향과 속도를 바꿔도 이동 간격·충돌·비용이 유지되는지 검사한다. */
  () => {
    const start = corridor();
    const mixed = play(start, steer(0, 0, false), steer(295, 0), steer(595, Math.PI / 4), to(890));
    const { position, player } = view(mixed);
    expect(position.y).toBeCloseTo(30 - 29 / 30 - .45 - .45 / Math.SQRT2);
    expect(position.x).toBeCloseTo(3 + .45 / Math.SQRT2);
    expect(player.stamina).toBe(view(start).player.stamina);
    const wall = play(start, steer(0, Math.PI / 2), to(2000));
    expect(view(wall).position.x).toBeLessThanOrEqual(5.25);
    expect(view(wall).position.x).toBeGreaterThan(5.2);
    expect(play(start, steer(0, Math.PI / 2), to(705), to(1700), to(2000))).toEqual(wall);
    expect(clockTrace.safeParse([{ ...steer(0, 0), sneak: 1 }]).success).toBe(false);
    expect(replayClock({ ...start, rules: 28 }, [steer(0, 0)], pack)).toMatchObject({ ok: false, reason: 'unavailable' });
  });

it('줍기 준비 중에는 발을 고정하고 잠행 키 해제만 반영한다', /** 물품을 집을 때는 움직이지 않고 잠행 해제만 반영해야 한다. */ () => {
  const start = corridor();
  const { game } = start;
  const potion = game.player.inventory[0];
  if (!potion) throw new Error('시작 물약 누락');
  const found = { pos: game.player.pos, item: { ...potion, id: 'found' } };
  const floors = game.floors.map(
    /** 첫 층에 줍기 시험용 물품을 놓는다. */
    (floor, i) => i ? floor : { ...floor, groundItems: [found] });
  const busy = play({ ...start, game: { ...game, floors } }, steer(0, 0),
    { command: 'submit', at: 0, intent: { kind: 'pickup' } });
  expect(replayClock(busy, [steer(60, 0, false)], pack)).toMatchObject({ ok: false, reason: 'unavailable' });
  const end = play(busy, steer(60, null, false), to(150));
  expect(view(end)).toMatchObject({ position: game.player.pos, sneakHeld: false });
  expect(end.game.player.inventory.some(
    /** 준비가 끝나면 대상 물품이 가방에 들어왔는지 본다. */
    item => item.id === 'found')).toBe(true);
});

it('중정의 같은 경사에서 두 속도 모두 오를 수 있는 단만 통과한다',
  /** 일반 보행과 잠행으로 오를 수 있는 중정 단차가 같은지 비교한다. */
  () => {
    const start = court();
    const yaw = Math.atan2(2, 7);
    const run = view(play(start, steer(0, yaw, false), to(2500)));
    const walk = view(play(start, steer(0, yaw), to(5560)));
    const entry = start.game.player.pos;
    expect(walk.player.pos).toEqual({ x: entry.x + 2, y: entry.y - 7 });
    expect(groundHeight(walk.ground, walk.position)).toBeCloseTo(.2);
    expect(walk.position.x).toBeCloseTo(run.position.x, 1);
    expect(walk.position.y).toBeCloseTo(run.position.y);
    expect(walk.position.y).toBeGreaterThanOrEqual(entry.y - 7.5);
  });

it.each([[2, 600], [3, 1800], [4, 2400], [6, 4200]] as const)(
  '규칙 36 잠행 중 %i칸 앞에서 계속 노출되면 %ims에 추격으로 바뀐다',
    /** 규칙 36의 거리별 연속 노출이 추격으로 전환되는 시각을 확인한다. */
    (distance, at) => {
      const arena = makeOpenArena(court().game, { x: 2, y: 4 }, [makeEnemy('guard', 2 + distance, 4)]);
      const start = createExperimentalClock(arena, 36);
      const before = play(start, steer(0, null), to(at - 1));
      expect(view(before).visibleEnemies[0]?.reaction).toBe(at === 600 ? undefined : '경계');
      expect(view(play(before, to(at))).visibleEnemies[0]?.reaction).toBe('추격');
    },
);

it('공중·착지 후 300ms와 공격 준비·효과 후 600ms에는 저속 입력만 유지한다',
  /** 도약과 공격 전후에 저속 이동과 은폐 효과의 회복을 구분한다. */
  () => {
    const shift = steer(0, null);
    const jump = play(court(), shift, { command: 'jump', at: 0, down: true }, to(300));
    expect(view(jump).sneaking).toBe(false);
    const landing = play(jump, to(899));
    expect(landing.air).toBeUndefined();
    expect(view(landing)).toMatchObject({ sneakHeld: true, sneaking: false });
    expect(view(play(landing, to(900))).sneaking).toBe(true);
    const attack = play(court(), shift, { command: 'primary', at: 0, down: true },
      { command: 'primary', at: 1, down: false }, to(100));
    expect(view(attack).sneaking).toBe(false);
    const recovery = play(attack, to(600));
    const saved = decodeAdventure(encodeAdventure(recovery), pack);
    if (!saved) throw new Error('공격 후 저장 실패');
    expect(view(saved.state).sneakHeld).toBe(false);
    const held = play(saved.state, { command: 'resume', at: 600 }, steer(600, null), to(959));
    expect(view(held).sneaking).toBe(false);
    expect(view(play(held, to(960))).sneaking).toBe(true);
  });

it('규칙 82 시련의 같은 복도에서 경계만 받고 지나가거나 직접 발견된 뒤 엄폐한다',
  /** 같은 복도에서 빠르게 이동한 뒤 숨는 경로와 잠행한 경로의 반응을 대조한다. */
  () => {
    const start = startAdventure(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', 'ranger'), pack, 82);
    const run = play(start, steer(0, 0, false), steer(300, null, false), to(600));
    /** 비교 대상 경비의 현재 공개 반응을 읽는다. */
    const reaction = (state: ExperimentalClockState) => view(state).visibleEnemies.find(
      /** 복도 8열의 경비를 찾는다. */
      e => e.pos.x === 8)?.reaction;
    expect(reaction(run)).toBe('추격');
    const continued = play(run, steer(600, null), to(800));
    expect(reaction(continued)).toBe('추격');
    const away = play(continued, steer(800, Math.PI / 2), steer(4800, null), to(6200));
    expect(away.enemies.some(/** 엄폐 후 목격 기록이 남는지 검사한다. */ e => e.sighting)).toBe(false);
    const walk = play(start, steer(0, 0), to(600));
    expect(reaction(walk)).toBe('경계');
    const quiet = play(walk, steer(670, null), steer(970, Math.PI / 2), steer(4970, null), to(6200));
    expect(view(quiet).player.pos).toEqual(view(away).player.pos);
    expect(quiet.enemies.some(
      /** 잠행 통과 뒤 경계·목격·공격 준비가 사라졌는지 본다. */
      e => e.notice || e.sighting || e.windup)).toBe(false);
    expect(quiet.game.player.hp).toBe(start.game.player.hp);
  });

it('규칙 36 중정에서 노출 중 정지·복원 후 다시 잠행해도 분할 간격과 무관하게 한 명만 추격한다',
  /** 규칙 36에서 노출 도중 복원한 잠행과 연속 진행의 추격자 수를 비교한다. */
  () => {
    const start = court(36);
    const at = 4700;
    const part = play(start, steer(0, .55), to(1800), to(3600), { at, command: 'pause' });
    expect(view(part).sneakHeld).toBe(false);
    expect(view(part).visibleEnemies.some(/** 저장할 때 경계 단계인 적이 있는지 본다. */ e => e.reaction === '경계')).toBe(true);
    const raw = encodeAdventure(part);
    const restore = decodeAdventure(raw, pack);
    if (!restore) throw new Error('경계 저장 복원 실패');
    expect(decodeAdventure(raw.replace(/"exposure":\d+/, '"exposure":3600'), pack)).toBeUndefined();
    const back = steer(5450, .55 + Math.PI);
    const run = play(start, steer(0, .55), back, to(6600));
    const resumed = play(restore.state, { command: 'resume', at }, steer(at, .55), to(5100), back, to(6120), to(6600));
    expect(resumed).toEqual(run);
    expect(view(run).visibleEnemies.filter(
      /** 관찰 중 추격하는 병사만 남긴다. */
      e => e.reaction === '추격').map(
      /** 추격에 들어간 한 명의 ID를 확인한다. */
      e => e.id)).toEqual(['court-18-15']);
    const running = play(start, steer(0, .55, false), steer(2450, .55 + Math.PI, false), to(2750));
    expect(running.enemies.filter(
      /** 비잠행 대조군에서 피격을 제외한 직접 목격만 센다. */
      e => e.sighting && !e.sighting.impact)).toHaveLength(5);
  });
