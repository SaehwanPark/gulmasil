import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { withAdventureProbe } from '../src/content/probe.ts';
import { createNewRun } from '../src/engine/step.ts';
import { sameCoord, type Coord } from '../src/engine/types.ts';

const pack = withAdventureProbe(getNodeContentPack());
function enter(hero: string, seed = 'court-1') {
  return startAdventure(createNewRun(seed, pack, undefined, 'bell_court', hero), pack);
}

function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const run = replayClock(state, inputs, pack);
  if (!run.ok) throw new Error(run.reason);
  return run.state;
}

/** 공개된 좌표를 60ms마다 확인하고 목적 칸 안쪽까지 전진한다. */
function walk(state: ExperimentalClockState, goal: Coord, attack = false) {
  const view = observeExperimentalClock(state, pack).observation;
  const yaw = Math.atan2(goal.x - view.player.pos.x, view.player.pos.y - goal.y);
  const at = state.timeMs;
  let next = play(state, [
    { command: 'look', yaw, pitch: attack ? Math.atan(.25) : 0, at },
    { command: 'steer', yaw, at },
    { command: 'primary', down: attack, at },
  ]);
  for (let i = 0; i < 130; i++) {
    const { position } = observeExperimentalClock(next, pack).observation;
    if (Math.abs(position.x - goal.x) <= .12 && Math.abs(position.y - goal.y) <= .12) {
      return play(next, [{ command: 'steer', yaw: null, at: next.timeMs }, { command: 'primary', down: false, at: next.timeMs }]);
    }
    next = play(next, [{ command: 'advance', at: next.timeMs + 60 }]);
  }
  throw new Error(`중정 이동 실패 ${JSON.stringify(next.position)} → ${JSON.stringify(goal)}`);
}

it.each(['warrior', 'ranger', 'pyromancer'])('%s는 두 지상로로 종탑을 왕복해도 성장하거나 장비를 바꾸지 않는다', hero => {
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

it('남쪽에서 보급·북문·종과 수비대를 볼 수 있고 첫 공격은 강제되지 않는다', () => {
  const guards = new Set<number>();
  for (let i = 1; i <= 12; i++) {
    const start = enter('ranger', 'court-' + i);
    const view = observeExperimentalClock(start, pack).observation;
    expect(view.court?.map(p => p.kind)).toEqual(['bell', 'gate', 'statue']);
    expect(view.outlines?.length).toBeGreaterThan(0);
    expect(view.loot.some(item => sameCoord(item.pos, { x: 13, y: 19 }))).toBe(true);
    const guard = view.outlines?.find(p => p.pos.x >= 19);
    if (!guard) throw new Error('고지 수비대 누락');
    guards.add(guard.pos.x);
    const wait = play(start, [{ command: 'advance', at: 4000 }]);
    expect(wait.game.player.hp).toBe(start.game.player.hp);
  }
  expect(guards.size).toBe(2);
});

it('배수로에 떨어져 북쪽 경사를 걸어 나오고 낮은 바닥에서도 저장이 된다', () => {
  const south = walk(enter('warrior'), { x: 12, y: 22 });
  const lower = walk(walk(south, { x: 10, y: 22 }), { x: 10, y: 16 });
  const restored = decodeAdventure(encodeAdventure(lower), pack);
  if (!restored) throw new Error('배수로 복원 실패');
  const top = walk(play(restored.state, [{ command: 'resume', at: lower.timeMs }]), { x: 10, y: 7 });
  expect(top.air).toBeUndefined();
  expect(top.game.player.pos).toEqual({ x: 10, y: 7 });
});

it('연속 도약을 직접 입력해 석상과 좌판에서 지붕 턱을 잡고 성벽까지 오른다', () => {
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

function interact(state: ExperimentalClockState, kind: 'pickup' | 'use_exit') {
  return play(state, [
    { command: 'submit', at: state.timeMs, intent: { kind } },
    { command: 'advance', at: state.timeMs + 100 },
  ]);
}

function restore(state: ExperimentalClockState) {
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('중정 복원 실패');
  return play(saved.state, [{ command: 'resume', at: state.timeMs }]);
}

it.each(['warrior', 'ranger', 'pyromancer', 'goblin_archer', 'orc', 'fire_elemental'])('%s는 종을 먼저 울리고 수비대가 남은 북문으로 탈출한다', hero => {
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
  expect(view.loot.some(item => sameCoord(item.pos, { x: 3, y: 3 }))).toBe(false);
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
] as const)('%s의 기본 공격만 유지해 동쪽 수비대를 지나며 마나를 소진하지 않는다', (hero, skill) => {
  const start = enter(hero);
  const view = observeExperimentalClock(start, pack).observation;
  expect(view.skills[0]?.id).toBe(skill);
  const east = walk(walk(start, { x: 12, y: 22 }), { x: 18, y: 22 });
  const top = walk(east, { x: 18, y: 4 }, true);
  expect(top.game.player.mana).toBe(start.game.player.mana);
  expect(top.game.floors[0]?.enemies.map(e => e.kind)).toEqual(['goblin']);
  expect(restore(top).game.classId).toBe(hero);
});
