import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  buildContentPack,
  ContentValidationError,
} from '../src/content/schema.ts';
import {
  createNewRun,
  effectiveDefense,
  getCurrentFloorState,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('Phase 2 전술적 깊이 및 데이터 콘텐츠 계약',
  /** 기술 정의의 유효성과 실제 시전에서의 자원·시야·상태 효과를 연결해 검사한다. */
  () => {
    it('누락된 상태 이상 참조나 호환되지 않는 타겟-효과 조합을 소스/필드 컨텍스트와 함께 거부한다',
      /** 잘못된 상태 참조와 자기 대상 밀치기를 구분하고 원본 파일과 잘못된 필드가 남는지 본다. */
      () => {
        const baseStatuses = `
version: 1
statuses:
  - id: burning
    name: 화상
    description: 매 턴 피해
    preventsAction: false
    damagePerTurn: 3
    defenseBonus: 0
`;
        const baseEnemies = `
version: 1
enemies:
  - id: goblin
    name: 고블린
    maxHp: 10
    attack: 3
    defense: 0
    fovRadius: 6
    xpValue: 10
    minDepth: 1
    rangedRange: 0
    rangedDamage: 0
`;
        const baseItems = `
version: 1
items:
  - id: healing_potion
    name: 치유 물약
    kind: consumable
    healAmount: 10
    minDepth: 1
    description: 회복
`;
        const baseScenarios = `
version: 1
scenarios:
  - id: crypt_relic
    name: 테스트 시나리오
    description: 테스트
    totalFloors: 1
    relicFloor: 1
    relicName: 성배
    encounterIds: []
encounters: []
`;
        const baseClasses = `
version: 1
classes:
  - id: warrior
    name: 전사
    description: 테스트
    maxHp: 30
    maxStamina: 10
    maxMana: 5
    attack: 5
    defense: 1
    skillIds:
      - bad_skill
    startingItemIds: []
`;

        // 존재하지 않는 상태 이상 참조
        const missingStatusSkills = `
version: 1
skills:
  - id: bad_skill
    name: 오류 스킬
    description: 누락된 상태 참조
    target: ranged_enemy
    range: 4
    requiresLos: true
    cost: { stamina: 1, mana: 0 }
    cooldown: 1
    effects:
      - type: apply_status
        statusId: non_existent_status
        duration: 2
        probability: 1.0
`;
        expect(/** 등록되지 않은 상태 ID를 기술에 넣어 콘텐츠 구성 자체의 실패를 확인한다. */ () =>
          buildContentPack({
            statusesYaml: baseStatuses,
            skillsYaml: missingStatusSkills,
            enemiesYaml: baseEnemies,
            itemsYaml: baseItems,
            scenariosYaml: baseScenarios,
            classesYaml: baseClasses,
          }),
        ).toThrowError(ContentValidationError);

        try {
          buildContentPack({
            statusesYaml: baseStatuses,
            skillsYaml: missingStatusSkills,
            enemiesYaml: baseEnemies,
            itemsYaml: baseItems,
            scenariosYaml: baseScenarios,
            classesYaml: baseClasses,
          });
        } catch (err) {
          expect(err).toBeInstanceOf(ContentValidationError);
          const cve = err as ContentValidationError;
          expect(cve.sourceFile).toBe('skills.yaml');
          expect(cve.fieldPath).toContain('statusId');
        }

        // self 타겟에 knockback 사용 시 검증 오류
        const selfKnockbackSkills = `
version: 1
skills:
  - id: bad_self
    name: 자가 넉백
    description: 불가
    target: self
    range: 0
    requiresLos: false
    cost: { stamina: 1, mana: 0 }
    cooldown: 1
    effects:
      - type: knockback
        distance: 1
`;
        expect(/** 자기 자신을 밀치는 효과가 기술 조합 검증을 통과하는지 검사한다. */ () =>
          buildContentPack({
            statusesYaml: baseStatuses,
            skillsYaml: selfKnockbackSkills,
            enemiesYaml: baseEnemies,
            itemsYaml: baseItems,
            scenariosYaml: baseScenarios,
            classesYaml: baseClasses,
          }),
        ).toThrowError(ContentValidationError);
      });

    it('원거리 스킬(firebolt) 사용 시 마나/쿨다운이 적용되고 쿨다운 중 재사용은 거부된다',
      /** 화염탄을 한 번 사용한 뒤 자원·대기 변화를 읽고 곧바로 재시도를 거부하는지 확인한다. */
      () => {
        const base = createNewRun('skill-firebolt', content, 1, 'crypt_relic', 'pyromancer');
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0]!;

        // 시선과 사거리 내(3칸) 열린 바닥에 적과 플레이어를 배치한 결정적 픽스처
        const tiles = floor.map.tiles.map(/** 시전을 가로막을 지형을 정리하기 위해 타일 행을 복제한다. */ (r) => [...r]);
        for (let x = 2; x <= 6; x += 1) {
          tiles[5]![x] = 'floor';
        }
        const fixture: GameState = {
          ...base,
          player: { ...base.player, pos: { x: 2, y: 5 }, mana: 10 },
          floors: [
            {
              ...floor,
              map: { ...floor.map, tiles },
              enemies: [{ ...enemy, pos: { x: 5, y: 5 }, hp: 15, maxHp: 15 }],
            },
          ],
        };

        const res = stepGame(
          fixture,
          { type: 'use_skill', skillId: 'firebolt', target: { x: 5, y: 5 } },
          content,
        );
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        // 턴 말 마나 +1 자연 회복 포함: 10 - 4 + 1 = 7
        expect(res.state.player.mana).toBe(7);
        expect(res.state.player.cooldowns['firebolt']).toBe(2);
        expect(res.events.some(/** 자원 소모와 함께 기술 사용 사건이 남는지 확인한다. */ (e) => e.type === 'skill_used')).toBe(true);

        // 쿨다운 중 재사용 -> 거부 & 턴 미소비
        const rejected = stepGame(
          res.state,
          { type: 'use_skill', skillId: 'firebolt', target: { x: 5, y: 5 } },
          content,
        );
        expect(rejected.ok).toBe(false);
        if (!rejected.ok) {
          expect(rejected.reason).toBe('skill_on_cooldown');
        }
      });

    it('벽 너머 적에게 원거리 스킬 시전 시 시선(LOS) 차단으로 거부된다',
      /** 사거리 안에 적을 두고 벽 하나로 시야 차단 거부를 재현한다. */
      () => {
        const base = createNewRun('los-check', content, 1, 'crypt_relic', 'pyromancer');
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0]!;
        const tiles = floor.map.tiles.map(/** 차단 벽을 세우기 전에 지형 행을 원본과 분리한다. */ (r) => [...r]);
        tiles[5]![2] = 'floor';
        tiles[5]![3] = 'wall';
        tiles[5]![4] = 'floor';

        const fixture: GameState = {
          ...base,
          player: { ...base.player, pos: { x: 2, y: 5 } },
          floors: [
            {
              ...floor,
              map: { ...floor.map, tiles },
              enemies: [{ ...enemy, pos: { x: 4, y: 5 } }],
            },
          ],
        };

        const res = stepGame(
          fixture,
          { type: 'use_skill', skillId: 'firebolt', target: { x: 4, y: 5 } },
          content,
        );
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.reason).toBe('no_line_of_sight');
        }
      });

    it('방패 밀치기(shield_bash) 넉백으로 적을 화염 함정(fire_trap)에 밀어넣으면 지형 효과가 발동한다',
      /** 밀쳐낸 적의 착지 칸에서 지형 피해와 화상이 적용되는지 확인한다. */
      () => {
        const base = createNewRun('knockback-trap', content, 1);
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0]!;
        const tiles = floor.map.tiles.map(/** 밀침과 착지 칸을 설정할 타일 배열을 복사한다. */ (r) => [...r]);
        tiles[5]![2] = 'floor';
        tiles[5]![3] = 'floor';
        tiles[5]![4] = 'fire_trap';

        const fixture: GameState = {
          ...base,
          player: { ...base.player, pos: { x: 2, y: 5 } },
          floors: [
            {
              ...floor,
              map: { ...floor.map, tiles },
              enemies: [{ ...enemy, pos: { x: 3, y: 5 }, hp: 20, maxHp: 20 }],
            },
          ],
        };

        const res = stepGame(
          fixture,
          { type: 'use_skill', skillId: 'shield_bash', target: { x: 3, y: 5 } },
          content,
        );
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        const kbEvent = res.events.find(/** 실제 착지 좌표를 확인할 밀침 사건을 찾는다. */ (e) => e.type === 'knocked_back');
        expect(kbEvent).toBeDefined();
        if (kbEvent?.type === 'knocked_back') {
          expect(kbEvent.to).toEqual({ x: 4, y: 5 });
        }
        expect(res.events.some(
          /** 강제 이동에 따른 함정 발동이 사건으로 남는지 확인한다. */
          (e) => e.type === 'terrain_triggered')).toBe(true);
        const movedEnemy = getCurrentFloorState(res.state).enemies[0]!;
        expect(movedEnemy.statuses.some(/** 밀려난 적에게 화상 상태가 추가됐는지 본다. */ (s) => s.statusId === 'burning')).toBe(true);
      });

    it('철벽 방어(iron_guard) 상태 이상은 방어력을 증가시키고 턴 경과 후 만료된다',
      /** 방어 기술을 쓰기 전과 지속 중, 만료 후의 유효 방어력을 대조한다. */
      () => {
        const base = createNewRun('shielded-check', content, 1);
        const floor = getCurrentFloorState(base);
        const noEnemies: GameState = {
          ...base,
          floors: [{ ...floor, enemies: [] }],
        };

        const used = stepGame(
          noEnemies,
          { type: 'use_skill', skillId: 'iron_guard' },
          content,
        );
        expect(used.ok).toBe(true);
        if (!used.ok) return;

        expect(effectiveDefense(used.state.player, content)).toBe(
          effectiveDefense(noEnemies.player, content) + 3,
        );

        const w1 = stepGame(used.state, { type: 'wait' }, content);
        expect(w1.ok).toBe(true);
        if (!w1.ok) return;
        const w2 = stepGame(w1.state, { type: 'wait' }, content);
        expect(w2.ok).toBe(true);
        if (!w2.ok) return;

        // 3턴 지속 후 만료
        expect(effectiveDefense(w2.state.player, content)).toBe(
          effectiveDefense(noEnemies.player, content),
        );
      });
  });
