import { expect, it } from 'vitest';
import { encodeAdventure, decodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure, observeExperimentalClock, setExperimentalPaused, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { webbed } from '../src/application/web.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';

const pack = getNodeContentPack();
const start = (scenario: string, hero = 'warrior') =>
  startAdventure(createNewRun('shell-0', pack, undefined, scenario, hero), pack);
const view = (s: ExperimentalClockState) => observeExperimentalClock(s, pack).observation;

function play(state: ExperimentalClockState, ...inputs: Parameters<typeof replayClock>[1]) {
  const next = replayClock(state, inputs, pack);
  if (!next.ok) throw new Error(next.reason);
  return next.state;
}
function restore(state: ExperimentalClockState) {
  const saved = decodeAdventure(encodeAdventure(state), pack);
  if (!saved) throw new Error('절지류 복원 실패');
  return setExperimentalPaused(saved.state, false);
}

it.each([63, 64] as const)('규칙 %i에서 예고한 바닥만 3.2초 동안 느려지고 중첩·복원에도 통과할 수 있다', rules => {
  const initial = startAdventure(createNewRun('shell-0', pack, undefined, 'golden_abyss'), pack, rules);
  const pos = rules === 63 ? { x: 29, y: 6 } : { x: 16, y: 40 };
  const pending = play(initial, { command: 'advance', at: 600 });
  expect(view(pending).visibleTelegraphs[0]).toMatchObject({ targetPos: pos, damage: 0, earliestImpactAt: 1550 });
  const stuck = play(restore(pending), { command: 'advance', at: 1550 });
  expect(view(stuck).webbed).toBe(true);
  expect(webbed(stuck, { x: pos.x + 1.25, y: pos.y })).toBe(true);
  expect(webbed(stuck, { x: pos.x + 1.251, y: pos.y })).toBe(false);
  const web = stuck.webs?.[0];
  if (!web) throw new Error('거미줄 누락');
  const walk = [
    { command: 'steer', at: 1550, yaw: Math.PI },
    { command: 'advance', at: 1850 },
  ] as const;
  const single = play(stuck, ...walk);
  expect(view(single).position.y).toBeCloseTo(pos.y + .6);
  expect(view(play(restore({ ...stuck, webs: [web, web] }), ...walk)).position).toEqual(view(single).position);
  const edge = play(restore(stuck), { command: 'advance', at: 4749 });
  expect(view(edge).webbed).toBe(true);
  expect(view(play(edge, { command: 'advance', at: 4750 })).webs).toBeUndefined();
  expect(view(play(single, { command: 'advance', at: 2350 })).webbed).toBe(false);
});

it.each([['warrior', 4, 7], ['ranger', 5, 8]] as const)('%s의 같은 기본 공격으로 갑각과 등 피해를 비교한다', (hero, front, rear) => {
  const initial = start('forgotten_kingdom', hero);
  const pending = play(initial, { command: 'advance', at: 1100 });
  expect(view(pending).visibleEnemies[0]?.warning).toMatchObject({ danger: true, impactAt: 1700 });
  for (const dodge of [false, true]) {
    const inputs = dodge ? [
      { command: 'steer', at: 1100, yaw: Math.PI / 2 }, { command: 'steer', at: 1400, yaw: null },
    ] as const : [];
    const mid = play(pending, ...inputs, { command: 'advance', at: 1800 });
    const ready = play(restore(mid), { command: 'advance', at: 2400 });
    expect(ready).toEqual(play(initial, ...inputs, { command: 'advance', at: 2400 }));
    const v = view(ready);
    expect(v.visibleEnemies[0]).toMatchObject({ form: 'beetle', facing: Math.PI, recovering: true });
    expect(v.player.hp === view(initial).player.hp).toBe(dodge);
    const hit = play(ready,
      { command: 'look', at: 2400, yaw: dodge ? -3 * Math.PI / 4 : 0, pitch: -.36 },
      { command: 'primary', at: 2450, down: true }, { command: 'primary', at: 2450, down: false },
      { command: 'advance', at: 3050 });
    expect(hit.publicEvents.at(-1)).toMatchObject({ type: 'attacked', attackerId: 'player', damage: dodge ? rear : front });
    expect(getCurrentFloorState(hit.game).groundItems).toEqual(getCurrentFloorState(initial.game).groundItems);
  }
});
