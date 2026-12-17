import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov } from '../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
/** 경계 반응을 관찰할 시각까지 진행하는 입력을 만든다. */
const advance = (at: number) => ({ command: 'advance', at } as const);
/** 지정 시각의 진행 방향 또는 정지와 잠행 여부를 정한다. */
const steer = (at: number, yaw: number | null, sneak = false) => ({ command: 'steer', at, yaw, sneak } as const);

/**
 * 경비 시험의 입력을 순서대로 적용한다.
 * @throws 재생 실패 시 거부 사유를 알린다.
 */
function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 한 병사의 서쪽에서 시작한다. 입구를 동쪽에 두면 같은 위치에서 등을 보이며 경계한다. */
function post({ distance = 6, range = 6, rear = false, wall = false, cover = 0, archer = false } = {}) {
  const base = createNewRun('court-1', pack, undefined, 'practice_02', archer ? 'goblin_archer' : 'orc');
  const guard = { ...makeEnemy('guard', 2 + distance, 4, 55), fovRadius: range };
  const game = makeOpenArena(base, { x: 2, y: 4 }, [guard], wall ? { x: 5, y: 4 } : undefined);
  const floors = game.floors.map(/** 경비의 초기 방향과 엄폐 높이를 설정한 층을 구성한다. */ floor => {
    const ground = floor.map.tiles.map(
      /** 타일 좌표를 따라 경비 시야 검사용 지면을 만든다. */
      (row, y) => row.map(
        /** 경비와 플레이어 사이의 바닥 한 칸만 지정한 높이로 둔다. */
        (tile, x) => ({
          level: x === 5 && y === 4 && tile === 'floor' ? cover : 0, riseX: 0, riseY: 0, ceiling: null,
        })));
    return { ...floor, map: { ...floor.map, ground, startPos: rear ? { x: 9, y: 4 } : game.player.pos } };
  });
  return createExperimentalClock({ ...game, floors });
}

/** 공개 시야의 첫 경비를 읽고 없으면 undefined를 돌려준다. */
function seen(state: ExperimentalClockState) {
  return observeExperimentalClock(state, pack).observation.visibleEnemies[0];
}

it('주변 시야에서 몸을 돌리고 경계를 높인다. 몸이 덜 보이면 같은 시간에 추격하지 못한다',
  /** 주변 시야의 반응 단계와 몸을 가렸을 때의 추격 지연을 대조한다. */
  () => {
    const front = post();
    const edge = { ...front, enemies: front.enemies.map(
      /** 플레이어를 주변 시야에 두도록 경비의 초기 각도를 바꾼다. */
      e => ({ ...e, facing: -Math.PI / 6 })) };
    const glimpse = play(edge, advance(100));
    expect(seen(glimpse)?.facing).toBeCloseTo(-Math.PI / 2);
    expect([100, 200, 300, 400].map(/** 100ms 간격으로 공개 반응을 읽는다. */ at => seen(play(glimpse, advance(at)))?.reaction))
      .toEqual(['의심', '경계', '고도 경계', '추격']);
    expect(seen(play(front, advance(300)))?.reaction).toBe('추격');
    const low = play(post({ cover: .9 }), advance(300));
    expect(seen(low)?.reaction).toBe('경계');
    expect(seen(play(low, advance(900)))?.reaction).toBe('추격');
    for (const obstacle of [{ cover: 1.5 }, { wall: true }]) {
      const hidden = play(post(obstacle), advance(3000));
      expect(hidden.enemies[0]?.notice).toBeUndefined();
      expect(hidden.enemies[0]?.sighting).toBeUndefined();
    }
    expect(JSON.stringify(observeExperimentalClock(glimpse, pack))).not.toMatch(/exposure|lostAt|notice/);
  });

it('가까운 정면에는 즉시 대응하고 잠행 중에는 멀수록 늦게 추격한다',
  /** 정면 접근과 잠행 거리에 따른 추격 개시 시각을 비교한다. */
  () => {
    /** 지정 거리에서 움직이지 않고 잠행해 목표 시각까지 진행한다. */
    const quiet = (distance: number, at: number) => play(post({ distance }), steer(0, null, true), advance(at));
    expect(seen(play(post({ distance: 2 }), advance(100)))?.reaction).toBe('추격');
    expect(seen(quiet(1, 100))?.reaction).toBe('추격');
    expect(seen(quiet(3, 2000))?.reaction).toBe('추격');
    const far = quiet(6, 2200);
    expect(seen(far)?.reaction).toBe('경계');
    expect(seen(far)?.pos.x).toBeLessThan(8);
    expect(seen(play(far, advance(4400)))?.reaction).toBe('추격');
  });

it('뒤를 보지 못하는 경비가 발소리가 난 칸을 조사하고 직접 피격과 먼 발사 지점을 구분한다',
  /** 등 뒤의 발소리·가까운 피격·원거리 발사에 대한 조사와 추격을 구분한다. */
  () => {
    const rear = post({ rear: true, distance: 2 });
    expect(seen(play(rear, advance(1800)))?.reaction).toBeUndefined();
    const sound = play(rear, steer(0, Math.PI / 2), advance(160));
    expect(seen(sound)?.reaction).toBe('조사');
    expect(sound.enemies[0]?.sighting).toBeUndefined();
    expect(seen(play(sound, advance(400)))?.reaction).toBe('추격');

    /** 후방에서 경비와의 거리만 바꾸며 동쪽으로 한 발 쏜다. */
    const shoot = (distance: number) => play(post({ distance, rear: true, archer: true, range: 3 }),
      { at: 0, command: 'look', yaw: Math.PI / 2, pitch: 0 },
      { at: 0, command: 'primary', down: true }, { at: 0, command: 'primary', down: false });
    expect(seen(shoot(2))?.reaction).toBe('추격');
    const far = shoot(6);
    expect(seen(far)?.reaction).toBe('수색');
    const moved = play(far, steer(0, 0), advance(700));
    expect(moved.game.player.pos).not.toEqual(far.game.player.pos);
    expect(moved.enemies[0]?.sighting).toEqual({ at: 0, impact: true, pos: far.game.player.pos });
    expect(moved.enemies[0]?.windup).toBeFalsy();
  });

it('열린 사선에서 감지 반경 밖까지 도망쳐도 추격을 유지한다',
  /** 트인 사선에서 감지 거리 밖으로 나가도 목격 위치가 갱신되는지 본다. */
  () => {
    const approach = play(post({ distance: 2, range: 2 }), advance(100));
    const retreat = play(approach, steer(100, 0), steer(900, null), advance(1000));
    const guard = seen(retreat);
    if (!guard) throw new Error('추격자 누락');
    const p = retreat.game.player.pos;
    expect(Math.hypot(guard.pos.x - p.x, guard.pos.y - p.y)).toBeGreaterThan(2);
    expect(guard.reaction).toBe('추격');
    expect(retreat.enemies[0]?.sighting?.pos).toEqual(p);
  });

it('경계와 수색 도중의 정지·저장·재개가 분할 재생과 같고 잘못된 노출과 기억을 거부한다',
  /** 경계와 수색의 중간 복원 및 잘못된 노출·목격 저장의 거부를 확인한다. */
  () => {
    const start = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'orc'), pack);
    const approach = play(start, steer(0, .55, true), advance(4737));
    expect(approach.enemies.some(/** 경계 대상의 위치를 기억하는 경비를 찾는다. */ e => e.notice?.pos)).toBe(true);
    const search = play(start, steer(0, 0), steer(2500, Math.PI), steer(3500, -Math.PI / 2), advance(4200));
    expect(search.enemies.some(/** 시야를 잃은 시각이 남은 수색 상태를 확인한다. */ e => e.sighting?.lostAt !== undefined)).toBe(true);
    for (const state of [approach, search]) {
      const at = state.timeMs;
      const paused = play(state, { command: 'pause', at });
      const raw = encodeAdventure(paused);
      const saved = decodeAdventure(raw, pack);
      if (!saved) throw new Error('경비 기억 복원 실패');
      const resume = { command: 'resume', at } as const;
      expect(play(saved.state, resume, advance(at + 79), advance(at + 1200)))
        .toEqual(play(paused, resume, advance(at + 1200)));
      expect(decodeAdventure(raw.replace(/"facing":[^,}]+/, '"facing":8'), pack)).toBeUndefined();
      expect(decodeAdventure(raw.replace('"rules":' + start.rules, '"rules":36'), pack)).toBeUndefined();
    }
    for (const value of [0, 3600]) {
      expect(decodeAdventure(encodeAdventure(approach).replace(/"exposure":\d+/, '"exposure":' + value), pack)).toBeUndefined();
    }
    for (const value of [0, 4201]) {
      expect(decodeAdventure(encodeAdventure(search).replace(/"lostAt":\d+/, '"lostAt":' + value), pack)).toBeUndefined();
    }
  });

it('원경 피격을 옆에서 본 경비와 등진 경비는 같은 거리에 있어도 다르게 반응한다',
  /** 같은 거리에서 타격을 본 경비만 피격 기억을 얻고 공개 관찰은 그대로여야 한다. */
  () => {
    const base = createNewRun('court-1', pack, undefined, 'practice_02', 'goblin_archer');
    const game = makeOpenArena(base, { x: 1, y: 4 }, [
      { ...makeEnemy('victim', 7, 4), fovRadius: 3 }, makeEnemy('north', 7, 2), makeEnemy('south', 7, 6),
    ]);
    const floor = getCurrentFloorState(game);
    const visible = computeFov(floor.map, game.player.pos, 3);
    const start = createExperimentalClock({ ...game, visible, player: { ...game.player, fovRadius: 3 },
      floors: [{ ...floor, explored: visible }] });
    // 둘 다 남쪽을 본다. 발사음 반경 밖에 있어 목격 여부만 다르다.
    const aimed = play({ ...start, enemies: start.enemies.map(
      /** 모두 남쪽을 향하게 해 타격을 목격할 방향을 고정한다. */
      e => ({ ...e, facing: Math.PI })) },
      { at: 0, command: 'look', yaw: Math.PI / 2, pitch: 0 });
    expect(seen(aimed)).toBeUndefined();
    const after = play(aimed, { at: 0, command: 'primary', down: true });
    expect(after.enemies.filter(
      /** 피격으로 인한 목격 기록이 생긴 적만 남긴다. */
      e => e.sighting?.impact).map(
      /** 피격자와 목격 경비의 ID를 대조한다. */
      e => e.id).sort()).toEqual(['north', 'victim']);
    expect(seen(after)).toBeUndefined();
  });
