import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { projectObservation } from '../src/application/session.ts';
import {
  createBaseItemInstance,
  createNewRun,
  deserializeSave,
  effectiveDefense,
  effectiveMeleePower,
  effectiveRangedPower,
  effectiveSpellPower,
  effectiveStats,
  previewEquipmentChange,
  stepGame,
  serializeSave,
  type EquipmentItemInstance,
  type GameState,
} from '../src/engine/index.ts';
import { getInventoryDisplayItems, ItemPresentation } from '../src/ui/ItemPresentation.tsx';

const content = getNodeContentPack();

describe('L1 장착 결과 프리뷰 계약', /** 공개된 장비 교체 예상치가 실제 착용 결과 및 공통 표시 모델과 일치하는지 검사한다. */ () => {
  it('실제 장착과 같은 슬롯 교체·능력치 계산·자원 clamp를 프리뷰하고 입력을 보존한다',
    /** 교체 전 상태 보존과 자원 상한 적용을 실제 장착 명령 결과로 대조한다. */
    () => {
      const base = createNewRun('l1-preview-clamp', content, undefined, 'crypt_relic', 'warrior');
      const oldArmor = {
        ...createBaseItemInstance(content.items.get('leather_armor')!, 'old-armor'),
        kind: 'armor',
        maxHpBonus: 60,
        maxManaBonus: 8,
        maxStaminaBonus: 8,
      } satisfies EquipmentItemInstance;
      const candidate = {
        ...createBaseItemInstance(content.items.get('leather_armor')!, 'new-armor'),
        kind: 'armor',
        strBonus: 1,
        dexBonus: 1,
        intBonus: 1,
        defenseBonus: 2,
        poisonResist: 2,
        fireResist: 1,
      } satisfies EquipmentItemInstance;
      const player = {
        ...base.player,
        stats: { str: 9, dex: 9, int: 9 },
        baseMaxHp: 40,
        baseMaxMana: 20,
        baseMaxStamina: 20,
        maxHp: 104,
        hp: 95,
        maxMana: 32,
        mana: 30,
        maxStamina: 32,
        stamina: 30,
        equippedArmor: oldArmor,
        inventory: [candidate],
      };
      const playerBefore = structuredClone(player);
      const preview = previewEquipmentChange(player, candidate, content);

      expect(preview.slot).toBe('armor');
      expect(preview.after.stats).toEqual({ str: 10, dex: 10, int: 10 });
      expect(preview.after.meleePower).toBe(preview.before.meleePower + 1);
      expect(preview.after.maxHp).toBe(45);
      expect(preview.after.hp).toBe(45);
      expect(preview.after.maxMana).toBe(25);
      expect(preview.after.mana).toBe(25);
      expect(preview.after.maxStamina).toBe(25);
      expect(preview.after.stamina).toBe(25);
      expect(player).toEqual(playerBefore);

      const floorIndex = base.currentFloor - 1;
      const state: GameState = {
        ...base,
        player,
        floors: base.floors.map(/** 피격이 장착 전후 수치에 섞이지 않게 현재 층의 적만 비운다. */ (floor, idx) =>
          idx === floorIndex ? { ...floor, enemies: [] } : floor,
        ),
      };
      const equipped = stepGame(
        state,
        { type: 'equip_item', itemId: candidate.id },
        content,
      );
      expect(equipped.ok).toBe(true);
      if (!equipped.ok) return;

      expect(equipped.state.player.equippedArmor?.id).toBe(candidate.id);
      expect(equipped.state.player.maxHp).toBe(preview.after.maxHp);
      expect(equipped.state.player.hp).toBe(preview.after.hp);
      expect(effectiveStats(equipped.state.player)).toEqual(preview.after.stats);
      expect(effectiveMeleePower(equipped.state.player)).toBe(preview.after.meleePower);
      expect(effectiveRangedPower(equipped.state.player)).toBe(preview.after.rangedPower);
      expect(effectiveSpellPower(equipped.state.player)).toBe(preview.after.spellPower);
      expect(effectiveDefense(equipped.state.player, content)).toBe(preview.after.defense);
    });

  it('단검의 높은 능력치 스케일, 중갑 페널티 양방향, legacy 위력을 계산한다',
    /** 단검의 능력치 선택과 중갑을 입고 벗는 양쪽 변화, 기존 위력 계산을 확인한다. */
    () => {
      const rogue = createNewRun('l1-preview-dagger', content, undefined, 'crypt_relic', 'rogue');
      const meleeWeapon = {
        ...createBaseItemInstance(content.items.get('short_sword')!, 'preview-melee'),
        kind: 'weapon',
      } satisfies EquipmentItemInstance;
      const dagger = {
        ...createBaseItemInstance(content.items.get('rusty_dagger')!, 'preview-dagger'),
        kind: 'weapon',
        dexBonus: 1,
      } satisfies EquipmentItemInstance;
      const daggerPlayer = {
        ...rogue.player,
        stats: { str: 9, dex: 10, int: 4 },
        equippedWeapon: meleeWeapon,
        equippedArmor: null,
      };
      const daggerPreview = previewEquipmentChange(daggerPlayer, dagger, content);
      expect(daggerPreview.after.stats).toEqual({ str: 9, dex: 11, int: 4 });
      expect(daggerPreview.after.meleePower).toBe(daggerPreview.before.meleePower + 1);

      const ranger = createNewRun('l1-preview-heavy', content, undefined, 'crypt_relic', 'ranger');
      const lightArmor = {
        ...createBaseItemInstance(content.items.get('leather_armor')!, 'preview-light'),
        kind: 'armor',
        armorWeight: 'light',
        dexBonus: 0,
      } satisfies EquipmentItemInstance;
      const heavyArmor = {
        ...createBaseItemInstance(content.items.get('plate_armor')!, 'preview-heavy'),
        kind: 'armor',
        armorWeight: 'heavy',
        strBonus: 0,
        maxHpBonus: 0,
      } satisfies EquipmentItemInstance;
      const rangerPlayer = {
        ...ranger.player,
        stats: { str: 8, dex: 10, int: 10 },
        equippedArmor: lightArmor,
      };
      const heavyPreview = previewEquipmentChange(rangerPlayer, heavyArmor, content);
      expect(heavyPreview.after.rangedPower).toBe(heavyPreview.before.rangedPower - 2);
      expect(heavyPreview.after.spellPower).toBe(heavyPreview.before.spellPower - 2);
      const lightPreview = previewEquipmentChange(
        { ...rangerPlayer, equippedArmor: heavyArmor },
        lightArmor,
        content,
      );
      expect(lightPreview.after.rangedPower).toBe(lightPreview.before.rangedPower + 2);
      expect(lightPreview.after.spellPower).toBe(lightPreview.before.spellPower + 2);

      const legacyPlayer = {
        ...rogue.player,
        stats: undefined,
        attack: 10,
        equippedWeapon: null,
      };
      const legacyWeapon = {
        ...createBaseItemInstance(content.items.get('short_sword')!, 'preview-legacy'),
        kind: 'weapon',
        attackBonus: 3,
      } satisfies EquipmentItemInstance;
      const legacyPreview = previewEquipmentChange(legacyPlayer, legacyWeapon, content);
      expect(legacyPreview.before.meleePower).toBe(10);
      expect(legacyPreview.after.meleePower).toBe(13);
    });

  it('같은 상태 효과의 확률·기간 변화와 사격·광역 기능을 전달한다',
    /** 효과 ID가 같아도 발동 확률·지속 시간과 공격 범위 변화가 드러나는지 본다. */
    () => {
      const base = createNewRun('l1-preview-effects', content, undefined, 'crypt_relic', 'warrior');
      const oldWeapon = {
        ...createBaseItemInstance(content.items.get('iron_sword')!, 'old-weapon'),
        kind: 'weapon',
        onHitStatusId: 'poisoned',
        onHitStatusChance: 0.35,
        onHitStatusDuration: 2,
        extraMeleeHit: 1,
        shootPierceCount: 1,
        aoeRadiusBonus: 1,
      } satisfies EquipmentItemInstance;
      const candidate = {
        ...createBaseItemInstance(content.items.get('hunting_bow')!, 'new-bow'),
        kind: 'weapon',
        range: 7,
        onHitStatusId: 'poisoned',
        onHitStatusChance: 0.5,
        onHitStatusDuration: 3,
        shootPierceCount: 2,
        aoeRadiusBonus: 2,
      } satisfies EquipmentItemInstance;
      const player = {
        ...base.player,
        skills: ['flame_nova'],
        equippedWeapon: oldWeapon,
      };

      const preview = previewEquipmentChange(player, candidate, content);
      const onHitChange = preview.effectChanges.find(
        /** 미리보기에서 무기 적중 상태의 전후 차이를 찾는다. */
        (effect) => effect.key === 'weapon.onHitStatus',
      );
      const oldSkill = preview.before.skills.find(
        /** 화염 작렬의 기존 범위 모양과 반경을 읽는다. */
        (skill) => skill.id === 'flame_nova');
      const newSkill = preview.after.skills.find(
        /** 교체 후 같은 기술의 반경 증가를 검사한다. */
        (skill) => skill.id === 'flame_nova');

      expect(preview.before.canShoot).toBe(false);
      expect(preview.after.canShoot).toBe(true);
      expect(preview.after.shootRange).toBe(7);
      expect(onHitChange).toMatchObject({
        kind: 'changed',
        beforeValue: expect.stringContaining('35%'),
        afterValue: expect.stringContaining('50%'),
      });
      expect(onHitChange?.afterValue).toContain('3턴');
      expect(preview.effectChanges).toContainEqual(
        expect.objectContaining({
          key: 'weapon.extraMeleeHit',
          kind: 'lost',
        }),
      );
      expect(oldSkill?.range).toBe(newSkill?.range);
      expect(oldSkill?.aoe?.shape).toBe('burst');
      expect(newSkill?.aoe?.shape).toBe('burst');
      if (oldSkill?.aoe?.shape !== 'burst' || newSkill?.aoe?.shape !== 'burst') {
        throw new Error('Expected flame_nova to expose a burst area preview.');
      }
      expect(newSkill.aoe.radius).toBe(oldSkill.aoe.radius + 1);
    });

  it('관찰에는 소유·발견·보상 장비 프리뷰만 포함하고 미발견 상점 재고는 숨긴다',
    /** 한 상점의 탐색 여부만 바꿔 알려진 후보와 미발견 장비의 미리보기를 구별한다. */
    () => {
      const base = createNewRun('l1-preview-observation', content);
      const floorIndex = base.currentFloor - 1;
      const floor = base.floors[floorIndex]!;
      const inventoryItem = {
        ...createBaseItemInstance(content.items.get('iron_sword')!, 'owned-preview'),
        kind: 'weapon',
      } satisfies EquipmentItemInstance;
      const rewardItem = {
        ...createBaseItemInstance(content.items.get('plate_armor')!, 'reward-preview'),
        kind: 'armor',
      } satisfies EquipmentItemInstance;
      const hiddenShopItem = {
        ...createBaseItemInstance(content.items.get('hunting_bow')!, 'hidden-shop-preview'),
        kind: 'weapon',
      } satisfies EquipmentItemInstance;
      const shopPos = { x: floor.map.width - 1, y: floor.map.height - 1 };
      const shop = {
        id: 'hidden-shop',
        name: '숨은 상점',
        pos: shopPos,
        stock: [{ item: hiddenShopItem, price: 100, sold: false }],
      };
      const hiddenFloor = {
        ...floor,
        shop,
        explored: floor.explored.map(/** 상점 칸의 탐색 여부만 지울 새 행을 만든다. */ (row, y) =>
          row.map(/** 상점 좌표를 아직 방문하지 않은 칸으로 지정한다. */ (explored, x) =>
            x === shopPos.x && y === shopPos.y ? false : explored,
          ),
        ),
      };
      const state: GameState = {
        ...base,
        player: { ...base.player, inventory: [inventoryItem] },
        pendingBossReward: {
          bossId: 'test-boss',
          bossName: '시험 보스',
          choices: [rewardItem],
        },
        floors: base.floors.map(/** 현재 층만 상점을 숨긴 대조 상태로 교체한다. */ (entry, idx) =>
          idx === floorIndex ? hiddenFloor : entry,
        ),
      };

      const hiddenObservation = projectObservation(state, content);
      const hiddenPreviewIds = hiddenObservation.equipmentPreviews.map(
        /** 발견 전 미리보기에 등장하는 장비 ID를 모은다. */
        (item) => item.itemId);
      expect(hiddenObservation.visibleShop).toBeNull();
      expect(hiddenPreviewIds).toContain(inventoryItem.id);
      expect(hiddenPreviewIds).toContain(rewardItem.id);
      expect(hiddenPreviewIds).not.toContain(hiddenShopItem.id);

      const visibleFloor = {
        ...hiddenFloor,
        explored: hiddenFloor.explored.map(/** 같은 지형을 유지한 채 상점의 탐색 행을 갱신한다. */ (row, y) =>
          row.map(/** 상점 위치만 탐색 완료로 바꾼다. */ (explored, x) =>
            x === shopPos.x && y === shopPos.y ? true : explored,
          ),
        ),
      };
      const visibleState: GameState = {
        ...state,
        floors: state.floors.map(/** 발견 후 검사에 공개된 상점이 있는 층을 넣는다. */ (entry, idx) =>
          idx === floorIndex ? visibleFloor : entry,
        ),
      };
      const visibleObservation = projectObservation(visibleState, content);
      expect(visibleObservation.visibleShop?.id).toBe(shop.id);
      expect(
        visibleObservation.equipmentPreviews.map(/** 발견 뒤 같은 재고 ID가 후보에 추가되는지 비교한다. */ (item) => item.itemId),
      ).toContain(hiddenShopItem.id);
    });

  it('가방 표시 순서는 소모품 우선이고 각 분류 안의 원래 순서를 보존한다',
    /** 소모품과 장비가 번갈아 든 가방으로 종류 안의 안정적인 순서를 검사한다. */
    () => {
      const items = [
        createBaseItemInstance(content.items.get('leather_armor')!, 'armor-first'),
        createBaseItemInstance(content.items.get('healing_potion')!, 'potion-first'),
        createBaseItemInstance(content.items.get('iron_sword')!, 'weapon-second'),
        createBaseItemInstance(content.items.get('mana_potion')!, 'potion-second'),
      ];

      expect(getInventoryDisplayItems(items).map(
        /** 표시 순서를 개체 ID로 비교해 동종 물품의 뒤바뀜을 잡는다. */
        (item) => item.id)).toEqual([
        'potion-first',
        'potion-second',
        'armor-first',
        'weapon-second',
      ]);
    });

  it('저장 왕복에서도 타격·관통·광역 효과를 보존해 프리뷰가 실제 장비를 반영한다',
    /** 확정된 타격·관통·범위 보너스가 직렬화 과정에서 누락되지 않는지 확인한다. */
    () => {
      const base = createNewRun('l1-preview-save', content);
      const uniqueWeapon = {
        ...createBaseItemInstance(content.items.get('iron_sword')!, 'effect-save'),
        kind: 'weapon',
        extraMeleeHit: 1,
        shootPierceCount: 2,
        aoeRadiusBonus: 1,
      } satisfies EquipmentItemInstance;
      const state: GameState = {
        ...base,
        player: { ...base.player, inventory: [uniqueWeapon] },
      };

      const loaded = deserializeSave(serializeSave(state));
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.state.player.inventory[0]).toMatchObject({
        extraMeleeHit: 1,
        shootPierceCount: 2,
        aoeRadiusBonus: 1,
      });
    });

  it('공통 표시 모델은 소모품 복합 효과를 모두 보여 주고 장비 프리뷰는 직업 주력을 사용한다',
    /** 소모품의 여러 효과와 직업별로 우선시하는 지표, 기술 사용 가능 문구를 검사한다. */
    () => {
      const potion = {
        ...createBaseItemInstance(content.items.get('healing_potion')!, 'combined-potion'),
        healAmount: 6,
        manaAmount: 3,
        cleansesStatuses: true,
      };
      const potionMarkup = renderToStaticMarkup(
        createElement(ItemPresentation, {
          item: potion,
          classId: 'warrior',
        }),
      );
      expect(potionMarkup).toContain('HP +6 회복');
      expect(potionMarkup).toContain('MP +3 회복');
      expect(potionMarkup).toContain('상태 이상 해제');

      const base = createNewRun('l1-preview-render', content, undefined, 'crypt_relic', 'ranger');
      const bow = {
        ...createBaseItemInstance(content.items.get('hunting_bow')!, 'render-bow'),
        kind: 'weapon',
        range: 7,
        rarity: 'rare',
      } satisfies EquipmentItemInstance;
      const preview = previewEquipmentChange(base.player, bow, content);
      const equipmentMarkup = renderToStaticMarkup(
        createElement(ItemPresentation, {
          item: bow,
          classId: 'ranger',
          preview,
        }),
      );
      expect(equipmentMarkup).toContain('희귀');
      expect(equipmentMarkup).toContain('원거리 위력');
      expect(equipmentMarkup).toContain('기본 사격 가능');
      expect(equipmentMarkup).not.toContain('종합 점수');

      const skill = {
        id: 'resource-test',
        name: '회전 강타',
        target: 'self' as const,
        range: 1,
        staminaCost: 5,
        manaCost: 0,
        hasResources: true,
      };
      const resourcePreview = {
        ...preview,
        before: { ...preview.before, skills: [skill] },
        after: {
          ...preview.after,
          skills: [{ ...skill, hasResources: false }],
        },
      };
      const resourceMarkup = renderToStaticMarkup(
        createElement(ItemPresentation, {
          item: bow,
          classId: 'ranger',
          preview: resourcePreview,
        }),
      );
      expect(resourceMarkup).toContain('회전 강타 자원 부족');
      expect(resourceMarkup).not.toContain('회전 강타 사용 가능');
    });
});
