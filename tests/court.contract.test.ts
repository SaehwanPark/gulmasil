import { raidInputs } from '../tools/stroll/raid.ts';
import { full, practiceStage } from '../src/content/stroll.ts';
import { expect, it } from 'vitest';
import { challenge } from '../tools/stroll/duel.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, observeExperimentalClock, playerCenter, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';
import { sameCoord, type Coord } from '../src/engine/types.ts';

const pack = withAdventureProbe(getNodeContentPack());
/** 지정한 영웅과 시드로 종탑 중정의 실시간 시계를 시작한다. */
function enter(hero: string, seed = 'court-1') {
  return startAdventure(createNewRun(seed, pack, undefined, 'bell_court', hero), pack);
}

/**
 * 중정의 연속 입력을 재생한 결과 상태를 돌려준다.
 * @throws 거부된 입력이 있으면 해당 사유로 중단한다.
 */
function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const run = replayClock(state, inputs, pack);
  if (!run.ok) throw new Error(run.reason);
  return run.state;
}

/** 공개된 좌표를 60ms마다 확인하고 목적 칸 안쪽까지 전진한다. */
function walk(state: ExperimentalClockState, local: Coord, attack = false) {
  const entry = state.game.floors[state.game.currentFloor - 1]?.map.startPos;
  const stage = state.game.scenarioId === 'hell_stroll' ? full[state.game.currentFloor - 1] : practiceStage(state.game.scenarioId);
  const startY = stage?.course === 'court' ? 24 : stage?.course === 'bridge' || stage?.course === 'market' ? 20 : 19;
  const goal = entry && stage
    ? { x: local.x + entry.x - (stage.course === 'court' ? 12 : 9), y: local.y + entry.y - startY } : local;
  const view = observeExperimentalClock(state, pack).observation;
  const yaw = Math.atan2(goal.x - view.position.x, view.position.y - goal.y);
  const at = state.timeMs;
  let next = play(state, [
    { command: 'look', yaw, pitch: attack ? Math.atan(.25) : 0, at },
    { command: 'steer', yaw, at },
    { command: 'primary', down: attack, at },
  ]);
  for (let i = 0; i < 130; i++) {
    const position = playerCenter(next);
    if (Math.abs(position.x - goal.x) <= .12 && Math.abs(position.y - goal.y) <= .12) {
      return play(next, [{ command: 'steer', yaw: null, at: next.timeMs }, { command: 'primary', down: false, at: next.timeMs }]);
    }
    next = play(next, [{ command: 'advance', at: next.timeMs + 60 }]);
  }
  throw new Error(`전장 이동 실패 ${next.game.currentFloor} ${JSON.stringify(next.position)} → ${JSON.stringify(goal)}`);
}

it.each(['warrior', 'ranger', 'pyromancer'])('%s는 두 지상로로 종탑을 왕복해도 성장하거나 장비를 바꾸지 않는다',
  /** 두 지상로의 왕복 전후 장비·성장과 복원 시각을 비교한다. */
  hero => {
    for (const x of [5, 18]) {
      const start = enter(hero);
      const plaza = walk(start, { x: 12, y: 22 });
      const steps = walk(plaza, { x, y: 22 });
      const top = walk(steps, { x, y: 4 }, true);
      const bell = x === 18 ? top : walk(top, { x: 18, y: 4 });
      expect(bell.game.player.pos).toEqual({ x: 18, y: 4 });
      const back = x === 18 ? bell : walk(bell, { x, y: 4 });
      const street = walk(back, { x, y: 22 });
      const home = walk(walk(street, { x: 12, y: 22 }), { x: 12, y: 24 });
      expect(home.game.player).toMatchObject({ xp: 0, level: 1, gold: start.game.player.gold,
        inventory: start.game.player.inventory, equippedWeapon: start.game.player.equippedWeapon });
      expect(home.game.status).toBe('playing');
      expect(decodeAdventure(encodeAdventure(home), pack)?.state.timeMs).toBe(home.timeMs);
    }
  });

it('남쪽에서 보급·북문·종과 수비대를 볼 수 있고 첫 공격은 강제되지 않는다',
  /** 열두 시드의 첫 관찰과 4초 대기 후 체력으로 경비 위치와 시작 안전을 확인한다. */
  () => {
    const guards = new Set<number>();
    for (let i = 1; i <= 12; i++) {
      const start = enter('ranger', 'court-' + i);
      const view = observeExperimentalClock(start, pack).observation;
      expect(view.court?.map(/** 중정 표식의 종류와 순서를 읽는다. */ p => p.kind)).toEqual(['bell', 'gate', 'statue']);
      expect(view.outlines?.length).toBeGreaterThan(0);
      expect(view.loot.some(/** 남쪽 보급품이 보이는지 검사한다. */ item => sameCoord(item.pos, { x: 13, y: 19 }))).toBe(true);
      const guard = view.outlines?.find(/** 동쪽 고지의 수비대 윤곽을 찾는다. */ p => p.pos.x >= 19);
      if (!guard) throw new Error('고지 수비대 누락');
      guards.add(guard.pos.x);
      const wait = play(start, [{ command: 'advance', at: 4000 }]);
      expect(wait.game.player.hp).toBe(start.game.player.hp);
    }
    expect(guards.size).toBe(2);
  });

it('배수로에 떨어져 북쪽 경사를 걸어 나오고 낮은 바닥에서도 저장이 된다',
  /** 배수로 바닥을 복원하고 북쪽 경사로 올라올 수 있어야 한다. */
  () => {
    const south = walk(enter('warrior'), { x: 12, y: 22 });
    const lower = walk(walk(south, { x: 10, y: 22 }), { x: 10, y: 16 });
    const restored = decodeAdventure(encodeAdventure(lower), pack);
    if (!restored) throw new Error('배수로 복원 실패');
    const top = walk(play(restored.state, [{ command: 'resume', at: lower.timeMs }]), { x: 10, y: 7 });
    expect(top.air).toBeUndefined();
    expect(top.game.player.pos).toEqual({ x: 10, y: 7 });
  });

it('연속 도약을 직접 입력해 석상과 좌판에서 지붕 턱을 잡고 성벽까지 오른다',
  /** 연속 점프 입력으로 석상부터 성벽까지 올라선 높이를 비교한다. */
  () => {
    const plaza = walk(enter('ranger'), { x: 12, y: 22 });
    const base = walk(walk(plaza, { x: 14, y: 22 }), { x: 14, y: 20 });
    const at = base.timeMs;
    let state = play(base, [{ command: 'steer', yaw: 0, at }]);
    const heights = new Set<number>();
    let caught = false;
    for (let i = 0; i < 220; i++) {
      const view = observeExperimentalClock(state, pack).observation;
      if (view.grip) caught = true;
      if (view.foot === undefined) {
        const level = view.ground?.[view.player.pos.y]?.[view.player.pos.x]?.level;
        if (level !== undefined) heights.add(level);
        if (level === 2) break;
        const at = state.timeMs;
        state = play(state, [{ command: 'jump', down: false, at }, { command: 'jump', down: true, at }]);
      }
      state = play(state, [{ command: 'advance', at: state.timeMs + 20 }]);
    }
    expect(caught).toBe(true);
    expect([...heights]).toEqual([0, .45, .8, 1.6, 2]);
  });

/** 획득·탈출·하강 중 하나를 제출하고 100ms 뒤까지 진행한다. */
function interact(state: ExperimentalClockState, kind: 'pickup' | 'use_exit' | 'descend') {
  return play(state, [
    { command: 'submit', at: state.timeMs, intent: { kind } },
    { command: 'advance', at: state.timeMs + 100 },
  ]);
}

/**
 * 중정의 저장을 왕복해 원래 시각에 재개한다.
 * @throws 복원이나 재개에 실패하면 중단한다.
 */
function restore(state: ExperimentalClockState) {
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('중정 복원 실패');
  return play(saved.state, [{ command: 'resume', at: state.timeMs }]);
}

it.each(['warrior', 'ranger', 'pyromancer', 'goblin_archer', 'orc', 'fire_elemental'])('%s는 종을 먼저 울리고 수비대가 남은 북문으로 탈출한다',
  /** 종을 울려 복원한 뒤 공중 탈출은 거절되고 지상에서만 승리해야 한다. */
  hero => {
    const plaza = walk(enter(hero), { x: 12, y: 22 });
    const east = walk(walk(plaza, { x: 17, y: 22 }), { x: 17, y: 4 });
    const bell = walk(east, { x: 18, y: 4 });
    expect(observeExperimentalClock(bell, pack).observation.relicHere).toBe(true);
    const opened = interact(bell, 'pickup');
    expect(interact(restore(bell), 'pickup').game).toEqual(opened.game);
    const floor = opened.game.floors[0];
    expect(floor?.enemies).toHaveLength(4);
    expect(floor?.groundItems).toHaveLength(2);
    const view = observeExperimentalClock(opened, pack).observation;
    expect(view.tiles[18]?.[11]).toBe('unknown');
    expect(view.loot.some(/** 시야 밖 물품이 관찰에 드러나는지 검사한다. */ item => sameCoord(item.pos, { x: 3, y: 3 }))).toBe(false);
    expect(floor?.map.ground?.[6]?.[12]?.level).toBe(3.25);
    expect(floor?.map.tiles[18]?.[11]).toBe('floor');
    expect(replayClock(opened, [{ command: 'submit', at: opened.timeMs, intent: { kind: 'pickup' } }], pack).ok).toBe(false);
    const gate = walk(walk(restore(opened), { x: 18, y: 2 }), { x: 12, y: 2 });
    expect(gate.game.status).toBe('playing');
    const at = gate.timeMs;
    expect(replayClock(gate, [{ command: 'jump', at, down: true },
      { command: 'submit', at: at + 100, intent: { kind: 'use_exit' } }], pack).ok).toBe(false);
    expect(interact(gate, 'use_exit').game.status).toBe('victory');
  });

it.each([
  ['goblin_archer', 'piercing_shot'],
  ['orc', 'shield_bash'],
  ['fire_elemental', 'ember'],
] as const)('%s의 기본 공격만 유지해 동쪽 수비대를 지나며 마나를 소진하지 않는다',
  /** 영웅별 초기 기술을 확인한 뒤 기본 공격만으로 통과해 마나와 직업을 대조한다. */
  (hero, skill) => {
    const start = enter(hero);
    const view = observeExperimentalClock(start, pack).observation;
    expect(view.skills[0]?.id).toBe(skill);
    const east = walk(walk(start, { x: 12, y: 22 }), { x: 18, y: 22 });
    const top = walk(east, { x: 18, y: 4 }, true);
    expect(top.game.player.mana).toBe(start.game.player.mana);
    expect(top.game.floors[0]?.enemies.map(/** 동쪽을 지난 뒤 남은 적의 종류를 확인한다. */ e => e.kind)).toEqual(['goblin']);
    expect(restore(top).game.classId).toBe(hero);
  });

it.each(['goblin_archer', 'orc', 'fire_elemental'])('%s의 성문 직선과 서쪽 우회, 시장 골목과 지붕은 같은 목표를 요구한다',
  /** 성문과 시장의 서로 다른 경로로 목표 달성과 탈출을 재현한다. */
  hero => {
    for (const seed of ['street-1', 'street-2']) {
      const gate = startAdventure(createNewRun(seed, pack, undefined, 'broken_gate', hero), pack);
      const west = walk(walk(gate, { x: 5, y: 20 }), { x: 5, y: 13 });
      const bend = walk(walk(west, { x: 4, y: 13 }), { x: 4, y: 7 });
      for (const lever of [walk(bend, { x: 9, y: 7 }), walk(gate, { x: 9, y: 7 }, true)]) {
        expect(observeExperimentalClock(lever, pack).observation.tiles[6]?.[9]).toBe('wall');
        const ready = play(lever, [{ command: 'advance', at: Math.max(lever.timeMs, lever.playerReadyAt) }]);
        const bridge = restore(interact(ready, 'pickup'));
        const exit = walk(bridge, { x: 9, y: 2 });
        expect(interact(exit, 'use_exit').game.status).toBe('victory');
      }
      const market = startAdventure(createNewRun(seed, pack, undefined, 'ash_market', hero), pack);
      expect(replayClock(market, [{ command: 'submit', at: 0, intent: { kind: 'use_exit' } }], pack).ok).toBe(false);
      const alley = walk(walk(market, { x: 4, y: 20 }), { x: 4, y: 3 });
      let roof = play(market, [{ command: 'steer', at: 0, yaw: 0 },
        { command: 'look', at: 0, yaw: 0, pitch: 0 }, { command: 'primary', down: true, at: 0 }]);
      let highest = 0;
      for (let i = 0; i < 430; i++) {
        const view = observeExperimentalClock(roof, pack).observation;
        if (view.foot === undefined) {
          highest = Math.max(highest, view.ground?.[view.player.pos.y]?.[9]?.level ?? 0);
          if (view.position.y <= 3.12) break;
          if (view.position.y > 15.5) roof = play(roof, [
            { command: 'jump', at: roof.timeMs, down: false }, { command: 'jump', at: roof.timeMs, down: true },
          ]);
        }
        roof = play(roof, [{ command: 'advance', at: roof.timeMs + 20 }]);
      }
      expect(highest).toBe(1);
      const stop = play(roof, [{ command: 'steer', at: roof.timeMs, yaw: null },
        { command: 'primary', down: false, at: roof.timeMs },
        { command: 'advance', at: Math.max(roof.timeMs, roof.playerReadyAt) }]);
      for (const seal of [walk(alley, { x: 9, y: 3 }), stop]) {
        expect(seal.game.player.pos).toEqual({ x: 9, y: 3 });
        const back = walk(interact(seal, 'pickup'), { x: 4, y: 3 });
        const home = walk(walk(back, { x: 4, y: 20 }), { x: 9, y: 20 });
        expect(interact(home, 'use_exit').game.status).toBe('victory');
      }
    }
  });

/** 발밑 장치의 선택을 제출한 뒤 650ms까지 재생한다. */
function useDevice(state: ExperimentalClockState, choiceId: string) {
  const at = state.timeMs;
  return play(state, [
    { command: 'submit', at, intent: { kind: 'field', action: { type: 'interact', choiceId } } },
    { command: 'advance', at: at + 650 },
  ]);
}

/** 기본 공격을 유지하며 지정한 지점까지 통과한 뒤 장치를 사용할 수 있게 회복한다. */
function clearPath(state: ExperimentalClockState, ...points: [number, number][]) {
  return points.reduce(/** 다음 지점까지 공격하며 걷고 행동 가능 시각까지 기다린다. */ (start, [x, y]) => {
    const next = walk(start, { x, y }, true);
    return play(next, [{ command: 'advance', at: Math.max(next.timeMs, next.playerReadyAt) }]);
  }, state);
}

it.each(['field-1', 'field-2'])('%s의 감옥에서 세 빗장 중 어느 두 곳을 골라도 두 번째 이후에만 북문을 건넌다',
  /** 빗장 두 개의 순서 조합마다 첫 조작과 둘째 조작 뒤의 통행을 구분한다. */
  seed => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_03', 'orc'), pack);
    const { x, y } = start.game.player.pos;
    for (const first of [4, 9, 14]) {
      const one = useDevice(clearPath(walk(start, { x: first, y: 19 }), [first, 12]), 'cell_bolt');
      expect(one.game.relicCollected).toBe(false);
      expect(one.game.floors[0]?.map.tiles[y - 15]?.[x]).toBe('wall');
      for (const second of [4, 9, 14].filter(/** 이미 푼 빗장은 다음 선택에서 뺀다. */ n => n !== first)) {
        const two = useDevice(clearPath(one, [first, 16], [second, 16], [second, 12]), 'cell_bolt');
        expect(two.game.floors[0]?.map.tiles[y - 15]?.[x]).toBe('floor');
        const exit = clearPath(two, [second, 6], [9, 6], [9, 2]);
        expect(interact(exit, 'use_exit').game.status).toBe('victory');
      }
    }
  });

/** 가운데 빗장 복원과 재사용 거부를 확인하고 서쪽을 연 뒤 다음 전장으로 내려간다. */
function escapePrison(start: ExperimentalClockState) {
  const center = useDevice(walk(start, { x: 9, y: 12 }), 'cell_bolt');
  const saved = restore(center);
  expect(observeExperimentalClock(saved, pack).observation.switches).toBe(1);
  expect(replayClock(saved, [{ command: 'submit', at: saved.timeMs,
    intent: { kind: 'field', action: { type: 'interact', choiceId: 'cell_bolt' } } }], pack).ok).toBe(false);
  const corner = walk(walk(saved, { x: 9, y: 16 }), { x: 4, y: 16 });
  const west = useDevice(walk(corner, { x: 4, y: 12 }), 'cell_bolt');
  const door = walk(walk(walk(west, { x: 4, y: 6 }), { x: 9, y: 6 }), { x: 9, y: 2 });
  return restore(interact(door, 'descend'));
}

it.each(['field-1', 'field-2'])('%s 광산의 손잡이는 북문만, 결정은 걸어서 왕복할 지름길도 연다',
  /** 광산 장치별 북문 개방과 추가 지름길의 왕복 가능성을 확인한다. */
  seed => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_05', 'orc'), pack);
    const { x, y } = start.game.player.pos;
    for (const blast of [false, true]) {
      const lane = blast ? 9 : 4;
      const ready = clearPath(walk(start, { x: lane, y: 19 }), [lane, 12]);
      const open = restore(useDevice(ready, blast ? 'mine_crystal' : 'mine_winch'));
      expect(open.game.floors[0]?.map.tiles[y - 11]?.[x - 3]).toBe(blast ? 'floor' : 'wall');
      const road = blast ? clearPath(open, [9, 8], [4, 8], [9, 8]) : open;
      const exit = clearPath(road, [lane, 5], [9, 5], [9, 2]);
      expect(interact(exit, 'use_exit').game.status).toBe('victory');
    }
  });

/** 결정 또는 손잡이를 조작해 해당 길로 광산을 벗어난 뒤 다음 전장을 복원한다. */
function crossMine(start: ExperimentalClockState, crystal: boolean) {
  const x = crystal ? 9 : 4;
  const lever = walk(walk(start, { x, y: 19 }), { x, y: 12 });
  const open = useDevice(lever, crystal ? 'mine_crystal' : 'mine_winch');
  const toward = walk(open, { x, y: 5 }, true);
  const middle = x === 9 ? toward : walk(toward, { x: 9, y: 5 });
  const exit = walk(middle, { x: 9, y: 2 });
  return restore(interact(exit, 'descend'));
}

it.each(['field-1', 'field-2'])('%s의 일곱 문은 중앙 봉인을 먼저 풀고 곁방 왕복 후 북문으로 탈출한다',
  /** 봉인을 얻고 곁방과 북문을 오가며 보급과 탈출을 확인한다. */
  seed => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_06', 'orc'), pack);
    const { x, y } = start.game.player.pos;
    const center = walk(start, { x: 9, y: 11 });
    expect(center.game.floors[0]?.map.tiles[y - 15]?.[x]).toBe('wall');
    const open = restore(interact(center, 'pickup'));
    expect(open.game.floors[0]?.map.tiles[y - 15]?.[x]).toBe('floor');
    for (const side of [-3, 3]) {
      expect(center.game.floors[0]?.map.tiles[y]?.[x + side]).toBe('wall');
      expect(open.game.floors[0]?.map.tiles[y]?.[x + side]).toBe('floor');
    }
    const door = clearPath(open, [9, 15], [4, 15], [9, 15], [9, 2]);
    expect(door.publicEvents.some(
      /** 곁방 보급을 주운 사건을 식별한다. */
      event => event.type === 'item_picked_up' && event.itemId === 'doors-supply')).toBe(true);
    expect(interact(door, 'use_exit').game.status).toBe('victory');
  });

/** 첫 강화와 중정 통과 후 경로에 따라 감옥을 거쳐 시장 봉인을 가지고 돌아온다. */
function throughMarket(hero: string, scenario: string) {
  const start = startAdventure(createNewRun('route-1', pack, undefined, scenario, hero), pack);
  const west = walk(walk(start, { x: 5, y: 20 }), { x: 5, y: 13 });
  const bend = walk(walk(west, { x: 4, y: 13 }), { x: 4, y: 7 });
  const gate = walk(interact(walk(bend, { x: 9, y: 7 }), 'pickup'), { x: 9, y: 2 });
  const court = restore(interact(restore(gate), 'descend'));
  expect(court.game).toMatchObject({ currentFloor: 2, relicCollected: false, player: { level: 2 } });
  expect(observeExperimentalClock(court, pack).observation.player.experience).toMatchObject({ earned: 0, required: 60 });
  const skillId = court.game.player.pendingSkillChoices?.[0]?.choices[0];
  if (!skillId) throw new Error('첫 전장 강화 누락');
  const at = court.timeMs;
  const trained = play(court, [{ at, command: 'pause' }, { at, command: 'manage', action: { type: 'learn_skill', skillId } },
    { at, command: 'resume' }]);
  const east = walk(walk(trained, { x: 12, y: 22 }), { x: 22, y: 22 });
  const bell = walk(walk(east, { x: 22, y: 4 }), { x: 18, y: 4 });
  const north = walk(walk(interact(bell, 'pickup'), { x: 18, y: 2 }), { x: 12, y: 2 });
  const next = restore(interact(north, 'descend'));
  const market = scenario === 'stroll_route' ? next : escapePrison(next);
  expect(market.game).toMatchObject({ currentFloor: scenario === 'stroll_route' ? 3 : 4, relicCollected: false, player: { level: 2 } });
  expect(market.game.player.learnedSkills).toContain(skillId);
  expect(market.timeMs).toBeGreaterThan(at);
  expect(replayClock(market, [{ command: 'submit', at: market.timeMs, intent: { kind: 'use_exit' } }], pack).ok).toBe(false);
  const alley = walk(walk(market, { x: 4, y: 20 }), { x: 4, y: 3 });
  const seal = interact(walk(alley, { x: 9, y: 3 }), 'pickup');
  const back = walk(walk(seal, { x: 4, y: 3 }), { x: 4, y: 20 });
  return walk(back, { x: 9, y: 20 });
}

it.each(['goblin_archer', 'orc', 'fire_elemental'])('%s의 세 전장 원정과 전반부에서 성장과 목표를 분리한다',
  /** 짧은 원정은 시장에서 끝내고 전반부는 광산 두 경로를 거쳐 완주한다. */
  hero => {
    expect(interact(throughMarket(hero, 'stroll_route'), 'use_exit').game.status).toBe('victory');
    const mine = interact(throughMarket(hero, 'stroll_depths'), 'descend');
    for (const crystal of [false, true]) {
      const doors = crossMine(mine, crystal);
      const seal = interact(walk(doors, { x: 9, y: 11 }), 'pickup');
      const exit = walk(seal, { x: 9, y: 2 });
      expect(interact(exit, 'use_exit').game.status).toBe('victory');
    }
  });

/** 수호자 전투 후 관문이 열렸는지 확인하고 공격을 놓은 뒤 북쪽 지정 행까지 이동한다. */
function fightNorth(state: ExperimentalClockState, y: number) {
  const { state: next } = challenge(state, pack);
  expect(next.game.status).toBe('playing');
  expect(observeExperimentalClock(next, pack).observation.gateSealed).toBe(false);
  const at = next.timeMs;
  const stopped = play(next, [
    { command: 'primary', at, down: false }, { command: 'steer', at, yaw: null },
    { command: 'advance', at: Math.max(at, next.playerReadyAt) },
  ]);
  const current = observeExperimentalClock(stopped, pack).observation.position;
  return walk(walk(stopped, { x: 9, y: current.y - state.game.player.pos.y + 19 }), { x: 9, y });
}

it.each([
  ['practice_07', 'shrine', 'armor'], ['practice_08', 'gallery', 'weapon'],
] as const)('%s에서 수호자 처치 후 외곽에 다녀와도 중간보스는 북문을 막지 않는다',
  /** 외곽 전리품을 들고 돌아와 중간보스가 남아도 수호자 처치로 탈출할 수 있어야 한다. */
  (id, course, gear) => {
    const start = startAdventure(createNewRun('field-1', pack, undefined, id, 'orc'), pack);
    const field = start.game.floors[0];
    const prize = field?.groundItems.find(
      /** 전장별 지정 종류의 희귀 장비를 찾는다. */
      e => e.item.kind === gear && e.item.rarity === 'rare');
    if (!field || !prize) throw new Error('선택 장비 누락');
    const cleared = fightNorth(start, 2);
    const back = walk(cleared, { x: 9, y: 19 });
    const plan = raidInputs(back.timeMs, field.map.startPos, prize.pos, course);
    const equipped = restore(play(back, plan.inputs));
    const view = observeExperimentalClock(equipped, pack).observation;
    expect(view[gear]?.id).toBe(prize.item.id);
    expect(view.gateSealed).toBe(false);
    const guards = equipped.game.floors[0]?.enemies;
    expect(guards?.some(/** 북문을 막던 수호자가 남았는지 검사한다. */ e => e.id === field.gateBossId)).toBe(false);
    expect(guards?.some(
      /** 수호자와 별개인 중갑 부대 보스를 식별한다. */
      e => e.company?.band === course + '-armor' && e.tier === 'boss')).toBe(true);
    expect(interact(walk(equipped, { x: 9, y: 2 }), 'use_exit').game.status).toBe('victory');
  });

it.each(['field-1', 'field-2'])('%s 요새에서 양쪽 잠금장치를 어느 순서로 풀어도 계단을 걸어서 빠져나간다',
  /** 두 잠금장치의 조작 순서를 바꿔도 요새 계단으로 빠져나갈 수 있어야 한다. */
  seed => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_09', 'orc'), pack);
    const { x, y } = start.game.player.pos;
    for (const [first, second] of [[4, 14], [14, 4]] as const) {
      const one = restore(useDevice(clearPath(start, [first, 19], [first, 11]), 'fort_lock'));
      expect(one.game.floors[0]?.map.tiles[y - 2]?.[x]).toBe('wall');
      const two = restore(useDevice(clearPath(one, [second, 11]), 'fort_lock'));
      const map = two.game.floors[0]?.map;
      expect(map?.tiles[y - 2]?.[x]).toBe('stairs_exit');
      expect(map?.ground?.[y - 2]?.[x]?.level).toBe(1.5);
      const foot = clearPath(two, [second, 12], [9, 12]);
      // 지붕 정찰병이 한 줄짜리 계단을 추격하므로 내려갈 때도 기본 공격을 유지한다.
      const gate = clearPath(foot, [9, 17], [9, 11], [9, 17]);
      expect(interact(gate, 'use_exit').game.status).toBe('victory');
    }
  });

it.each(['field-1', 'field-2'])('%s 심장에서 외곽 보급 후 수호자를 처치해도 마력원 없이는 나갈 수 없다',
  /** 외곽 보급과 수호자 처치만으로는 심장의 출구가 열리지 않아야 한다. */
  seed => {
    const start = startAdventure(createNewRun(seed, pack, undefined, 'practice_10', 'goblin_archer'), pack);
    const field = start.game.floors[0];
    const prize = field?.groundItems.find(
      /** 심장 외곽에서 얻을 희귀 무기를 고른다. */
      e => e.item.kind === 'weapon' && e.item.rarity === 'rare');
    if (!field || !prize) throw new Error('심장 보급 누락');
    const plan = raidInputs(0, field.map.startPos, prize.pos, 'heart');
    const armed = restore(play(start, plan.inputs));
    expect(observeExperimentalClock(armed, pack).observation.weapon?.id).toBe(prize.item.id);
    const source = fightNorth(armed, 4);
    const home = walk(source, { x: 9, y: 19 });
    const exit = { command: 'submit', intent: { kind: 'use_exit' } } as const;
    expect(replayClock(home, [{ ...exit, at: home.timeMs }], pack).ok).toBe(false);
    const collected = restore(interact(walk(home, { x: 9, y: 4 }), 'pickup'));
    expect(collected.game.floors[0]?.enemies.some(/** 최종 전장에 보스 등급 적이 남았는지 본다. */ e => e.tier === 'boss')).toBe(true);
    expect(interact(walk(collected, { x: 9, y: 19 }), 'use_exit').game.status).toBe('victory');
  });

it.each(['goblin_archer', 'orc', 'fire_elemental'])('%s의 마력원 회수는 마지막 출구 통과 전까지 승리가 아니다',
  /** 세 영웅으로 원정을 이어서 마력원 획득과 마지막 출구의 승리를 구분한다. */
  hero => {
    const mine = interact(throughMarket(hero, 'hell_stroll'), 'descend');
    const doors = crossMine(mine, false);
    const seal = interact(walk(doors, { x: 9, y: 11 }), 'pickup');
    const shrine = interact(walk(seal, { x: 9, y: 2 }), 'descend');
    const gallery = interact(fightNorth(shrine, 2), 'descend');
    const fort = interact(fightNorth(gallery, 2), 'descend');
    const middle = walk(fort, { x: 4, y: 19 });
    const west = useDevice(walk(middle, { x: 4, y: 11 }), 'fort_lock');
    const east = useDevice(walk(west, { x: 14, y: 11 }), 'fort_lock');
    for (const x of [fort.game.player.pos.x - 3, fort.game.player.pos.x + 3]) {
      const y = fort.game.player.pos.y - 7;
      expect(west.game.floors[8]?.map.tiles[y]?.[x]).toBe('wall');
      expect(east.game.floors[8]?.map.tiles[y]?.[x]).toBe('floor');
    }
    const escape = walk(east, { x: 14, y: 12 });
    const door = walk(walk(escape, { x: 9, y: 12 }), { x: 9, y: 17 });
    const heart = restore(interact(door, 'descend'));
    expect(heart.game).toMatchObject({ currentFloor: 10, relicCollected: false });
    expect(observeExperimentalClock(heart, pack).observation.gateSealed).toBe(true);
    const source = restore(fightNorth(heart, 4));
    expect(source.game).toMatchObject({ status: 'playing', relicCollected: false });
    const collected = restore(interact(source, 'pickup'));
    expect(collected.game).toMatchObject({ status: 'playing', relicCollected: true });
    // 체력만 낮춘 진단. 실제 동쪽 화염에 닿는 순간 두 경우 모두 원정이 끝난다.
    for (const state of [source, collected]) {
      const wounded = { ...state, game: { ...state.game, player: { ...state.game.player, hp: 1 } } };
      const outside = walk(wounded, { x: 9, y: 10 });
      const toward = play(outside, [{ command: 'steer', at: outside.timeMs, yaw: Math.PI / 2 }]);
      const failure = advanceExperimentalClock(toward, outside.timeMs + 900, pack);
      if (!failure.ok) throw new Error(failure.reason);
      expect(failure.state.game.status).toBe('defeat');
      expect(decodeAdventure(encodeAdventure(failure.state), pack)).toBeUndefined();
    }
    expect(interact(walk(collected, { x: 9, y: 19 }), 'use_exit').game.status).toBe('victory');
  });

it.each(['goblin_archer', 'orc', 'fire_elemental'])('%s의 전장 연습은 전편 진행 없이 독립된 장비로 시작한다',
  /** 전장별 연습에서 독립적으로 지급한 장비와 관찰 이름을 확인한다. */
  hero => {
    const initial = enter(hero).game.player;
    for (let stage = 1; stage <= 10; stage++) {
      const id = 'practice_' + String(stage).padStart(2, '0');
      const state = restore(startAdventure(createNewRun('practice-1', pack, undefined, id, hero), pack));
      expect(state.game).toMatchObject({ currentFloor: 1, totalFloors: 1, scenarioId: id, relicCollected: false,
        player: { level: 1, xp: 0, skills: initial.skills, equippedWeapon: { defId: initial.equippedWeapon?.defId } } });
      const view = observeExperimentalClock(state, pack).observation;
      expect(view.position).toEqual(state.game.floors[0]?.map.startPos);
      expect(view.scenarioName).toContain('연습');
    }
  });

it('새 중정은 동쪽 계단 안쪽에서도 종탑까지 걸어가며 규칙 21은 옛 단차를 보존한다',
  /** 규칙 21과 현재 저장을 복원해 계단 안쪽의 북상 거리를 대조한다. */
  () => {
    const game = createNewRun('court-1', pack, undefined, 'bell_court', 'orc');
    const old = startAdventure(game, pack, 21);
    const current = startAdventure(game, pack);
    /** 동쪽 계단 안쪽에서 같은 방향으로 5400ms 이동한다. */
    const climb = (state: ExperimentalClockState) => {
      const plaza = walk(state, { x: 12, y: 22 });
      const east = walk(plaza, { x: 16, y: 22 });
      return play(east, [{ command: 'steer', at: east.timeMs, yaw: 0 },
        { command: 'advance', at: east.timeMs + 5400 }]);
    };
    expect(climb(restore(old)).game.player.pos).toEqual({ x: 16, y: 12 });
    expect(climb(restore(current)).game.player.pos).toEqual({ x: 16, y: 4 });
  });
