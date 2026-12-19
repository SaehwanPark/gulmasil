import { expect, it } from 'vitest';
import { encodeAdventure, decodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { clearPath } from '../src/application/direct.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { webbed } from '../src/application/web.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';

const pack = getNodeContentPack();
const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;
const steer = (at: number, yaw: number | null) => ({ command: 'steer' as const, at, yaw });
const advance = (at: number) => ({ command: 'advance' as const, at });
const strike = (at: number, yaw: number, pitch = -.2) => [
  { at, command: 'look', yaw, pitch }, { at, command: 'primary', down: true }, { at, command: 'primary', down: false },
] as const;
const burst = (at: number, x: number, y: number) => ({ at, command: 'submit',
  intent: { kind: 'cast', skillId: 'flame_nova', target: { x, y } } } as const);

/** 각 전장에서 조작을 시작한 시점 기준으로 실제 명령을 실행한다. */
function play(start: ExperimentalClockState, ...commands: Parameters<typeof replayClock>[1]) {
  const result = replayClock(start, commands.map(c => ({ ...c, at: start.timeMs + c.at })), pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function hits(start: ExperimentalClockState, end: ExperimentalClockState) {
  return end.publicEvents.slice(start.publicEvents.length).flatMap(e =>
    e.type === 'attacked' ? [[e.targetName, e.damage]] : []);
}

/** 공개 관찰 정책의 1층 입력만 잘라 계단 효과가 일어난 순간부터 직접 조작한다. */
function crypt(hero: string) {
  const scenario = 'deep_campaign', seed = 'audit-0';
  const { inputs } = simulateAdventure({ scenario, seed, hero, rules: 44, policy: 'defensive', delay: 0 }, pack, 220);
  const i = inputs.findIndex(c => c.command === 'submit' && c.intent.kind === 'descend');
  const entry = inputs[i];
  if (!entry) throw new Error('2층 계단 미도달');
  return play(startAdventure(createNewRun(seed, pack, undefined, scenario, hero), pack, 44),
    ...inputs.slice(0, i + 1), advance(entry.at + 100));
}

it('1화 계단에서 전사는 사선을 끊고 야생견을, 사냥꾼은 궁수를 먼저 처치한다', () => {
  const warrior = crypt('warrior');
  const draw = play(warrior, advance(900));
  const bow = view(draw).visibleEnemies.find(e => e.warning?.ranged);
  if (!bow) throw new Error('사격 예고 누락');
  expect(bow.warning?.danger).toBe(true);
  expect(bow.warning?.impactAt).toBeGreaterThan(warrior.playerReadyAt + 600);
  const cover = play(draw, steer(0, -Math.PI / 2), steer(550, null));
  expect(clearPath(view(cover).tiles, view(cover).position, bow.pos)).toBe(false);
  expect(hits(warrior, play(cover, ...strike(350, 0, -.45), advance(1200)))).toEqual([['야생견', 10]]);
  const ranger = crypt('ranger');
  expect(hits(ranger, play(ranger, ...strike(500, Math.PI, 0), advance(1700)))).toEqual([['고블린 궁수', 11]]);
});

it.each(['warrior', 'pyromancer'])('중정에서 %s가 거미줄과 2연타를 피하고 두 적 사이의 공간을 쓴다', hero => {
  const court = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', hero), pack);
  const pending = play(court, steer(0, 0), steer(3000, null), advance(3400));
  expect(view(pending).visibleTelegraphs.map(t => t.earliestImpactAt).sort()).toEqual([3850, 4610]);
  const raw = encodeAdventure(pending);
  expect(decodeAdventure(raw.replace('"rules":' + pending.rules, '"rules":43'), pack)).toBeUndefined();
  const saved = decodeAdventure(raw, pack);
  if (!saved) throw new Error('중정 복원 실패');
  const spell = hero === 'pyromancer';
  const commands = [steer(0, Math.PI / 2), ...(spell ? [burst(210, 48, 48.5)] : []), steer(450, null),
    ...(spell ? [] : strike(2000, -Math.PI / 2)), advance(2520)];
  const end = play(saved.state, { at: 0, command: 'resume' }, ...commands);
  expect(end.enemies).toEqual(play(pending, ...commands).enemies);
  expect(webbed(end, view(end).position)).toBe(false);
  expect(hits(court, end)).toEqual(spell ? [['실거미', 9], ['날개 가고일', 9]] : [['날개 가고일', 11]]);
});

it.each([59, 60] as const)('규칙 %i 고개 서쪽에서 돌진과 독침을 피해 저공의 벌을 맞힌다', rules => {
  for (const hero of ['warrior', 'pyromancer']) {
    const hub = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', hero), pack, rules);
    const pass = play(hub, { at: 0, command: 'submit', intent: { kind: 'portal', action: {
      type: 'travel_portal', portalId: 'sc_hub-portal-2-sc_storm_1',
    } } }, advance(300));
    const approach = play(pass, steer(0, -Math.PI / 2), steer(2700, 0), steer(3700, null), advance(rules === 59 ? 4050 : 4700));
    const times = view(approach).visibleEnemies.flatMap(e => e.warning ? [e.warning.impactAt - pass.timeMs] : []);
    expect(times.sort()).toEqual(rules === 59 ? [4470, 4920] : [4720, 5490]);
    const clear = play(approach, steer(0, Math.PI), steer(380, null), advance(1030));
    expect(view(clear).visibleEnemies.find(e => e.form === 'wasp')).toMatchObject({ lift: .22, recovering: true });
    const magic = hero === 'pyromancer';
    // 감지가 늦어지면 철갑충이 (4,20)에서 멎는다. 새로 보이는 두 몸통의 중간을 겨눈다.
    const center = rules === 59 ? burst(270, 6, 21.5) : burst(270, 5, 20.5);
    const end = play(clear, ...(magic ? [center] : strike(90, 0)), advance(1120));
    expect(hits(pass, end)).toEqual(magic ? [['독침벌', 9], ['철갑충', 10]] : [['독침벌', 8]]);
  }
});

it('좁은 방은 두 적을 강제로 놓지 않고 전편의 혼합전은 연습과 같은 자리를 쓴다', () => {
  const source = createNewRun('mix-0', pack, undefined, 'deep_campaign', 'warrior');
  const narrow = startAdventure(source, pack, 60);
  expect(narrow.game.floors[1]?.enemies.some(e => e.form)).toBe(false);
  const wide = startAdventure(source, pack).game.floors[1];
  if (!wide) throw new Error('납골당 회랑 누락');
  const entry = wide.map.startPos;
  const pair = wide.enemies.filter(e => Math.hypot(e.pos.x - entry.x, e.pos.y - entry.y) <= 6);
  expect(pair.map(e => e.kind).sort()).toEqual(['goblin_archer', 'wild_hound']);
  const game = (id: string) => createNewRun('court-1', pack, undefined, id, 'warrior');
  const full = startAdventure(game('hell_stroll'), pack).game;
  for (const [id, depth] of [['practice_02', 2], ['practice_08', 8]] as const) {
    const previous = getCurrentFloorState(startAdventure(game(id), pack, 43).game);
    const now = getCurrentFloorState(startAdventure(game(id), pack).game);
    const pair = now.enemies.filter(e => e.form);
    expect(pair).toHaveLength(2);
    expect(pair).toEqual(full.floors[depth - 1]?.enemies.filter(e => e.form));
    expect(now.enemies.map(e => e.id)).toEqual(previous.enemies.map(e => e.id));
    expect(now.groundItems).toEqual(previous.groundItems);
    expect(now.gateBossId).toEqual(previous.gateBossId);
  }
});

it('포자 동굴에서 낮은 턱을 뛰어넘거나 옆 굴로 걸어 같은 공동까지 간다', () => {
  const trial = { scenario: 'deep_campaign', hero: 'warrior', seed: 'audit-0', rules: 62, policy: 'defensive', delay: 0 } as const;
  const { inputs } = simulateAdventure(trial, pack, 800);
  const down = inputs.filter(c => c.command === 'submit' && c.intent.kind === 'descend')[3];
  if (!down) throw new Error('파수꾼 봉인을 풀지 못함');
  const base = startAdventure(createNewRun(trial.seed, pack, undefined, trial.scenario, trial.hero), pack, trial.rules);
  const arrival = play(base, ...inputs.slice(0, inputs.indexOf(down) + 1), advance(down.at + 100));
  const save = decodeAdventure(encodeAdventure(arrival), pack);
  if (!save) throw new Error('5층 계단 복원 실패');
  const entry = play(save.state, { at: 0, command: 'resume' }, advance(400));
  expect(entry.game.currentFloor).toBe(5);
  expect(entry.game.eventLog.filter(e => e.type === 'boss_reward_claimed')).toHaveLength(1);
  const approach = play(entry, steer(0, 0), advance(2700));
  const stopped = play(approach, advance(900));
  const jump = play(approach, { command: 'jump', at: 0, down: true }, { command: 'jump', at: 0, down: false }, advance(2700));
  const walk = play(entry, steer(0, 0), steer(1800, Math.PI / 2), steer(4200, 0), steer(7800, -Math.PI / 2), advance(10200));
  expect(stopped.game.player.pos.y).toBeGreaterThan(jump.game.player.pos.y);
  expect(jump.game.player.pos).toEqual(walk.game.player.pos);
  expect(jump.timeMs).toBeLessThan(walk.timeMs);
  expect(walk.game.player.hp).toBe(entry.game.player.hp);
  expect(jump.game.player.hp).toBeLessThan(entry.game.player.hp);
});

it('6층 계단 양쪽에서 슬라임과 포자 야수가 번갈아 보일 때도 공개 경로로 공동을 벗어난다', () => {
  const { metrics } = simulateAdventure({ scenario: 'deep_campaign', hero: 'warrior', seed: 'sites-8',
    rules: 62, policy: 'defensive', delay: 0 }, pack, 1500);
  expect(metrics.floor).toBeGreaterThan(6);
});
