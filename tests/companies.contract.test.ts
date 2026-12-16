import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { replayClock } from '../src/application/clockReplay.ts';

const pack = getNodeContentPack();

it.each([
  ['orc', 3700, { kind: 'aim', attack: 'melee', yaw: 0 }],
  ['goblin_archer', 3900, { kind: 'aim', attack: 'skill', skillId: 'piercing_shot', yaw: 0, pitch: .16 }],
  ['fire_elemental', 3500, { kind: 'cast', skillId: 'flame_nova', target: { x: 17.6, y: 16 } }],
] as const)('%s는 동쪽 계단에서 한 번의 판정으로 여러 적을 맞힌다', (hero, at, intent) => {
  const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', hero), pack);
  const entry = initial.game.player.pos;
  const action = intent.kind === 'cast' ? { ...intent, target: { x: entry.x + 5.6, y: entry.y - 8 } } : intent;
  const result = replayClock(initial, [
    { at: 0, command: 'steer', yaw: 0 },
    { at: 600, command: 'steer', yaw: Math.PI / 2 },
    { at: 2400, command: 'steer', yaw: 0 },
    { at, command: 'steer', yaw: null },
    { at, command: 'submit', intent: action },
    { at: at + 400, command: 'advance' },
  ], pack);
  if (!result.ok) throw new Error(result.reason);
  const contacts = result.state.publicEvents.flatMap(event =>
    event.type === 'attacked' && event.attackerId === 'player' ? [event.targetId] : []);
  expect(new Set(contacts).size).toBeGreaterThanOrEqual(2);
  expect(result.state.combat?.filter(row => row.attack)).toHaveLength(1);
});

it('구 중정에서 저장한 경로는 두 수비대만 만나고 새 남문에서는 쉬어 갈 수 있다', () => {
  const game = createNewRun('court-2', pack, undefined, 'practice_02', 'orc');
  expect(startAdventure(game, pack, 22).game.floors[0]?.enemies).toHaveLength(2);
  expect(startAdventure(game, pack, 23).game.floors[0]?.enemies).toHaveLength(7);
  const start = startAdventure(game, pack);
  const waited = replayClock(start, [{ at: 6000, command: 'advance' }], pack);
  if (!waited.ok) throw new Error(waited.reason);
  expect(waited.state.game.player.hp).toBe(start.game.player.hp);
  expect(startAdventure(game, pack, 29).game.floors[0]?.enemies).toHaveLength(9);
  expect(waited.state.game.floors[0]?.enemies).toHaveLength(start.enemies.length);
  expect(start.enemies.length).toBeGreaterThanOrEqual(36);
});
