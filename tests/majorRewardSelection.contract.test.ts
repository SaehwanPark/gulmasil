import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { buildContentPack } from '../src/content/schema.ts';
import { GameSession } from '../src/application/session.ts';
import {
  createBaseItemInstance,
  createEmptyMajorRewardHistory,
  getMajorRewardCandidateWeight,
  itemPerformanceSignature,
  recordMajorRewardClaim,
  selectMajorRewardCandidates,
} from '../src/engine/loot.ts';
import { createRng } from '../src/engine/rng.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';

/** 테스트 모듈 위치에서 기본 YAML 원문을 읽어 특정 보상 정의만 바꿀 수 있게 한다. */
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

describe('주요 보상 이력 및 후보 선택 계약', /** 보상 추첨 전의 이력·후보 가중치와 추첨 후의 확정·보존 조건을 대조한다. */ () => {
  it('새 런은 비어 있는 보상 이력을 명시적으로 시작한다',
    /** 과거 선택이 없는 새 탐험에 빈 이력의 각 항목이 명시됐는지 확인한다. */
    () => {
      const run = createNewRun('major-reward-history-seed', buildContentPack(loadBaseRaw()));

      expect('rewardHistory' in run).toBe(true);
      expect(Reflect.get(run, 'rewardHistory')).toEqual(createEmptyMajorRewardHistory());
    });

  it('보스 후보 풀 전체에서 직업에 맞는 후보를 선택한다',
    /** 직업 선호 장비를 후보 풀 뒤쪽에 두고도 보스 보상에 포함되는지 검사한다. */
    () => {
      const raw = loadBaseRaw();
      const enemyDoc = parse(raw.enemiesYaml) as {
        version: number;
        enemies: Array<Record<string, unknown>>;
      };
      const enemies = enemyDoc.enemies.map(/** 다른 적 정의는 유지한 채 심연의 감시자 후보만 교체한다. */ (enemy) =>
        enemy.id === 'abyss_warden'
          ? {
              ...enemy,
              bossRewardIds: [
                'iron_sword',
                'chain_mail',
                'apprentice_staff',
                'hunting_bow',
              ],
            }
          : enemy,
      );
      const content = buildContentPack({
        ...raw,
        enemiesYaml: stringify({ ...enemyDoc, enemies }),
      });
      const base = createNewRun(
        'major-reward-boss-pool-seed',
        content,
        undefined,
        'crypt_relic',
        'ranger',
      );
      const floor = base.floors[0]!;
      const boss = {
        ...floor.enemies[0]!,
        id: 'major-reward-boss',
        kind: 'abyss_warden',
        name: '보상 후보 검증 보스',
        pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
        hp: 1,
        maxHp: 1,
        defense: 0,
        isBoss: true,
      };
      const state = {
        ...base,
        floors: [
          {
            ...floor,
            map: {
              ...floor.map,
              tiles: floor.map.tiles.map(/** 보스와 교전할 인접 칸을 지형에서 확보한다. */ (row, y) =>
                row.map(/** 플레이어 바로 옆을 통행 가능한 바닥으로 조정한다. */ (tile, x) =>
                  y === base.player.pos.y && x === base.player.pos.x + 1
                    ? 'floor'
                    : tile,
                ),
              ),
            },
            enemies: [boss],
          },
          ...base.floors.slice(1),
        ],
      };

      const defeated = stepGame(state, { type: 'move', dir: 'e' }, content);

      expect(defeated.ok).toBe(true);
      if (!defeated.ok) return;
      expect(defeated.state.pendingBossReward?.choices).toHaveLength(3);
      expect(
        defeated.state.pendingBossReward?.choices.some(
          /** 사냥꾼이 쓸 수 있는 활이 실제 선택지에 들어왔는지 본다. */
          (item) => item.defId === 'hunting_bow'),
      ).toBe(true);
    });

  it('성능 서명은 인스턴스 표시는 무시하고 옵션과 효과는 구분한다',
    /** 표시용 차이와 실제 능력·발동 차이를 나눠 성능 서명의 동일 여부를 비교한다. */
    () => {
      const content = buildContentPack(loadBaseRaw());
      const base = createBaseItemInstance(content.items.get('hunting_bow')!, 'first-id');
      const first = {
        ...base,
        name: '표시명 A',
        description: '설명 A',
        affixIds: ['keen', 'swift'],
        rangedPowerBonus: 4,
      };
      const samePerformance = {
        ...first,
        id: 'second-id',
        name: '표시명 B',
        description: '설명 B',
        affixIds: ['swift', 'keen'],
      };

      expect(itemPerformanceSignature(first)).toBe(
        itemPerformanceSignature(samePerformance),
      );
      expect(
        itemPerformanceSignature({ ...samePerformance, shootPierceCount: 1 }),
      ).not.toBe(itemPerformanceSignature(first));
      expect(
        itemPerformanceSignature({ ...samePerformance, affixIds: ['new-option'] }),
      ).not.toBe(itemPerformanceSignature(first));
    });

  it('가장 강한 반복 억제만 적용하고 전술 차이가 불확실한 후보는 보존한다',
    /** 낮은 수치와 반복 성능의 불이익이 중첩되지 않고 관통 같은 차별점은 유지되는지 본다. */
    () => {
      const content = buildContentPack(loadBaseRaw());
      const run = createNewRun('reward-weight-seed', content, undefined, 'crypt_relic', 'ranger');
      const bow = createBaseItemInstance(content.items.get('hunting_bow')!, 'owned-bow');
      const strongBow = {
        ...bow,
        attackBonus: 8,
        rangedPowerBonus: 8,
        affixIds: ['strong'],
      };
      const weakBow = {
        ...strongBow,
        id: 'weak-bow',
        attackBonus: 1,
        rangedPowerBonus: 1,
        affixIds: ['weak'],
      };
      const player = { ...run.player, equippedWeapon: strongBow };
      const history = createEmptyMajorRewardHistory();
      /** 현재 활과 보상 출처를 고정해 후보 자체의 변화만 비교한다. */
      const weight = (candidate: typeof weakBow) =>
        getMajorRewardCandidateWeight({
          candidate,
          player,
          content,
          rewardHistory: history,
          source: 'boss',
        });
      /** 성능이 같은 장비를 출처별로 제시해 중복 억제 강도를 비교한다. */
      const repeatedWeightForSource = (
        source: 'floor' | 'elite' | 'chest' | 'encounter' | 'quest' | 'boss',
      ) =>
        getMajorRewardCandidateWeight({
          candidate: { ...strongBow, id: `repeat-${source}` },
          player,
          content,
          rewardHistory: history,
          source,
        });

      expect(weight(weakBow)).toBeCloseTo(0.25 ** 1.2);
      expect(weight({ ...strongBow, id: 'same-performance' })).toBeCloseTo(0.1 ** 1.2);
      expect(
        weight({ ...weakBow, shootPierceCount: 1, affixIds: ['piercing'] }),
      ).toBe(1);
      expect(repeatedWeightForSource('floor')).toBeGreaterThan(
        repeatedWeightForSource('elite'),
      );
      expect(repeatedWeightForSource('elite')).toBeGreaterThan(
        repeatedWeightForSource('chest'),
      );
      expect(repeatedWeightForSource('chest')).toBeGreaterThan(
        repeatedWeightForSource('encounter'),
      );
      expect(repeatedWeightForSource('encounter')).toBeGreaterThan(
        repeatedWeightForSource('quest'),
      );
      expect(repeatedWeightForSource('quest')).toBeGreaterThan(
        repeatedWeightForSource('boss'),
      );

      const unique = createBaseItemInstance(
        content.items.get('ga_storm_longbow')!,
        'new-unique',
      );
      const newUniqueWeight = getMajorRewardCandidateWeight({
        candidate: unique,
        player: run.player,
        content,
        rewardHistory: history,
        source: 'boss',
      });
      const acquiredUniqueWeight = getMajorRewardCandidateWeight({
        candidate: unique,
        player: run.player,
        content,
        rewardHistory: {
          ...history,
          acquired: [
            {
              defId: unique.defId,
              signature: itemPerformanceSignature(unique),
              isUnique: true,
            },
          ],
        },
        source: 'boss',
      });
      const previouslyPresentedWeight = getMajorRewardCandidateWeight({
        candidate: unique,
        player: run.player,
        content,
        rewardHistory: {
          ...history,
          presentedSignatures: [itemPerformanceSignature(unique)],
        },
        source: 'boss',
      });
      expect(newUniqueWeight).toBeCloseTo(1.5 ** 1.2);
      expect(acquiredUniqueWeight).toBeCloseTo(0.05 ** 1.2);
      expect(previouslyPresentedWeight).toBeCloseTo(0.6 ** 1.2);
    });

  it('작은 후보 풀에서도 시드 결과와 역할 다양성을 재현하고 후보를 확정한다',
    /** 제한된 보상 풀에서 같은 시드의 역할 구성과 성능 중복, 확정 결과를 비교한다. */
    () => {
      const content = buildContentPack(loadBaseRaw());
      const player = createNewRun(
        'reward-choice-seed',
        content,
        undefined,
        'crypt_relic',
        'ranger',
      ).player;
      const params = {
        rng: createRng('reward-choice-seed'),
        content,
        poolIds: ['iron_sword', 'hunting_bow', 'apprentice_staff', 'chain_mail', 'iron_sword'],
        progressionStage: 3,
        count: 3,
        classId: 'ranger',
        idPrefix: 'stable-choice',
        player,
        rewardHistory: createEmptyMajorRewardHistory(),
        source: 'encounter' as const,
      };

      const first = selectMajorRewardCandidates(params);
      const second = selectMajorRewardCandidates(params);
      const roleKeys = first.choices.map(/** 무기는 유형, 방어구는 무게에 따라 전술 역할을 구분한다. */ (item) =>
        item.kind === 'weapon'
          ? `weapon:${item.weaponType}`
          : item.kind === 'armor'
            ? `armor:${item.armorWeight}`
            : item.kind,
      );

      expect(first.choices.map(
        /** 첫 추첨 후보를 제시 순서대로 성능 서명으로 바꾼다. */
        (item) => itemPerformanceSignature(item))).toEqual(
        second.choices.map(/** 재실행에서 같은 성능과 순서가 나왔는지 대조한다. */ (item) => itemPerformanceSignature(item)),
      );
      expect(new Set(first.choices.map(itemPerformanceSignature)).size).toBe(
        first.choices.length,
      );
      expect(first.choices.some(
        /** 작은 풀에도 선호하는 사냥 활이 포함되는지 확인한다. */
        (item) => item.defId === 'hunting_bow')).toBe(true);
      expect(new Set(roleKeys).size).toBe(3);

      const repeatedOnly = selectMajorRewardCandidates({
        ...params,
        rng: createRng('all-repeats-seed'),
        poolIds: ['hunting_bow'],
        player: {
          ...player,
          equippedWeapon: createBaseItemInstance(
            content.items.get('hunting_bow')!,
            'already-owned-bow',
          ),
        },
      });
      expect(repeatedOnly.choices).toHaveLength(1);
      expect(repeatedOnly.choices[0]?.defId).toBe('hunting_bow');
    });

  it('구형 저장은 확인 가능한 현재 보유품만 활용하고 과거 획득 이력을 만들지 않는다',
    /** 이력이 없는 구형 저장에서 보유품만 중복 판정에 쓰이고 과거 획득 기록은 추가되지 않는지 본다. */
    () => {
      const content = buildContentPack(loadBaseRaw());
      const run = createNewRun('old-reward-save-seed', content);
      const owned = createBaseItemInstance(content.items.get('hunting_bow')!, 'old-owned-bow');
      const stateWithOwnedItem = {
        ...run,
        player: {
          ...run.player,
          inventory: [...run.player.inventory, owned],
        },
      };
      const { rewardHistory: _history, ...oldState } = stateWithOwnedItem;
      const loaded = deserializeSave(JSON.stringify(oldState));

      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.state.rewardHistory).toEqual(createEmptyMajorRewardHistory());
      expect(loaded.state.player.inventory.some(
        /** 이관 후 현재 가방의 보유 장비를 ID로 확인한다. */
        (item) => item.id === owned.id)).toBe(true);
      expect(
        getMajorRewardCandidateWeight({
          candidate: { ...owned, id: 'new-instance' },
          player: loaded.state.player,
          content,
          rewardHistory: loaded.state.rewardHistory!,
          source: 'boss',
        }),
      ).toBeCloseTo(0.1 ** 1.2);
    });

  it('획득·제시·미선택 이력을 기록하고 크기를 제한한다',
    /** 획득·제시·거절 이력의 상한을 넘겨 최근 기록이 보존되는지 검사한다. */
    () => {
      const content = buildContentPack(loadBaseRaw());
      const def = content.items.get('iron_sword')!;
      let history = createEmptyMajorRewardHistory();
      let lastDeclined = '';
      for (let idx = 0; idx < 65; idx += 1) {
        const chosen = {
          ...createBaseItemInstance(def, `chosen-${idx}`),
          attackBonus: idx + 1,
        };
        const declined = {
          ...createBaseItemInstance(def, `declined-${idx}`),
          attackBonus: idx + 101,
        };
        lastDeclined = itemPerformanceSignature(declined);
        history = recordMajorRewardClaim(
          history,
          { bossId: `offer-${idx}`, bossName: '보상', choices: [chosen, declined] },
          chosen,
        );
      }

      expect(history.acquired).toHaveLength(64);
      expect(history.declinedSignatures).toHaveLength(64);
      expect(history.declinedSignatures.at(-1)).toBe(lastDeclined);
    });

  it('위험 보상은 적 처치 전 숨기고 저장·복원 후에도 후속 후보를 보존한다',
    /** 위험 조우의 예약된 보상이 조건을 만족하기 전에는 숨고 복원 뒤에도 바뀌지 않는지 본다. */
    () => {
      const raw = loadBaseRaw();
      const scenarioDoc = parse(raw.scenariosYaml) as {
        version: number;
        scenarios: Array<Record<string, unknown>>;
        encounters: Array<Record<string, unknown>>;
      };
      const riskEncounter = {
        id: 'major_reward_risk_contract',
        name: '수호자의 보물',
        description: '수호자를 물리친 뒤 보상을 고릅니다.',
        targetFloor: 1,
        choices: [
          {
            id: 'challenge',
            label: '수호자와 싸운다',
            hpCost: 0,
            staminaCost: 0,
            spawnEnemyIds: ['skeleton'],
            rewardPoolIds: ['iron_sword', 'hunting_bow', 'apprentice_staff'],
            rewardCount: 3,
            xpReward: 0,
          },
        ],
      };
      const content = buildContentPack({
        ...raw,
        scenariosYaml: stringify({
          version: scenarioDoc.version,
          scenarios: [
            ...scenarioDoc.scenarios,
            {
              id: 'major_reward_risk_run',
              name: '수호자 보상 계약',
              description: '위험 조우 후 보상 대기',
              totalFloors: 2,
              relicRequired: false,
              relicFloor: 2,
              relicName: '인장',
              encounterIds: [riskEncounter.id],
            },
          ],
          encounters: [...scenarioDoc.encounters, riskEncounter],
        }),
      });
      const base = createNewRun(
        'major-reward-risk-seed',
        content,
        undefined,
        'major_reward_risk_run',
      );
      const floor = base.floors[0]!;
      const encounter = floor.encounters.find(
        /** 실제 층에 놓인 위험 조우를 정의 ID로 찾는다. */
        (entry) => entry.defId === riskEncounter.id,
      )!;
      const atEncounter = {
        ...base,
        player: { ...base.player, pos: { ...encounter.pos }, maxHp: 500, hp: 500 },
        floors: [
          { ...floor, enemies: [] },
          ...base.floors.slice(1),
        ],
      };
      const activated = stepGame(atEncounter, { type: 'interact', choiceId: 'challenge' }, content);

      expect(activated.ok).toBe(true);
      if (!activated.ok) return;
      expect(activated.state.pendingBossReward).toBeUndefined();
      expect(activated.state.pendingMajorRewards).toHaveLength(1);
      expect(activated.state.pendingMajorRewards?.[0]?.requiredEnemyIds).toHaveLength(1);
      const session = new GameSession(
        'major-reward-risk-seed',
        content,
        undefined,
        'major_reward_risk_run',
      );
      const restoredSession = session.loadSave(serializeSave(activated.state));
      expect(restoredSession.ok).toBe(true);
      if (!restoredSession.ok) return;
      const hiddenObservation = session.observe();
      expect(hiddenObservation.pendingBossReward).toBeNull();
      expect('pendingMajorRewards' in hiddenObservation).toBe(false);
      const requiredEnemyId = activated.state.pendingMajorRewards?.[0]?.requiredEnemyIds?.[0];
      expect(
        activated.state.floors[0]?.enemies.some(
          /** 보상을 잠그는 필수 적이 살아 있는지 검사한다. */
          (enemy) => enemy.id === requiredEnemyId && enemy.hp > 0,
        ),
      ).toBe(true);
      const secondFloor = activated.state.floors[1]!;
      const waitedOnAnotherFloor = stepGame(
        {
          ...activated.state,
          currentFloor: 2,
          player: { ...activated.state.player, pos: secondFloor.map.startPos },
          floors: [activated.state.floors[0]!, { ...secondFloor, enemies: [] }],
        },
        { type: 'wait' },
        content,
      );
      expect(waitedOnAnotherFloor.ok).toBe(true);
      if (!waitedOnAnotherFloor.ok) return;
      expect(waitedOnAnotherFloor.state.pendingBossReward).toBeUndefined();
      expect(waitedOnAnotherFloor.state.pendingMajorRewards).toHaveLength(1);
      const queuedChoices = activated.state.pendingMajorRewards?.[0]?.reward.choices.map(
        /** 저장 전 대기 중인 후속 후보 목록의 개체 ID를 기록한다. */
        (item) => item.id,
      );

      const currentRewardItem = createBaseItemInstance(
        content.items.get('iron_sword')!,
        'earlier-reward-item',
      );
      const loaded = deserializeSave(
        serializeSave({
          ...activated.state,
          pendingBossReward: {
            bossId: 'earlier-boss',
            bossName: '먼저 생성된 보상',
            choices: [currentRewardItem],
          },
        }),
      );
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(
        loaded.state.pendingMajorRewards?.[0]?.reward.choices.map(
          /** 복원 뒤에도 후속 후보의 ID와 순서가 바뀌지 않았는지 비교한다. */
          (item) => item.id),
      ).toEqual(queuedChoices);

      const clearedState = {
        ...loaded.state,
        floors: [
          { ...loaded.state.floors[0]!, enemies: [] },
          ...loaded.state.floors.slice(1),
        ],
      };
      const progressed = stepGame(clearedState, { type: 'wait' }, content);
      expect(progressed.ok).toBe(true);
      if (!progressed.ok) return;
      expect(progressed.state.pendingBossReward?.bossId).toBe('earlier-boss');
      expect(progressed.state.pendingMajorRewards).toHaveLength(1);

      const claimedEarlier = stepGame(
        progressed.state,
        { type: 'claim_boss_reward', itemId: currentRewardItem.id },
        content,
      );
      expect(claimedEarlier.ok).toBe(true);
      if (!claimedEarlier.ok) return;
      expect(claimedEarlier.state.pendingBossReward?.bossId).toBe(encounter.id);
      expect(claimedEarlier.state.pendingMajorRewards).toBeUndefined();

      const riskItemId = claimedEarlier.state.pendingBossReward!.choices[0]!.id;
      const claimedRisk = stepGame(
        claimedEarlier.state,
        { type: 'claim_boss_reward', itemId: riskItemId },
        content,
      );
      expect(claimedRisk.ok).toBe(true);
      if (!claimedRisk.ok) return;
      expect(claimedRisk.state.pendingBossReward).toBeUndefined();
      expect(claimedRisk.state.rewardHistory?.acquired).toHaveLength(2);
      expect(claimedRisk.state.rewardHistory?.declinedSignatures.length).toBe(2);
    });
});
