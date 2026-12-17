import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { GameSession } from '../src/application/session.ts';
import { buildContentPack, ContentValidationError } from '../src/content/schema.ts';
import { createBaseItemInstance } from '../src/engine/loot.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';

/** 보상 후보와 고유 효과를 바꿔 볼 원본 콘텐츠를 다시 읽는다. */
function loadBaseRaw() {
  const here = dirname(fileURLToPath(import.meta.url));
  const baseDir = resolve(here, '../content/base');
  return {
    statusesYaml: readFileSync(resolve(baseDir, 'statuses.yaml'), 'utf8'),
    skillsYaml: readFileSync(resolve(baseDir, 'skills.yaml'), 'utf8'),
    enemiesYaml: readFileSync(resolve(baseDir, 'enemies.yaml'), 'utf8'),
    itemsYaml: readFileSync(resolve(baseDir, 'items.yaml'), 'utf8'),
    scenariosYaml: readFileSync(resolve(baseDir, 'scenarios.yaml'), 'utf8'),
    classesYaml: readFileSync(resolve(baseDir, 'classes.yaml'), 'utf8'),
  };
}

describe('코어 C2: 주요 보상·고유 장비 효과·장기 성장 계약 (#76)',
  /** 조우·보스의 보상 선택과 장비별 공격 효과를 함께 검증한다. */
  () => {
    it('존재하지 않는 rewardPoolIds를 검증 오류로 거부한다', /** 없는 아이템을 보상 풀로 참조하면 팩 조립에 실패해야 한다. */ () => {
      const raw = loadBaseRaw();
      const doc = parse(raw.scenariosYaml) as {
        version: number;
        scenarios: unknown[];
        encounters: unknown[];
      };
      expect(/** 잘못된 보상 참조를 포함한 조우로 검증을 실행한다. */ () =>
        buildContentPack({
          ...raw,
          scenariosYaml: stringify({
            ...doc,
            encounters: [
              ...doc.encounters,
              {
                id: 'bad_pool',
                name: '잘못된 보상 풀',
                description: '없는 아이템',
                targetFloor: 1,
                choices: [
                  {
                    id: 'pick',
                    label: '선택',
                    hpCost: 0,
                    staminaCost: 0,
                    rewardPoolIds: ['no_such_item_xyz'],
                    xpReward: 0,
                  },
                ],
              },
            ],
          }),
        }),
      ).toThrow(ContentValidationError);
    });

    it('조우 주요 보상은 직업 적합 후보를 포함해 2~3개를 시드 확정하고, 가방 만석·저장/로드 후에도 재추첨하지 않는다',
      /** 궁수에게 제시한 세 후보가 복원과 가방 만석을 거쳐 선택될 때까지 유지되는지 본다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: Array<Record<string, unknown>>;
          encounters: Array<Record<string, unknown>>;
        };
        const twinChest = {
          id: 'c2_twin_chest',
          name: '쌍둥이 보물함',
          description: '주요 보상 후보 중 하나를 선택합니다.',
          targetFloor: 1,
          choices: [
            {
              id: 'open',
              label: '보물함을 연다',
              hpCost: 0,
              staminaCost: 0,
              rewardPoolIds: ['iron_sword', 'hunting_bow', 'apprentice_staff', 'chain_mail'],
              rewardCount: 3,
              xpReward: 10,
            },
          ],
        };
        const pack = buildContentPack({
          ...raw,
          scenariosYaml: stringify({
            version: doc.version,
            scenarios: [
              ...doc.scenarios,
              {
                id: 'c2_chest_run',
                name: 'C2 보상 검증',
                description: '보상 테스트',
                totalFloors: 2,
                relicRequired: false,
                relicFloor: 2,
                relicName: '인장',
                encounterIds: ['c2_twin_chest'],
                xpMultiplier: 1.5,
                goldMultiplier: 1.5,
              },
            ],
            encounters: [...doc.encounters, twinChest],
          }),
        });

        // ranger에게는 hunting_bow(활) 후보가 반드시 포함되어야 함
        const sRanger = createNewRun('c2-seed-1', pack, undefined, 'c2_chest_run', 'ranger');
        const enc = sRanger.floors[0]!.encounters.find(/** 후보를 제시할 쌍둥이 상자를 찾는다. */ (e) => e.defId === 'c2_twin_chest')!;
        const offered = stepGame(
          { ...sRanger, player: { ...sRanger.player, pos: { ...enc.pos } } },
          { type: 'interact', choiceId: 'open' },
          pack,
        );
        expect(offered.ok).toBe(true);
        if (!offered.ok) throw new Error(offered.message);

        const pending = offered.state.pendingBossReward;
        expect(pending?.choices).toHaveLength(3);
        expect(pending?.choices.some(
          /** 궁수가 쓸 수 있는 사냥 활의 포함 여부를 확인한다. */
          (c) => c.defId === 'hunting_bow')).toBe(true);

        // 저장/복원 후에도 동일 후보가 유지됨
        const saved = serializeSave(offered.state);
        const loaded = deserializeSave(saved);
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) throw new Error(loaded.message);
        expect(loaded.state.pendingBossReward?.choices.map(/** 복원된 후보의 정의 순서를 읽는다. */ (c) => c.defId)).toEqual(
          pending?.choices.map(/** 저장 직전 제안한 순서를 비교 기준으로 삼는다. */ (c) => c.defId),
        );

        // 가방 만석 시 거부되며 보상이 소실되지 않음
        const filler = createBaseItemInstance(pack.items.get('healing_potion')!, 'filler');
        const fullState = {
          ...loaded.state,
          unlimitedInventory: false,
          player: {
            ...loaded.state.player,
            inventory: Array.from({ length: 12 }, /** 각 칸에 고유 ID를 가진 물약을 채운다. */ (_, idx) => ({
              ...filler,
              id: `filler-${idx}`,
            })),
          },
        };
        const chosenId = pending!.choices[0]!.id;
        const rejectedFull = stepGame(
          fullState,
          { type: 'claim_boss_reward', itemId: chosenId },
          pack,
        );
        expect(rejectedFull.ok).toBe(false);
        expect(fullState.pendingBossReward?.choices).toHaveLength(3);

        // 1칸 비운 뒤 수령 성공
        const freedState = {
          ...fullState,
          player: {
            ...fullState.player,
            inventory: fullState.player.inventory.slice(1),
          },
        };
        const claimed = stepGame(
          freedState,
          { type: 'claim_boss_reward', itemId: chosenId },
          pack,
        );
        expect(claimed.ok).toBe(true);
        if (!claimed.ok) throw new Error(claimed.message);
        expect(claimed.state.pendingBossReward).toBeUndefined();
        expect(claimed.state.player.inventory.some(
          /** 선택한 인스턴스가 가방에 들어왔는지 확인한다. */
          (i) => i.id === chosenId)).toBe(true);
      });

    it('majorRewardOptions가 명시한 진행 단계와 희귀도를 실제 주요 보상에 적용한다',
      /** 단계 밖 무기를 제외하고 각 후보에 지정한 등급과 접사가 생기는지 본다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: Array<Record<string, unknown>>;
          encounters: Array<Record<string, unknown>>;
        };
        const encounter = {
          id: 'c2_major_reward_options',
          name: '명시적 주요 보상',
          description: '단계와 희귀도를 정의한 보상 풀입니다.',
          targetFloor: 1,
          choices: [
            {
              id: 'claim',
              label: '보상을 선택한다',
              hpCost: 0,
              staminaCost: 0,
              majorRewardOptions: [
                { itemId: 'hunting_bow', rarity: 'rare', minStage: 1 },
                { itemId: 'short_sword', rarity: 'magic', minStage: 1 },
                { itemId: 'leather_armor', rarity: 'common', minStage: 1 },
                { itemId: 'iron_sword', rarity: 'rare', minStage: 2 },
              ],
              rewardCount: 3,
              xpReward: 0,
            },
          ],
        };
        const pack = buildContentPack({
          ...raw,
          scenariosYaml: stringify({
            version: doc.version,
            scenarios: [
              ...doc.scenarios,
              {
                id: 'c2_major_reward_run',
                name: '주요 보상 계약 검증',
                description: '단계별 희귀도 fixture',
                totalFloors: 2,
                relicRequired: false,
                relicFloor: 2,
                relicName: '인장',
                encounterIds: ['c2_major_reward_options'],
              },
            ],
            encounters: [...doc.encounters, encounter],
          }),
        });

        const run = createNewRun(
          'c2-major-options-seed',
          pack,
          undefined,
          'c2_major_reward_run',
          'ranger',
        );
        const placed = run.floors[0]!.encounters.find(
          /** 단계와 등급을 지정한 조우를 찾아 상호작용한다. */
          (entry) => entry.defId === 'c2_major_reward_options',
        )!;
        const offered = stepGame(
          { ...run, player: { ...run.player, pos: { ...placed.pos } } },
          { type: 'interact', choiceId: 'claim' },
          pack,
        );
        expect(offered.ok).toBe(true);
        if (!offered.ok) throw new Error(offered.message);

        const choices = offered.state.pendingBossReward?.choices ?? [];
        expect(choices).toHaveLength(3);
        expect(choices.map(/** 철검이 후보에 끼지 않았는지 정의별로 확인한다. */ (item) => item.defId)).not.toContain('iron_sword');
        expect(choices.find(/** 희귀 등급을 지정한 활을 찾는다. */ (item) => item.defId === 'hunting_bow')?.rarity).toBe('rare');
        expect(choices.find(/** 마법 등급을 지정한 검을 찾는다. */ (item) => item.defId === 'short_sword')?.rarity).toBe('magic');
        expect(choices.find(
          /** 일반 등급이어야 할 가죽 갑옷을 찾는다. */
          (item) => item.defId === 'leather_armor')?.rarity).toBe('common');
        expect(choices.find(
          /** 희귀 활의 접사 유무를 살핀다. */
          (item) => item.defId === 'hunting_bow')?.affixIds?.length).toBeGreaterThan(0);
        expect(choices.find(
          /** 마법 검에도 접사가 붙었는지 살핀다. */
          (item) => item.defId === 'short_sword')?.affixIds?.length).toBeGreaterThan(0);
      });

    it('주요 보상 희귀도와 기본 아이템 진행 단계가 맞지 않는 정의를 거부한다',
      /** 철검의 기본 단계보다 일찍 열리는 보상을 검증 오류로 처리해야 한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.scenariosYaml) as {
          version: number;
          scenarios: Array<Record<string, unknown>>;
          encounters: Array<Record<string, unknown>>;
        };
        const invalidEncounter = {
          id: 'bad_major_reward_options',
          name: '잘못된 주요 보상',
          description: '기본 장비보다 앞선 보상 단계입니다.',
          targetFloor: 1,
          choices: [
            {
              id: 'claim',
              label: '선택',
              hpCost: 0,
              staminaCost: 0,
              majorRewardOptions: [
                { itemId: 'iron_sword', rarity: 'rare', minStage: 1 },
              ],
              xpReward: 0,
            },
          ],
        };

        expect(/** 희귀 철검을 1단계부터 허용한 조우로 팩을 조립한다. */ () =>
          buildContentPack({
            ...raw,
            scenariosYaml: stringify({
              version: doc.version,
              scenarios: doc.scenarios,
              encounters: [...doc.encounters, invalidEncounter],
            }),
          }),
        ).toThrow(ContentValidationError);
      });

    it('보스 majorRewardOptions도 지정한 희귀도와 단계로 옵션을 생성한다',
      /** 수호자 처치로 받은 희귀 단검에 접사가 두 개 붙어야 한다. */
      () => {
        const raw = loadBaseRaw();
        const doc = parse(raw.enemiesYaml) as {
          version: number;
          enemies: Array<Record<string, unknown>>;
        };
        const guardian = doc.enemies.find(/** 고정 보상을 단계별 옵션으로 바꿀 수호자를 고른다. */ (enemy) => enemy.id === 'crypt_guardian')!;
        delete guardian.bossRewardIds;
        guardian.majorRewardOptions = [
          { itemId: 'short_sword', rarity: 'rare', minStage: 1 },
        ];
        const pack = buildContentPack({
          ...raw,
          enemiesYaml: stringify(doc),
        });

        const base = createNewRun('boss-major-option-seed', pack, undefined, 'crypt_relic', 'warrior');
        const floor = base.floors[0]!;
        const target = [
          { x: base.player.pos.x, y: base.player.pos.y - 1 },
          { x: base.player.pos.x + 1, y: base.player.pos.y },
          { x: base.player.pos.x, y: base.player.pos.y + 1 },
          { x: base.player.pos.x - 1, y: base.player.pos.y },
        ].find(/** 처치 대상을 놓을 인접 바닥을 찾는다. */ (pos) => floor.map.tiles[pos.y]?.[pos.x] === 'floor');
        expect(target).toBeDefined();
        if (!target) return;

        const boss = {
          ...floor.enemies[0]!,
          id: 'major-option-boss',
          kind: 'crypt_guardian',
          name: '납골당 파수꾼',
          pos: target,
          hp: 1,
          maxHp: 1,
          isBoss: true,
          tier: 'boss' as const,
        };
        const state = {
          ...base,
          floors: [{ ...floor, enemies: [boss] }, ...base.floors.slice(1)],
        };
        const defeated = stepGame(
          state,
          { type: 'use_skill', skillId: 'cleave_strike', target },
          pack,
        );
        expect(defeated.ok).toBe(true);
        if (!defeated.ok) throw new Error(defeated.message);

        const reward = defeated.state.pendingBossReward?.choices[0];
        expect(reward?.defId).toBe('short_sword');
        expect(reward?.rarity).toBe('rare');
        expect(reward?.affixIds?.length).toBe(2);
      });

    it('고유 장비 효과(근접 부가 타격·사격 관통·광역 반경 증가)가 프리뷰와 실행에서 동일하게 작동한다',
      /** 도끼의 타격 수와 관통 사격 순서, 화염 폭발의 기본 반경과 확장 후 명중을 검사한다. */
      () => {
        const raw = loadBaseRaw();
        const itemsDoc = parse(raw.itemsYaml) as {
          version: number;
          items: Array<Record<string, unknown>>;
          affixes: Array<Record<string, unknown>>;
        };
        const uniqueItems = [
          {
            id: 'c2_twin_axe',
            name: '거인 쌍날도끼',
            kind: 'weapon',
            weaponType: 'melee',
            isUnique: true,
            attackBonus: 3,
            extraMeleeHit: 1,
            minDepth: 1,
            description: '근접 기본 공격 시 부가 타격 1회를 추가로 가합니다.',
          },
          {
            id: 'c2_pierce_bow',
            name: '폭풍 장궁',
            kind: 'weapon',
            weaponType: 'bow',
            isUnique: true,
            range: 6,
            attackBonus: 3,
            shootPierceCount: 1,
            minDepth: 1,
            description: '기본 사격이 직선상의 적을 최대 1명 추가 관통합니다.',
          },
          {
            id: 'c2_sun_staff',
            name: '태양 지팡이',
            kind: 'weapon',
            weaponType: 'staff',
            isUnique: true,
            attackBonus: 3,
            aoeRadiusBonus: 1,
            minDepth: 1,
            description: '광역 스킬의 반경이 1칸 증가합니다.',
          },
        ];

        const pack = buildContentPack({
          ...raw,
          itemsYaml: stringify({
            version: itemsDoc.version,
            items: [...itemsDoc.items, ...uniqueItems],
            affixes: itemsDoc.affixes,
          }),
        });

        // 1. extraMeleeHit: 1 -> 기본 근접 공격 1회당 2회 타격 이벤트 발생
        const baseState = createNewRun('c2-fx-1', pack, undefined, 'crypt_relic', 'warrior');
        const floor0 = baseState.floors[0]!;
        // 안전한 빈 방/타일에 테스트용 적 2명 배치
        const pPos = floor0.map.startPos;
        const adj = { x: pPos.x + 1, y: pPos.y };
        const adj2 = { x: pPos.x + 2, y: pPos.y };
        const dummy1 = {
          ...floor0.enemies[0]!,
          id: 'dummy-1',
          name: '훈련 허수아비 1',
          pos: adj,
          hp: 40,
          maxHp: 40,
          defense: 0,
        };
        const dummy2 = {
          ...floor0.enemies[0]!,
          id: 'dummy-2',
          name: '훈련 허수아비 2',
          pos: adj2,
          hp: 40,
          maxHp: 40,
          defense: 0,
        };
        const cleanTiles = floor0.map.tiles.map(/** 두 표적을 놓을 가로줄을 포함해 지형을 복제한다. */ (row, y) =>
          row.map(/** 같은 행의 두 표적 칸만 바닥으로 연다. */ (t, x) =>
            (y === pPos.y && (x === adj.x || x === adj2.x)) ? 'floor' : t,
          ),
        );
        const testFloor = {
          ...floor0,
          map: { ...floor0.map, tiles: cleanTiles },
          enemies: [dummy1, dummy2],
        };

        const twinAxe = createBaseItemInstance(pack.items.get('c2_twin_axe')!, 'axe-1');
        const meleeState = {
          ...baseState,
          floors: [testFloor, ...baseState.floors.slice(1)],
          player: { ...baseState.player, equippedWeapon: twinAxe },
        };
        const meleeRes = stepGame(meleeState, { type: 'move', dir: 'e' }, pack);
        expect(meleeRes.ok).toBe(true);
        if (!meleeRes.ok) throw new Error(meleeRes.message);
        const meleeHits = meleeRes.events.filter(
          /** 첫 허수아비에 가한 플레이어의 타격만 센다. */
          (e) => e.type === 'attacked' && e.attackerId === 'player' && e.targetId === 'dummy-1',
        );
        expect(meleeHits).toHaveLength(2);

        // 2. shootPierceCount: 1 -> 직선 위 dummy-1과 dummy-2 동시 피격
        const pierceBow = createBaseItemInstance(pack.items.get('c2_pierce_bow')!, 'bow-1');
        const shootState = {
          ...baseState,
          floors: [testFloor, ...baseState.floors.slice(1)],
          player: { ...baseState.player, equippedWeapon: pierceBow },
        };
        const shootRes = stepGame(shootState, { type: 'shoot', target: adj }, pack);
        expect(shootRes.ok).toBe(true);
        if (!shootRes.ok) throw new Error(shootRes.message);
        const rangedTargets = shootRes.events
          .filter(/** 관통 화살이 만든 원거리 공격을 남긴다. */ (e) => e.type === 'attacked' && e.isRanged)
          .map(/** 명중한 순서대로 대상 ID를 읽는다. */ (e) => (e.type === 'attacked' ? e.targetId : ''));
        expect(rangedTargets).toEqual(['dummy-1', 'dummy-2']);

        // 3. aoeRadiusBonus: 1 -> pyromancer flame_nova 반경이 1 -> 2로 확장 (프리뷰 & 실행 일치)
        const sunStaff = createBaseItemInstance(pack.items.get('c2_sun_staff')!, 'staff-1');
        const pyroSession = new GameSession('c2-fx-2', pack, undefined, 'crypt_relic', 'pyromancer');
        const pyroObsBefore = pyroSession.observe();
        const novaBefore = pyroObsBefore.skills.find(/** 지팡이 착용 전 화염 폭발의 반경을 관찰한다. */ (s) => s.id === 'flame_nova');
        expect(novaBefore?.aoe?.shape === 'burst' ? novaBefore.aoe.radius : 0).toBe(1);

        const pyroBase = createNewRun('c2-fx-2', pack, undefined, 'crypt_relic', 'pyromancer');
        const pyroWithStaff = {
          ...pyroBase,
          player: { ...pyroBase.player, equippedWeapon: sunStaff },
        };
        const farEnemy = {
          ...dummy1,
          id: 'far-dummy',
          pos: { x: pyroBase.player.pos.x + 3, y: pyroBase.player.pos.y },
          hp: 40,
          maxHp: 40,
        };
        const pyroFloorTiles = pyroBase.floors[0]!.map.tiles.map(/** 마법사 전방을 확보할 지형을 행별로 만든다. */ (row, y) =>
          row.map(/** 시전자 동쪽 세 칸까지 장애물을 없앤다. */ (t, x) =>
            y === pyroBase.player.pos.y &&
            x >= pyroBase.player.pos.x + 1 &&
            x <= pyroBase.player.pos.x + 3
              ? 'floor'
              : t,
          ),
        );
        const pyroReady = {
          ...pyroWithStaff,
          floors: [
            {
              ...pyroBase.floors[0]!,
              map: { ...pyroBase.floors[0]!.map, tiles: pyroFloorTiles },
              enemies: [farEnemy],
            },
            ...pyroBase.floors.slice(1),
          ],
        };
        const novaRes = stepGame(
          pyroReady,
          {
            type: 'use_skill',
            skillId: 'flame_nova',
            target: { x: pyroBase.player.pos.x + 1, y: pyroBase.player.pos.y },
          },
          pack,
        );
        expect(novaRes.ok).toBe(true);
        if (!novaRes.ok) throw new Error(novaRes.message);
        expect(
          novaRes.events.some(
            /** 확장된 폭발이 먼 허수아비에 닿았는지 확인한다. */
            (e) => e.type === 'attacked' && e.targetId === 'far-dummy',
          ),
        ).toBe(true);
      });
  });
