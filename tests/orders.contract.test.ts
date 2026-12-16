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
  const { game } = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'goblin_archer'), pack);
  const floor = game.floors[0];
  if (!floor) throw new Error('중정 누락');
  const enemies = units.map(([rank, x, y, hp]) => ({
    ...sentry(pack, rank, { x, y }, rank, 'test'), ...(hp !== undefined && { hp }),
  }));
  const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) => cover && y === 22 && x === 12 ? 'wall' : tile));
  return createExperimentalClock({ ...game, floors: [{ ...floor, map: { ...floor.map, tiles }, enemies }] });
}

function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const advance = (at: number) => ({ at, command: 'advance' } as const);
function resume(state: ExperimentalClockState) {
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('부대 복원 실패');
  return play(saved.state, { at: state.timeMs, command: 'resume' });
}

it.each([
  ['shield', 23, 1400, Math.PI],
  ['bow', 20, 1960, Math.PI / 2],
  ['hex', 20, 1800, 0],
] as const)('%s의 판정 직전까지 안전하며 준비 후 이동으로 피한다', (rank, y, impact, yaw) => {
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

it('집결·측면 준비·대장 처치 직후를 복원하고 발사된 화살만 남긴다', () => {
  const start = scene([['captain', 12, 21, 7], ['bow', 11, 21], ['scout', 13, 20]]);
  const ready = play(start, advance(1500));
  expect(play(resume(start), advance(1500)).game).toEqual(ready.game);
  const view = observeExperimentalClock(ready, pack).observation;
  const leader = view.visibleEnemies.find(e => e.rank === 'captain');
  if (!leader) throw new Error('대장 누락');
  expect(leader.order).toBe('측면 준비');
  expect(view.bolts).toHaveLength(1);
  const yaw = Math.atan2(leader.pos.x - view.position.x, view.position.y - leader.pos.y);
  const kill = (s: ExperimentalClockState) => play(s, { command: 'look', yaw, pitch: 0, at: 1500 },
    { command: 'primary', down: true, at: 1500 }, { command: 'primary', down: false, at: 1500 });
  const broken = kill(ready);
  expect(kill(resume(ready)).game).toEqual(broken.game);
  expect(observeExperimentalClock(broken, pack).observation.visibleEnemies.map(e => e.order))
    .toEqual(['지휘 상실', '지휘 상실']);
  const after = play(broken, advance(2700));
  expect(play(resume(broken), advance(2700)).publicEvents).toEqual(after.publicEvents);
  expect(after.game.player.hp).toBe(start.game.player.hp - 1);
  const intact = play(ready, advance(2700));
  expect(intact.game.player.hp).toBeLessThan(after.game.player.hp);
  const scout = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation.visibleEnemies.find(e => e.rank === 'scout')?.pos;
  expect(scout(intact)).not.toEqual(scout(after));
});

it('벽 뒤 부대가 공개 관찰과 공격 일정에 흔적을 남기지 않는다', () => {
  const view = (units: Unit[]) => observeExperimentalClock(play(scene(units), advance(2000)), pack);
  expect(view([['captain', 3, 12], ['scout', 3, 13]])).toEqual(view([]));
});
