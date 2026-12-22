import { describe, expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import {
  advanceExperimentalClock,
  createExperimentalClock,
  manageClock,
  observeExperimentalClock,
  setExperimentalPaused,
  submitClockIntent,
} from '../src/application/experimentalClock.ts';
import { applyExtraMeleeHit, applySkillDamageModifiers, armorPierceOf, executeMultiHitSkill, multiHitSpecOf } from '../src/application/flurry.ts';
import { guardEffectOf } from '../src/application/guard.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { awardXp, createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Actor } from '../src/engine/types.ts';

const content = getNodeContentPack();

/** 검사 성장 기술 테스트용 아레나를 생성한다. */
function arena(enemyDefense: number, enemyHp: number, extraSkills: readonly string[] = []) {
  const base = createNewRun('growth-test', content, undefined, 'deep_gauntlet', 'swordsman');
  const px = 5;
  const py = 5;
  const target: Actor = {
    id: 'dummy',
    kind: 'shield_bearer',
    name: '시험 방패병',
    pos: { x: px, y: py - 1 },
    hp: enemyHp,
    maxHp: enemyHp,
    stamina: 0,
    maxStamina: 0,
    mana: 0,
    maxMana: 0,
    attack: 4,
    defense: enemyDefense,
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
  const player: Actor = {
    ...base.player,
    pos: { x: px, y: py },
    stamina: 20,
    maxStamina: 20,
    mana: 20,
    maxMana: 20,
    skills: [...base.player.skills, ...extraSkills],
    learnedSkills: [...base.player.skills, ...extraSkills],
  };
  const game = {
    ...base,
    player,
    visible,
    floors: base.floors.map((f, idx) =>
      idx === 0 ? { ...f, enemies: [target], explored: visible, map: { ...f.map, tiles } } : f),
  };
  return createExperimentalClock(game, currentClockRules);
}

describe('검사 확장 5/6: 성장 기술·다단 연속베기·방어 무시·부가 타격', () => {
  it('swordsman 레벨 2/4/7/10 성장 선택지 8종이 데이터 계약과 함께 등록돼 있다', () => {
    const swordsman = content.courtHeroes?.get('swordsman');
    expect(swordsman?.skillProgression).toEqual([
      { level: 2, choices: ['heavy_draw', 'rapid_flurry'] },
      { level: 4, choices: ['crescent_wave', 'mirror_stance'] },
      { level: 7, choices: ['storm_flurry', 'sky_pierce'] },
      { level: 10, choices: ['final_iaido', 'blade_tempest'] },
    ]);
    expect(armorPierceOf(content.skills.get('heavy_draw'))).toBe(1);
    expect(multiHitSpecOf(content.skills.get('rapid_flurry'))?.multipliers).toEqual([0.65, 0.65, 1.1]);
    expect(multiHitSpecOf(content.skills.get('storm_flurry'))?.multipliers).toEqual([0.6, 0.65, 0.7, 1.25]);
    expect(guardEffectOf(content.skills.get('mirror_stance'))?.bonusPerfectMs).toBe(40);
  });

  it('고속 연속베기는 3연타 독립 사건을 기록하고 대상 사망 시 남은 타격을 안전하게 중단한다', () => {
    const flurrySkill = content.skills.get('rapid_flurry');
    if (!flurrySkill) throw new Error('rapid_flurry 누락');

    // 내구도 높은 적: 3연타 모두 기록
    const healthy = arena(2, 50, ['rapid_flurry']);
    const r1 = executeMultiHitSkill(healthy, flurrySkill, 'dummy', content);
    const hits1 = r1.state.publicEvents.filter(e => e.type === 'attacked');
    expect(hits1).toHaveLength(3);
    expect(r1.outcome).toBe('hit');

    // 체력 낮은 적: 첫 타격으로 사망 시 2·3타는 발생하지 않음
    const fragile = arena(0, 2, ['rapid_flurry']);
    const r2 = executeMultiHitSkill(fragile, flurrySkill, 'dummy', content);
    const hits2 = r2.state.publicEvents.filter(e => e.type === 'attacked');
    expect(hits2).toHaveLength(1);
    expect(r2.state.publicEvents.some(e => e.type === 'actor_died' && e.actorId === 'dummy')).toBe(true);
  });

  it('고방어 적 상대로 heavy_draw는 방어력을 무시하고 rapid_flurry 막타도 1 피해로 무력화되지 않는다', () => {
    const heavySkill = content.skills.get('heavy_draw');
    const flurrySkill = content.skills.get('rapid_flurry');
    if (!heavySkill || !flurrySkill) throw new Error('성장 기술 누락');

    // 방어력 6 방패병 상대
    const sFlurry = arena(6, 50, ['rapid_flurry']);
    const flurryOut = executeMultiHitSkill(sFlurry, flurrySkill, 'dummy', content);
    const flurryHits = flurryOut.state.publicEvents.filter(e => e.type === 'attacked');
    expect(flurryHits).toHaveLength(3);
    const lastHit = flurryHits[2];
    expect(lastHit?.type === 'attacked' ? lastHit.damage : 0).toBeGreaterThan(1);

    const sHeavy = arena(6, 50, ['heavy_draw']);
    const heavySub = submitClockIntent(sHeavy, { kind: 'aim', attack: 'skill', skillId: 'heavy_draw', yaw: 0 }, content);
    if (!heavySub.ok) throw new Error('heavy_draw 제출 실패');
    const heavyAdv = advanceExperimentalClock(heavySub.state, 300, content);
    if (!heavyAdv.ok) throw new Error('heavy_draw 진행 실패');
    const heavyHit = heavyAdv.state.publicEvents.find(e => e.type === 'attacked');
    expect(heavyHit?.type === 'attacked' ? heavyHit.damage : 0).toBeGreaterThan(
      lastHit?.type === 'attacked' ? lastHit.damage : 0,
    );
  });

  it('모험 모드에서 무기 extraMeleeHit가 연결되고 final_iaido는 처치 시 쿨다운을 초기화한다', () => {
    const drawBlade = content.items.get('unique_draw_blade');
    if (!drawBlade) throw new Error('unique_draw_blade 누락');
    const start = arena(0, 50);
    const equipped = {
      ...start,
      game: {
        ...start.game,
        player: {
          ...start.game.player,
          equippedWeapon: {
            id: 'draw-1',
            defId: drawBlade.id,
            name: drawBlade.name,
            kind: 'weapon' as const,
            weaponType: 'katana' as const,
            meleePowerBonus: drawBlade.meleePowerBonus,
            extraMeleeHit: drawBlade.extraMeleeHit,
            description: drawBlade.description,
          },
        },
      },
    };
    const afterHit = {
      ...equipped,
      game: {
        ...equipped.game,
        eventLog: [
          ...equipped.game.eventLog,
          {
            type: 'attacked' as const,
            attackerId: equipped.game.player.id,
            attackerName: equipped.game.player.name,
            targetId: 'dummy',
            targetName: '시험 방패병',
            damage: 10,
            targetHpAfter: 40,
          },
        ],
      },
    };
    const withExtra = applyExtraMeleeHit(equipped, afterHit, content);
    expect(withExtra.publicEvents.filter(e => e.type === 'attacked')).toHaveLength(1);
    expect(getCurrentFloorState(withExtra.game).enemies[0]?.hp).toBeLessThan(50);

    // final_iaido 처치 시 쿨다운 초기화
    const finalSkill = content.skills.get('final_iaido');
    if (!finalSkill) throw new Error('final_iaido 누락');
    const cdBefore = {
      ...start,
      game: { ...start.game, player: { ...start.game.player, cooldowns: { final_iaido: 5 } } },
    };
    const cdAfterKill = {
      ...cdBefore,
      game: {
        ...cdBefore.game,
        eventLog: [
          ...cdBefore.game.eventLog,
          { type: 'actor_died' as const, actorId: 'dummy', actorName: '시험 방패병', byActorId: start.game.player.id },
        ],
      },
    };
    const resetState = applySkillDamageModifiers(cdBefore, cdAfterKill, finalSkill, content);
    expect(resetState.game.player.cooldowns.final_iaido).toBeUndefined();
  });

  it('레벨 2 학습·장착·배정 및 저장 복원이 일치한다', () => {
    const start = arena(0, 50);
    // 학습·장착은 시야에 적이 없는 안전 상태에서 허용된다.
    const safeStart = {
      ...start,
      enemies: [],
      game: {
        ...start.game,
        floors: start.game.floors.map((f, idx) => idx === 0 ? { ...f, enemies: [] } : f),
      },
    };
    const leveled = awardXp(safeStart.game.player, 60, [], content, 'swordsman');
    expect(leveled.level).toBeGreaterThanOrEqual(2);
    expect(leveled.pendingSkillChoices?.some(tier => tier.level === 2 && tier.choices.includes('rapid_flurry'))).toBe(true);

    const paused = setExperimentalPaused({ ...safeStart, game: { ...safeStart.game, player: leveled } }, true);
    const learned = manageClock(paused, { type: 'learn_skill', skillId: 'rapid_flurry' }, content);
    expect(learned.ok).toBe(true);
    if (!learned.ok) return;
    const equipped = manageClock(learned.state, { type: 'equip_skill', skillId: 'rapid_flurry', slotIndex: 3 }, content);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;

    const decoded = decodeAdventure(encodeAdventure(equipped.state), content);
    const obs = observeExperimentalClock(decoded?.state ?? equipped.state, content).observation;
    expect(obs.learnedSkills.some(s => s.id === 'rapid_flurry')).toBe(true);
    expect(obs.skills.some(s => s.id === 'rapid_flurry')).toBe(true);
  });

  it('규칙 89에서 섬광 난무(storm_flurry)는 전진 돌진과 4연타, 경직을 함께 적용한다', () => {
    const start = arena(0, 80, ['storm_flurry']);
    const template = getCurrentFloorState(start.game).enemies[0];
    if (!template) throw new Error('시험 적 누락');
    const farEnemy: Actor = { ...template, id: 'far', pos: { x: 5, y: 3 } };
    const ranged = {
      ...start,
      game: {
        ...start.game,
        floors: start.game.floors.map((f, idx) => idx === 0 ? { ...f, enemies: [farEnemy] } : f),
      },
    };
    const sub = submitClockIntent(ranged, { kind: 'aim', attack: 'skill', skillId: 'storm_flurry', yaw: 0 }, content);
    expect(sub.ok).toBe(true);
    if (!sub.ok || !sub.state.pendingAction) return;
    const adv = advanceExperimentalClock(sub.state, sub.state.pendingAction.impactAt, content);
    expect(adv.ok).toBe(true);
    if (!adv.ok) return;
    // 1.2칸 전진(5 -> 3.8) 후 사거리 2칸 안의 적에게 4연타
    expect(adv.state.position?.y).toBeLessThan(5);
    expect(adv.state.publicEvents.filter(e => e.type === 'attacked' && e.targetId === 'far')).toHaveLength(4);
    expect(adv.state.publicEvents.some(e => e.type === 'melee_response' && e.targetId === 'far' && e.interrupted)).toBe(true);
  });

  it('규칙 89에서 파공 일섬(sky_pierce)은 최대 2.5칸 돌진 후 일렬 관통 검기로 다수 적을 타격한다', () => {
    const base = arena(0, 50, ['sky_pierce']);
    const template = getCurrentFloorState(base.game).enemies[0];
    if (!template) throw new Error('시험 적 누락');
    const floorTiles = getCurrentFloorState(base.game).map.tiles.map((row, y) =>
      row.map((t, x) => (x >= 1 && x <= 9 && y >= 1 && y <= 9 ? 'floor' : t)));
    const visible = base.game.visible.map((row, y) => row.map((_, x) => x >= 1 && x <= 9 && y >= 1 && y <= 9));
    const enemies: Actor[] = [
      { ...template, id: 'p1', pos: { x: 5, y: 4 } },
      { ...template, id: 'p2', pos: { x: 5, y: 3 } },
      { ...template, id: 'p3', pos: { x: 5, y: 2 } },
    ];
    const corridor = createExperimentalClock({
      ...base.game,
      player: { ...base.game.player, pos: { x: 5, y: 8 } },
      visible,
      floors: base.game.floors.map((f, idx) => idx === 0 ? { ...f, enemies, explored: visible, map: { ...f.map, tiles: floorTiles } } : f),
    }, currentClockRules);
    const sub = submitClockIntent(corridor, { kind: 'aim', attack: 'skill', skillId: 'sky_pierce', yaw: 0, pitch: 0 }, content);
    expect(sub.ok).toBe(true);
    if (!sub.ok || !sub.state.pendingAction) return;
    const adv = advanceExperimentalClock(sub.state, sub.state.pendingAction.impactAt, content);
    expect(adv.ok).toBe(true);
    if (!adv.ok) return;
    expect(adv.state.position?.y).toBeLessThan(8);
    const hitIds = adv.state.publicEvents.flatMap(e => e.type === 'attacked' ? [e.targetId] : []);
    expect(hitIds).toEqual(['p1', 'p2', 'p3']);
    expect(adv.state.publicEvents.some(e => e.type === 'melee_response' && e.targetId === 'p1')).toBe(true);
  });
});
