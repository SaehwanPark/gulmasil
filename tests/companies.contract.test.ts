import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { replayClock } from '../src/application/clockReplay.ts';

const pack = getNodeContentPack();

it.each([
  ['warrior', 3700, { kind: 'aim', attack: 'melee', yaw: 0 }],
  ['ranger', 3900, { kind: 'aim', attack: 'skill', skillId: 'piercing_shot', yaw: 0, pitch: .16 }],
  ['pyromancer', 3500, { kind: 'cast', skillId: 'flame_nova', target: { x: 17.6, y: 16 } }],
  ['rogue', 3500, { kind: 'cast', skillId: 'acid_flask', target: { x: 17.6, y: 16 } }],
  ['orc', 3700, { kind: 'aim', attack: 'melee', yaw: 0 }],
  ['goblin_archer', 3900, { kind: 'aim', attack: 'skill', skillId: 'piercing_shot', yaw: 0, pitch: .16 }],
  ['fire_elemental', 3500, { kind: 'cast', skillId: 'flame_nova', target: { x: 17.6, y: 16 } }],
] as const)('%s는 동쪽 계단에서 한 번의 판정으로 여러 적을 맞힌다',
  /** 한 번의 동쪽 계단 공격으로 서로 다른 적 둘 이상에게 닿는지 확인한다. */
  (hero, at, intent) => {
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
    const contacts = result.state.publicEvents.flatMap(/** 플레이어가 타격한 대상 ID만 한데 모은다. */ event =>
      event.type === 'attacked' && event.attackerId === 'player' ? [event.targetId] : []);
    expect(new Set(contacts).size).toBeGreaterThanOrEqual(2);
    expect(result.state.combat?.filter(/** 전투 기록에서 공격이 있었던 항목만 센다. */ row => row.attack)).toHaveLength(1);
  });

it('구 중정에서 저장한 경로는 두 수비대만 만나고 새 남문에서는 쉬어 갈 수 있다',
  /** 규칙별 수비대 규모와 현재 남문에서 6초 동안의 대기 안전을 확인한다. */
  () => {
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

it('성기사의 일격은 적중할 때만 회복하며 빗나감과 재사용 대기로 회복을 반복할 수 없다',
  /** 같은 중정에서 부상 후 방향만 달리한 두 일격의 자원과 체력을 비교한다. */
  () => {
    const initial = startAdventure(createNewRun('court-1', pack, undefined, 'practice_02', 'paladin'), pack);
    const approach = replayClock(initial, [
      { at: 0, command: 'steer', yaw: 0 },
      { at: 600, command: 'steer', yaw: Math.PI / 2 },
      { at: 2400, command: 'steer', yaw: 0 },
      { at: 6000, command: 'steer', yaw: null },
    ], pack);
    if (!approach.ok) throw new Error(approach.reason);
    const wounded = approach.state;
    const before = wounded.game.player;
    /** 적을 향하거나 등진 채 일격을 한 번 시도한다. */
    function strike(yaw: number) {
      const result = replayClock(wounded, [
        { at: 6000, command: 'submit', intent: { kind: 'aim', attack: 'skill', skillId: 'holy_smite', yaw } },
        { at: 6600, command: 'advance' },
      ], pack);
      if (!result.ok) throw new Error(result.reason);
      return result.state;
    }
    const hit = strike(0);
    expect(hit.game.player.hp).toBeGreaterThan(before.hp);
    expect(hit.game.player.hp).toBeLessThanOrEqual(before.maxHp);
    expect(hit.game.player.mana).toBeLessThan(before.mana);
    expect(hit.cooldownTicks.length).toBeGreaterThan(0);
    expect(strike(Math.PI).game.player.hp).toBeLessThanOrEqual(before.hp);
  });
