import { describe, expect, it } from 'vitest';
import { currentClockRules, type ClockRules } from '../src/application/clockRules.ts';
import { createExperimentalClock } from '../src/application/experimentalClock.ts';
import { applyClassActionSynergy, rebalanceConstants } from '../src/application/rebalance.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Actor } from '../src/engine/types.ts';

const content = getNodeContentPack();

/** 직업 리밸런싱 검증용 기본 아레나를 생성한다. */
function makeArena(classId: string, rules: ClockRules = currentClockRules) {
  const base = createNewRun('rebalance-seed', content, undefined, 'deep_gauntlet', classId);
  const px = 5;
  const py = 5;
  const foe: Actor = {
    id: 'foe',
    kind: 'skeleton',
    name: '시험 해골',
    pos: { x: px, y: py - 1 },
    hp: 30,
    maxHp: 30,
    stamina: 0,
    maxStamina: 0,
    mana: 0,
    maxMana: 0,
    attack: 5,
    defense: 0,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 100,
    gold: 0,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
  };
  const tiles = getCurrentFloorState(base).map.tiles.map((row, y) =>
    row.map((t, x) => (x >= 2 && x <= 8 && y >= 2 && y <= 8 ? 'floor' : t)),
  );
  const visible = base.visible.map((row, y) => row.map((_, x) => x >= 2 && x <= 8 && y >= 2 && y <= 8));
  const game = {
    ...base,
    player: { ...base.player, pos: { x: px, y: py } },
    visible,
    floors: base.floors.map((f, idx) =>
      idx === 0 ? { ...f, enemies: [foe], explored: visible, map: { ...f.map, tiles } } : f),
  };
  return createExperimentalClock(game, rules);
}

/** 플레이어의 첫 유효 타격 사건을 시뮬레이션 결과로 덧붙인다. */
function withHit(state: ReturnType<typeof makeArena>, damage = 10, killed = false) {
  const hp = killed ? 0 : Math.max(0, 30 - damage);
  const events = [
    {
      type: 'attacked' as const,
      attackerId: state.game.player.id,
      attackerName: state.game.player.name,
      targetId: 'foe',
      targetName: '시험 해골',
      damage,
      targetHpAfter: hp,
    },
    ...(killed ? [{ type: 'actor_died' as const, actorId: 'foe', actorName: '시험 해골', byActorId: state.game.player.id }] : []),
  ];
  return {
    ...state,
    game: {
      ...state.game,
      eventLog: [...state.game.eventLog, ...events],
      floors: state.game.floors.map((f, idx) =>
        idx === 0 ? { ...f, enemies: f.enemies.map(e => e.id === 'foe' ? { ...e, hp } : e) } : f),
    },
    publicEvents: [...state.publicEvents, ...events],
  };
}

describe('검사 확장 6/6: 기존 5개 직업 액션 리밸런싱 및 호환성', () => {
  it('독살자(rogue)는 규칙 88 모험에서 STR 5 / DEX 9 / INT 4로 분리되고 구 규칙과 클래식은 보존된다', () => {
    const current = makeArena('rogue', currentClockRules);
    expect(current.game.player.stats).toEqual(rebalanceConstants.rogueStats);

    const legacy = makeArena('rogue', 87);
    expect(legacy.game.player.stats).toEqual({ str: 7, dex: 8, int: 3 });

    const classic = createNewRun('classic-rogue', content, undefined, 'crypt_relic', 'rogue');
    expect(classic.player.stats).toEqual({ str: 7, dex: 8, int: 3 });
  });

  it('독살자는 잠행 중 첫 기습 타격이 +25% 강화된다', () => {
    const before = { ...makeArena('rogue'), sneakHeld: true as const };
    const after = withHit(before, 12);
    const boosted = applyClassActionSynergy(before, after, undefined, 'melee');
    expect(getCurrentFloorState(boosted.game).enemies[0]?.hp).toBe(30 - 15);
  });

  it('사냥꾼은 이동 직후(600ms 이내) 사격 시 정밀 보너스 +15%를 얻는다', () => {
    const moved = { ...makeArena('ranger'), timeMs: 400, lastMovedAt: 100 };
    const after = withHit(moved, 10);
    const boosted = applyClassActionSynergy(moved, after, undefined, 'shoot');
    expect(getCurrentFloorState(boosted.game).enemies[0]?.hp).toBe(30 - 12);

    const still = { ...makeArena('ranger'), timeMs: 1200, lastMovedAt: 100 };
    const notBoosted = applyClassActionSynergy(still, withHit(still, 10), undefined, 'shoot');
    expect(getCurrentFloorState(notBoosted.game).enemies[0]?.hp).toBe(30 - 10);
  });

  it('화염 술사는 주문 적중 시 MP +1, 처치 시 MP +2 환급 및 비전 방벽 열파 밀침을 적용한다', () => {
    const base = makeArena('pyromancer');
    const lowMana = { ...base, game: { ...base.game, player: { ...base.game.player, mana: 3 } } };
    const firebolt = content.skills.get('firebolt');
    const barrier = content.skills.get('arcane_barrier');

    const hitRes = applyClassActionSynergy(lowMana, withHit(lowMana, 8, false), firebolt, 'skill');
    expect(hitRes.game.player.mana).toBe(4);

    const killRes = applyClassActionSynergy(lowMana, withHit(lowMana, 30, true), firebolt, 'skill');
    expect(killRes.game.player.mana).toBe(5);

    const pushed = applyClassActionSynergy(base, base, barrier, 'skill', () => true);
    expect(getCurrentFloorState(pushed.game).enemies[0]?.pos).not.toEqual({ x: 5, y: 4 });
  });

  it('성기사는 신성한 일격 적중 시 MP +1을 환급받아 공격-회복-방어 자원 순환이 개선된다', () => {
    const base = makeArena('paladin');
    const lowMana = { ...base, game: { ...base.game, player: { ...base.game.player, mana: 4 } } };
    const smite = content.skills.get('holy_smite');
    const after = applyClassActionSynergy(lowMana, withHit(lowMana, 10), smite, 'skill');
    expect(after.game.player.mana).toBe(5);
  });
});
