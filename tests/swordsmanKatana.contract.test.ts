import { describe, expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { parseLaunch } from '../src/application/launch.ts';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { AffixDefinitionSchema, ItemDefinitionSchema } from '../src/content/schema.ts';
import { createFloorForge } from '../src/engine/forge.ts';
import { isClassPreferredItem, rollEquipmentInstance } from '../src/engine/loot.ts';
import { generateFloor } from '../src/engine/mapgen.ts';
import { createRng } from '../src/engine/rng.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/step.ts';
import { effectiveMeleePower } from '../src/engine/tactics.ts';
import type { Actor } from '../src/engine/types.ts';

const content = getNodeContentPack();

const katanaIds = [
  'practice_katana',
  'white_iron_katana',
  'tempest_katana',
  'obsidian_katana',
  'unique_draw_blade',
  'unique_crimson_edge',
  'forge_moonlight_katana',
] as const;

describe('검사 확장 1/6: 카타나 무기군·검사 데이터·이중 보정·호환성', /** 카타나 데이터와 검사 모험 전용 계약을 검증한다. */ () => {
  it('카타나 아이템·전용 접사·고유 무기·대장간 고유 무기가 스키마 검증과 저장 왕복을 통과한다', () => {
    for (const id of katanaIds) {
      const def = content.items.get(id);
      expect(def, id).toBeDefined();
      expect(def?.weaponType).toBe('katana');
      expect(def?.meleeStyle).toBe('katana');
      expect(ItemDefinitionSchema.safeParse(def).success).toBe(true);
    }
    for (const affixId of ['swift_prefix', 'ronin_prefix']) {
      const affix = content.affixes.get(affixId);
      expect(affix, affixId).toBeDefined();
      expect(affix?.weaponTypes).toEqual(['katana']);
      expect(AffixDefinitionSchema.safeParse(affix).success).toBe(true);
    }
    const forgeOnly = content.items.get('forge_moonlight_katana');
    expect(forgeOnly?.forgeOnly).toBe(true);
    expect(forgeOnly?.isUnique).toBe(true);

    const practice = content.items.get('practice_katana');
    if (!practice) throw new Error('practice_katana 누락');
    const rolled = rollEquipmentInstance(createRng('katana-roll'), content, practice, 4, 'k-1', 'rare');
    expect(rolled.item.weaponType).toBe('katana');

    const run = createNewRun('katana-save', content, undefined, 'deep_gauntlet', 'swordsman');
    const saved = deserializeSave(serializeSave(run));
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.state.player.equippedWeapon?.defId).toBe('practice_katana');
      expect(saved.state.player.equippedWeapon?.weaponType).toBe('katana');
    }

    const adv = startAdventure(run, content, currentClockRules);
    const decoded = decodeAdventure(encodeAdventure(adv), content);
    expect(decoded?.state.game.classId).toBe('swordsman');
    expect(decoded?.state.game.player.equippedWeapon?.weaponType).toBe('katana');
  });

  it('STR/DEX 이중 보정 공식과 경계 사례를 정확히 계산한다', () => {
    const makeActor = (str: number, dex: number, weaponType?: 'melee' | 'dagger' | 'katana'): Actor => ({
      id: 'hero',
      kind: 'player',
      name: '검사',
      pos: { x: 1, y: 1 },
      hp: 22,
      maxHp: 22,
      stamina: 10,
      maxStamina: 10,
      mana: 5,
      maxMana: 5,
      attack: 1,
      defense: 1,
      stats: { str, dex, int: 3 },
      fovRadius: 6,
      level: 1,
      xp: 0,
      nextLevelXp: 30,
      gold: 0,
      skills: [],
      cooldowns: {},
      statuses: [],
      inventory: [],
      equippedWeapon: weaponType
        ? { id: 'w', defId: 'w', name: 'w', kind: 'weapon', weaponType, meleePowerBonus: 0, description: '' }
        : null,
      equippedArmor: null,
    });

    // 시작 검사 STR 8 / DEX 8 => 1 + floor(8/2) + floor(8/4) = 1 + 4 + 2 = 7
    expect(effectiveMeleePower(makeActor(8, 8, 'katana'))).toBe(7);
    // 비대칭 STR 10 / DEX 5 => 1 + floor(10/2) + floor(5/4) = 1 + 5 + 1 = 7
    expect(effectiveMeleePower(makeActor(10, 5, 'katana'))).toBe(7);
    // 대칭 역전 STR 5 / DEX 10 => 동일하게 7
    expect(effectiveMeleePower(makeActor(5, 10, 'katana'))).toBe(7);
    // 극단 경계 STR 0 / DEX 0 => 1
    expect(effectiveMeleePower(makeActor(0, 0, 'katana'))).toBe(1);
    // 일반 근접 / 단검 공식 회귀 보존
    expect(effectiveMeleePower(makeActor(10, 5, 'melee'))).toBe(6);
    expect(effectiveMeleePower(makeActor(7, 8, 'dagger'))).toBe(5);
  });

  it('swordsman은 모든 3D 모험에서 시작 가능하고 클래식에서는 거부된다', () => {
    expect(content.classes.has('swordsman')).toBe(false);
    expect(content.courtHeroes?.has('swordsman')).toBe(true);

    const adventureScenarios = [
      'deep_campaign', 'golden_abyss', 'forgotten_kingdom', 'seven_citadels', 'mist_march', 'hell_stroll',
      'crypt_relic', 'deep_gauntlet',
      'practice_01', 'practice_02', 'practice_03', 'practice_04', 'practice_05',
      'practice_06', 'practice_07', 'practice_08', 'practice_09', 'practice_10',
    ];
    for (const scenarioId of adventureScenarios) {
      const advQuery = new URLSearchParams({ mode: 'adventure', scenario: scenarioId, hero: 'swordsman', seed: 'k-seed' });
      expect(parseLaunch(advQuery, content, true)).toEqual({ mode: 'adventure', scenarioId, classId: 'swordsman', seed: 'k-seed' });
      const classicQuery = new URLSearchParams({ mode: 'classic', scenario: scenarioId, hero: 'swordsman', seed: 'k-seed' });
      expect(parseLaunch(classicQuery, content, true)).toBeUndefined();

      const session = openClockSession({
        schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: content.version,
        seed: 'k-seed', scenarioId, classId: 'swordsman', inputs: [], timeMs: 0,
      }, content, false);
      expect(session?.state.game.classId).toBe('swordsman');
      expect(session?.state.rules).toBe(currentClockRules);
      if (!session) throw new Error('swordsman 세션 생성 실패');

      const obs = observeExperimentalClock(session.state, content).observation;
      expect(obs.meleeProfiles?.current).toMatchObject({
        style: 'katana',
        reach: 1.35,
        impactMs: 165,
        cycleMs: 520,
      });
      expect(obs.meleeProfiles?.current.halfAngle).toBeCloseTo(Math.PI * 32 / 180, 6);
    }

    // 구 규칙 버전에서는 swordsman 리플레이 거부
    expect(openClockSession({
      schema: 1, mode: 'adventure', version: '2.124.12', contentVersion: content.version,
      seed: 'k-seed', scenarioId: 'deep_gauntlet', classId: 'swordsman', inputs: [], timeMs: 0,
    }, content, false)).toBeUndefined();

    // 클래식 GameSession 직접 생성·초기화·저장 로드 거부
    expect(() => new GameSession('s', content, undefined, 'crypt_relic', 'swordsman')).toThrow('클래식');
    const classic = new GameSession('s', content, undefined, 'crypt_relic', 'warrior');
    expect(() => classic.reset('s', undefined, 'crypt_relic', 'swordsman')).toThrow('클래식');
    const swordsmanSave = serializeSave(createNewRun('s', content, undefined, 'crypt_relic', 'swordsman'));
    expect(classic.loadSave(swordsmanSave).ok).toBe(false);
  });

  it('검사 선호 장비, 상점 카타나 풀, 대장간 고유 카타나가 동작하고 타 직업 풀에는 섞이지 않는다', () => {
    const req = (id: string) => {
      const def = content.items.get(id);
      if (!def) throw new Error(`아이템 누락: ${id}`);
      return def;
    };
    expect(isClassPreferredItem(req('practice_katana'), 'swordsman')).toBe(true);
    expect(isClassPreferredItem(req('short_sword'), 'swordsman')).toBe(false);
    expect(isClassPreferredItem(req('leather_armor'), 'swordsman')).toBe(true);
    expect(isClassPreferredItem(req('plate_armor'), 'swordsman')).toBe(false);
    expect(isClassPreferredItem(req('practice_katana'), 'warrior')).toBe(false);

    const swordsmanFloor = generateFloor(createRng('shop-katana'), content, 2, 3, false, [], undefined, 32, 22, {
      placeShop: true, classId: 'swordsman',
    });
    expect(swordsmanFloor.shop?.stock.some(entry => entry.item.weaponType === 'katana')).toBe(true);

    const warriorFloor = generateFloor(createRng('shop-katana'), content, 2, 3, false, [], undefined, 32, 22, {
      placeShop: true, classId: 'warrior',
    });
    expect(warriorFloor.shop?.stock.some(entry => entry.item.weaponType === 'katana')).toBe(false);
    expect(warriorFloor.groundItems.some(entry => entry.item.weaponType === 'katana')).toBe(false);

    const swordsmanForge = createFloorForge('forge-k', 'f2', { x: 1, y: 1 }, 2, 'swordsman', content);
    const uniqueOffer = swordsmanForge.offers.find(offer => offer.tier === 'unique');
    expect(uniqueOffer?.choices.some(item => item.defId === 'forge_moonlight_katana')).toBe(true);

    const warriorForge = createFloorForge('forge-k', 'f2', { x: 1, y: 1 }, 2, 'warrior', content);
    const warriorUnique = warriorForge.offers.find(offer => offer.tier === 'unique');
    expect(warriorUnique?.choices.some(item => item.defId === 'forge_moonlight_katana')).toBe(false);
  });
});
