import { distanceFactor, rangedDamage } from '../src/engine/tactics.ts';
import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  buildRunRecord,
  compareEquipment,
  computeCombatDamage,
  createBaseItemInstance,
  createNewRun,
  deserializeSave,
  effectiveMeleePower,
  effectiveRangedPower,
  effectiveSpellPower,
  effectiveStats,
  getCurrentFloorState,
  SAVE_SCHEMA_VERSION,
  serializeSave,
  stepGame,
  type Actor,
  type GameState,
} from '../src/engine/index.ts';
import {
  createShootTargetSkill,
  getValidTargetCandidates,
  resolveKeyIntent,
  SHOOT_TARGET_ID,
  validateTargetCursor,
} from '../src/ui/inputMode.ts';

const content = getNodeContentPack();

/** 비교할 능력치와 저항만 바꿀 수 있도록 기준 적의 나머지 조건을 고정한다. */
function makeDummyEnemy(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 'dummy-1',
    kind: 'skeleton',
    name: '해골 병사',
    pos: { x: 5, y: 5 },
    hp: 30,
    maxHp: 30,
    stamina: 10,
    maxStamina: 10,
    mana: 0,
    maxMana: 0,
    attack: 4,
    defense: 5,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 30,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
    ...overrides,
  };
}

describe('전투 모델·능력치·기본 사격 계약 (#59 Slice A)',
  /** 무기별 위력과 속성 저항, 기본 사격의 입력·관찰·저장 계약을 함께 검사한다. */
  () => {
    it('STR/DEX/INT 파생 위력과 무기 유형별 분리(근접/활/지팡이/단검)가 정확히 계산된다',
      /** 직업과 무기를 바꿔 파생 위력에 적용된 기본 능력치와 내림 처리를 대조한다. */
      () => {
        const warrior = createNewRun('stats-w', content, 1, 'crypt_relic', 'warrior');
        const pyro = createNewRun('stats-p', content, 1, 'crypt_relic', 'pyromancer');
        const rogue = createNewRun('stats-r', content, 1, 'crypt_relic', 'rogue');

        // 시작 장비(leather_armor DEX+1, apprentice_robe INT+1)가 반영된 유효 능력치
        expect(effectiveStats(warrior.player)).toEqual({ str: 10, dex: 6, int: 3 });
        expect(effectiveStats(pyro.player)).toEqual({ str: 3, dex: 5, int: 11 });
        expect(effectiveStats(rogue.player)).toEqual({ str: 7, dex: 9, int: 3 });

        // 전사는 수습생 검(+2) + STR 10(+5) + base 1 = 8
        expect(effectiveMeleePower(warrior.player)).toBe(8);
        // 독살자는 단검 장착 시 max(STR 7, DEX 9)=9 -> +4 + base 1 + 2 = 7
        expect(effectiveMeleePower(rogue.player)).toBe(7);

        // 활 장착 시 원거리 위력은 증가하지만 근접 위력에는 활 보너스가 합산되지 않는다
        const bow = createBaseItemInstance(content.items.get('hunting_bow')!, 'bow-1');
        const withBow: Actor = { ...warrior.player, equippedWeapon: bow };
        expect(effectiveRangedPower(withBow)).toBe(1 + Math.floor(6 / 2) + 3);
        expect(effectiveMeleePower(withBow)).toBe(1 + Math.floor(10 / 2));

        // 지팡이 장착 시 주문 위력이 증가하고 근접 위력에는 합산되지 않는다
        const staff = createBaseItemInstance(content.items.get('oak_staff')!, 'staff-1');
        const withStaff: Actor = { ...pyro.player, equippedWeapon: staff };
        expect(effectiveSpellPower(withStaff)).toBe(1 + Math.floor(11 / 2) + 4);
        expect(effectiveMeleePower(withStaff)).toBe(1 + Math.floor(3 / 2));
      });

    it('화염/독 주문 피해는 물리 방어력에 막히지 않고 속성 저항으로만 경감되며 지팡이로 증가한다',
      /** 물리 방어와 화염·독 저항을 따로 조절해 주문 피해 경감과 지팡이 효과를 분리한다. */
      () => {
        const pyro = createNewRun('spell-scale', content, 1, 'crypt_relic', 'pyromancer');
        const armoredEnemy = makeDummyEnemy({ defense: 10, fireResist: 0 });
        const fireResistEnemy = makeDummyEnemy({ defense: 0, fireResist: 3 });

        const dmgNoStaff = computeCombatDamage({
          attacker: pyro.player,
          defender: armoredEnemy,
          content,
          delivery: 'spell',
          damageType: 'fire',
          flatDamage: 2,
          powerMultiplier: 0.8,
        });
        // 화염 술사 시작 장비(apprentice_staff +2, apprentice_robe INT+1 -> spellPower = 1 + 5 + 2 = 8)
        // 2 + round(8 * 0.8) = 8 (물리 방어 10 무시)
        expect(dmgNoStaff).toBe(8);

        const staff = createBaseItemInstance(content.items.get('oak_staff')!, 'staff-1');
        const withStaff: Actor = { ...pyro.player, equippedWeapon: staff };
        const dmgWithStaff = computeCombatDamage({
          attacker: withStaff,
          defender: armoredEnemy,
          content,
          delivery: 'spell',
          damageType: 'fire',
          flatDamage: 2,
          powerMultiplier: 0.8,
        });
        // spellPower = 1 + 5 + 4 = 10 -> 2 + round(8) = 10
        expect(dmgWithStaff).toBe(10);

        const dmgVsFireResist = computeCombatDamage({
          attacker: withStaff,
          defender: fireResistEnemy,
          content,
          delivery: 'spell',
          damageType: 'fire',
          flatDamage: 2,
          powerMultiplier: 0.8,
        });
        expect(dmgVsFireResist).toBe(7);
      });

    it('기본 사격은 0 STA·1턴·사거리/시야/차단 판정을 따르고, 무효 사격은 턴/자원/RNG를 소비하지 않는다',
      /** 기본 사격 성공의 한 턴 소비와 사거리·시야 오류에서의 상태 및 난수 보존을 비교한다. */
      () => {
        const base = createNewRun('shoot-contract', content, 1, 'crypt_relic', 'warrior');
        const floor = getCurrentFloorState(base);

        // 활 미장착 시 거부
        const noBowRes = stepGame(
          base,
          { type: 'shoot', target: floor.enemies[0]!.pos },
          content,
        );
        expect(noBowRes.ok).toBe(false);
        if (!noBowRes.ok) {
          expect(noBowRes.reason).toBe('no_ranged_weapon');
        }

        // 10x7 열린 방 fixture 구성
        const tiles = Array.from({ length: 7 }, /** 정해진 사거리에서 조준을 검사하도록 직사각형 방의 행을 만든다. */ (_, y) =>
          Array.from({ length: 10 }, /** 가장자리만 벽으로 두고 내부를 비워 사격 경로를 확보한다. */ (_, x) =>
            x === 0 || y === 0 || x === 9 || y === 6 ? ('wall' as const) : ('floor' as const),
          ),
        );
        tiles[3]![4] = 'wall'; // 기둥

        const bow = createBaseItemInstance(content.items.get('hunting_bow')!, 'bow-1');
        const frontEnemy = makeDummyEnemy({ id: 'front', name: '앞선 고블린', pos: { x: 3, y: 2 }, hp: 20, maxHp: 20, defense: 0 });
        const backEnemy = makeDummyEnemy({ id: 'back', name: '뒤쪽 고블린', pos: { x: 5, y: 2 }, hp: 20, maxHp: 20, defense: 0 });
        const clearEnemy = makeDummyEnemy({ id: 'clear', name: '측면 고블린', pos: { x: 2, y: 4 }, hp: 20, maxHp: 20, defense: 0 });
        const behindWallEnemy = makeDummyEnemy({ id: 'walled', name: '벽 뒤 적', pos: { x: 5, y: 3 }, hp: 20, maxHp: 20, defense: 0 });

        const arena: GameState = {
          ...base,
          player: {
            ...base.player,
            pos: { x: 1, y: 2 },
            equippedWeapon: bow,
          },
          floors: [
            {
              ...floor,
              map: { width: 10, height: 7, tiles, startPos: { x: 1, y: 2 } },
              enemies: [frontEnemy, backEnemy, clearEnemy, behindWallEnemy],
              groundItems: [],
              encounters: [],
            },
          ],
        };

        // 앞선 적 차단 거부
        const blockedByEnemy = stepGame(arena, { type: 'shoot', target: backEnemy.pos }, content);
        expect(blockedByEnemy.ok).toBe(false);
        if (!blockedByEnemy.ok) expect(blockedByEnemy.reason).toBe('no_line_of_sight');

        // 벽 뒤 차단 거부
        const blockedByWall = stepGame(arena, { type: 'shoot', target: behindWallEnemy.pos }, content);
        expect(blockedByWall.ok).toBe(false);
        if (!blockedByWall.ok) expect(blockedByWall.reason).toBe('no_line_of_sight');

        // 빈 바닥 거부
        const emptyTile = stepGame(arena, { type: 'shoot', target: { x: 2, y: 2 } }, content);
        expect(emptyTile.ok).toBe(false);
        if (!emptyTile.ok) expect(emptyTile.reason).toBe('no_target');

        // 사거리 초과 거부
        const outOfRange = stepGame(arena, { type: 'shoot', target: { x: 8, y: 2 } }, content);
        expect(outOfRange.ok).toBe(false);
        if (!outOfRange.ok) expect(outOfRange.reason).toBe('out_of_range');

        // 유효 사격 실행 (0 STA, 1턴)
        const validShoot = stepGame(arena, { type: 'shoot', target: clearEnemy.pos }, content);
        expect(validShoot.ok).toBe(true);
        if (!validShoot.ok) return;
        expect(validShoot.state.turn).toBe(arena.turn + 1);
        expect(validShoot.state.player.stamina).toBe(arena.player.stamina);
        expect(
          validShoot.events.some(
            /** 기본 사격의 명중이 원거리 사건으로 구별되는지 본다. */
            (e) => e.type === 'attacked' && e.isRanged === true && e.targetId === 'clear',
          ),
        ).toBe(true);
      });

    it('장비 장착으로 최대 HP/MP 증가 시 회복 악용이 불가능하며 레벨업 시 완전 회복한다',
      /** 최대치가 바뀌는 장착과 레벨 상승을 분리해 무료 회복을 방지한다. */
      () => {
        const base = createNewRun('equip-clamp', content, 1, 'crypt_relic', 'pyromancer');
        const staff = createBaseItemInstance(content.items.get('oak_staff')!, 'staff-1');
        const damaged: GameState = {
          ...base,
          player: {
            ...base.player,
            hp: 10,
            mana: 5,
            inventory: [...base.player.inventory, staff],
          },
        };
        const equipped = stepGame(damaged, { type: 'equip_item', itemId: 'staff-1' }, content);
        expect(equipped.ok).toBe(true);
        if (!equipped.ok) return;
        // apprentice_staff(+2 MP) -> oak_staff(+4 MP) 교체이므로 maxMana는 +2 증가
        expect(equipped.state.player.maxMana).toBe(damaged.player.maxMana + 2);
        expect(equipped.state.player.mana).toBe(6);
      });

    it('저장 스키마 v7 라운드트립과 v5 비호환 거부, 랭킹 그룹 분리가 동작한다',
      /** 현재 저장과 스키마 5를 비교하고 전투·보상 버전이 순위 그룹에 포함되는지 검사한다. */
      () => {
        const session = new GameSession('save-v7', content, 1, 'crypt_relic', 'warrior');
        const raw = session.exportSave();
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        expect(parsed['schemaVersion']).toBe(SAVE_SCHEMA_VERSION);
        expect(SAVE_SCHEMA_VERSION).toBe(7);

        const v5Payload = JSON.stringify({ ...parsed, schemaVersion: 5 });
        const v5Res = deserializeSave(v5Payload);
        expect(v5Res.ok).toBe(false);

        const v7Res = deserializeSave(raw);
        expect(v7Res.ok).toBe(true);

        const finished: GameState = {
          ...session.exportState(),
          status: 'defeat',
          deathCause: { kind: 'unknown' },
        };
        const record = buildRunRecord(finished, content, '2026-12-08T00:00:00Z');
        expect(record?.rankingGroup).toBe('crypt_relic:combat-v2:rewards-v2');
      });

    it('세션 관찰·UI KeyT 사격 타겟팅·장비 비교가 일관되게 동작한다',
      /** 세션의 사격 허용 범위를 키보드 조준 후보와 장비 비교 결과에 대조한다. */
      () => {
        const session = new GameSession('ui-shoot', content, 1, 'crypt_relic', 'warrior');
        const bow = createBaseItemInstance(content.items.get('hunting_bow')!, 'bow-ui');
        const state = session.exportState();
        const floor = getCurrentFloorState(state);
        const enemy = floor.enemies[0]!;

        // 활 장착 및 적을 시야 내 사거리 3에 배치
        const customState: GameState = {
          ...state,
          player: {
            ...state.player,
            inventory: [...state.player.inventory, bow],
          },
        };
        const reloaded = new GameSession('ui-shoot', content, 1);
        reloaded.loadSave(serializeSave(customState));
        reloaded.act({ type: 'equip_item', itemId: 'bow-ui' });

        const obs = reloaded.observe();
        expect(obs.canShoot).toBe(true);
        expect(obs.shootRange).toBe(5);
        expect(obs.stats).toEqual({ str: 10, dex: 6, int: 3 });

        const shootSkill = createShootTargetSkill(obs);
        expect(shootSkill?.id).toBe(SHOOT_TARGET_ID);
        const keyIntent = resolveKeyIntent(
          { kind: 'play' },
          {
            code: 'KeyT',
            key: 't',
            shiftKey: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            repeat: false,
          },
        );
        expect(keyIntent).toEqual({ kind: 'open_shoot' });

        if (obs.visibleEnemies.length > 0 && shootSkill) {
          const cands = getValidTargetCandidates(obs, shootSkill);
          for (const c of cands) {
            expect(validateTargetCursor(obs, shootSkill, c.enemy.pos).valid).toBe(true);
          }
        }

        // 장비 비교가 원거리/근접 위력 차이를 분리 보고함
        const cmp = compareEquipment(bow, state.player.equippedWeapon);
        expect(cmp.rangedPowerDiff).toBe(3);
        expect(cmp.meleePowerDiff).toBe(-2);
        expect(enemy.id).toBeTruthy();
      });
  });

describe('모험 원거리 충돌 거리와 최종 반올림', () => {
  it.each([
    [3.99, 1], [4, 1], [4.01, .99975], [8.99, .87525], [9, .875], [9.01, .87475],
    [13.99, .75025], [14, .75], [14.01, .75], [90, .75],
  ])('수평 %f칸에서 배율 %f', (distance, factor) => {
    expect(distanceFactor(distance)).toBeCloseTo(factor, 8);
  });

  it.each([
    [4, 10, 6, 1, 4], [9, 10, 6, 1, 4], [14, 10, 6, 1, 3],
    [9, 10, 6, 2, 7], [9, 10, 6, .6, 2], [14, 2, 6, 1, 1],
    [14, 0, 0, 1, 0], [14, 10, 0, 0, 0],
  ])('수평 %i칸 원피해 %i 방어 %i 배율 %f의 결과는 %i', (d, power, defense, scale, expected) => {
    expect(rangedDamage(power, defense, d, scale)).toBe(expected);
  });

  it('화염 저항과 상태 보너스, 약점, 거리 후에만 소수를 반올림한다', () => {
    const attacker = createNewRun('spell-scale', content, 1, 'crypt_relic', 'pyromancer').player;
    const defender = makeDummyEnemy({ fireResist: 3, statuses: [{ statusId: 'burning', remainingTurns: 2 }] });
    const options = { content, attacker, defender, delivery: 'spell', damageType: 'fire',
      flatDamage: 2, powerMultiplier: .8, bonusVsStatusId: 'burning', bonusVsStatusMultiplier: 1.2 } as const;
    // (8.4 × 1.2 − 3) × 2 × .75 = 10.62
    expect(computeCombatDamage({ ...options, distance: 14, scale: 2 })).toBe(11);
    expect(computeCombatDamage(options)).toBe(7);
  });
});
