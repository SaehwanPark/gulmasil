import { GameSession } from '../src/application/session.ts';
import { execFileSync } from 'node:child_process';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  buildContentPack,
  type ContentPack,
  type RawContentFiles,
} from '../src/content/schema.ts';
import {
  createBaseItemInstance,
  createEmptyMajorRewardHistory,
  itemPerformanceSignature,
  selectMajorRewardCandidates,
} from '../src/engine/loot.ts';
import { createRng } from '../src/engine/rng.ts';
import { ENGINE_VERSION } from '../src/engine/index.ts';
import {
  simulateRun,
  type PlaytestExperienceMetric,
  type PolicyName,
  type RunMetric,
} from './playtest.ts';

type Split = 'evaluation' | 'holdout';
type RepeatWeighting = 'normal' | 'uniform';
type ContentVariant = 'current' | 'l0-content';

const L0_CONTENT_REVISION = '2a5e41a';
const CONTENT_FILES = [
  'statuses.yaml',
  'skills.yaml',
  'enemies.yaml',
  'items.yaml',
  'scenarios.yaml',
  'classes.yaml',
] as const;

interface QaRun {
  readonly contentVariant: ContentVariant;
  readonly scenarioId: string;
  readonly split: Split;
  readonly repeatWeighting: RepeatWeighting;
  readonly forgeEnabled: boolean;
  readonly run: RunMetric;
}

interface Quantiles {
  readonly q1: number;
  readonly median: number;
  readonly q3: number;
}

type MutableExperience = {
  -readonly [Key in keyof PlaytestExperienceMetric]: number;
};

const SCENARIOS = ['golden_abyss', 'forgotten_kingdom', 'seven_citadels'] as const;
const CLASSES = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'] as const;
const POLICIES: readonly PolicyName[] = [
  'aggressive',
  'defensive',
  'exploration_focused',
];
const REPEAT_WEIGHTINGS: readonly RepeatWeighting[] = ['uniform', 'normal'];
const FIRST_ROUTES: Readonly<Partial<Record<(typeof SCENARIOS)[number], Partial<Record<PolicyName, string>>>>> = {
  forgotten_kingdom: {
    aggressive: 'fk_mine_1',
    defensive: 'fk_crypt_1',
    exploration_focused: 'fk_mine_1',
  },
  seven_citadels: {
    aggressive: 'sc_bone_1',
    defensive: 'sc_steel_1',
    exploration_focused: 'sc_viper_1',
  },
};

/** 복사본에서 보간 없이 사분위수를 구한다. 빈 표본은 세 값 모두 0이다. */
function sortedQuantiles(values: readonly number[]): Quantiles {
  if (values.length === 0) return { q1: 0, median: 0, q3: 0 };
  const sorted = [...values].sort(/** 사전식 비교를 피하고 관측값을 수치 오름차순으로 맞춘다. */ (left, right) => left - right);
  /** 마지막 인덱스에 분위 비율을 곱하고 내림한 위치의 표본을 쓴다. */
  const at = (quantile: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * quantile))]!;
  return { q1: at(0.25), median: at(0.5), q3: at(0.75) };
}

/** 관찰 기회가 한 번도 없을 때는 비율을 0으로 기록한다. */
function rate(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

/** 왕국과 일곱 성채는 방문 지역 수를, 나머지는 도달한 최대 층을 진행도로 쓴다. */
function runProgress(scenarioId: string, run: RunMetric): number {
  return scenarioId === 'forgotten_kingdom' || scenarioId === 'seven_citadels'
    ? run.visitedNodeIds.length
    : run.maxFloorReached;
}

/**
 * 재련 허용 조건에서는 원본을 사용하고 비활성 조건에서만 시나리오 사본의 재련을 끈다.
 * @throws Error - 재련을 끌 대상 시나리오가 없을 때.
 */
function contentWithForge(
  content: ContentPack,
  scenarioId: string,
  enabled: boolean,
): ContentPack {
  if (enabled) return content;
  const scenario = content.scenarios.get(scenarioId);
  if (!scenario) throw new Error(`시나리오를 찾을 수 없습니다: ${scenarioId}`);
  const scenarios = new Map(content.scenarios);
  scenarios.set(scenarioId, { ...scenario, reforgeEnabled: false });
  return { ...content, scenarios };
}

/**
 * 지정 리비전의 기본 정의를 작업 트리 변경 없이 가져와 현행 스키마로 읽는다.
 * @throws Error - Git에 정의가 없거나 콘텐츠를 구성할 수 없는 경우.
 */
function contentAtRevision(revision: string): ContentPack {
  const files = CONTENT_FILES.map(/** 동일한 리비전에서 각 YAML 원문을 Git으로 읽어 순서를 유지한다. */ (file) =>
    execFileSync('git', ['show', `${revision}:content/base/${file}`], {
      encoding: 'utf8',
    }),
  );
  const [statusesYaml, skillsYaml, enemiesYaml, itemsYaml, scenariosYaml, classesYaml] =
    files;
  const raw: RawContentFiles = {
    statusesYaml: statusesYaml!,
    skillsYaml: skillsYaml!,
    enemiesYaml: enemiesYaml!,
    itemsYaml: itemsYaml!,
    scenariosYaml: scenariosYaml!,
    classesYaml: classesYaml!,
  };
  return buildContentPack(raw);
}

/**
 * 고유 장비 하나를 이미 가진 동일 플레이어와 표본별 공통 시드로 중복 가중치의 효과를 분리한다.
 * @throws Error - 비교에 필요한 고정 장비 정의가 부족한 경우.
 */
function fixedOfferFixture(content: ContentPack, sampleCount: number) {
  const seed = 'qa-p-fixed-offer-player';
  const definitions = [
    'ga_storm_longbow',
    'ga_giant_axe',
    'ga_mana_cycle_staff',
    'ga_midas_dagger',
    'ga_sun_staff',
    'ga_immortal_plate',
  ].flatMap(/** 실재하는 후보 정의만 모아 고정 풀의 완전성을 검사할 수 있게 한다. */ (id) => {
    const def = content.items.get(id);
    return def ? [{ itemId: id, rarity: 'unique' as const, minStage: 1, def }] : [];
  });
  const ownedDef = content.items.get('ga_storm_longbow');
  if (!ownedDef || definitions.length < 6) {
    throw new Error('고정 보상 fixture 정의가 불완전합니다.');
  }

  // GameSession의 플레이어는 생성된 캠페인 장비를 그대로 사용하고, fixture 장비만 가방에 추가한다.
  const player = new GameSession(
    seed,
    content,
    undefined,
    'golden_abyss',
    'warrior',
  ).observe().player;
  const repeatedUnique = createBaseItemInstance(ownedDef, 'qa-owned-storm-bow');
  const fixedPlayer = {
    ...player,
    inventory: [...player.inventory, repeatedUnique],
  };
  const signature = itemPerformanceSignature(repeatedUnique);
  const history = {
    ...createEmptyMajorRewardHistory(),
    acquired: [{ defId: repeatedUnique.defId, signature, isUnique: true }],
    presentedSignatures: [signature],
  };
  const options = definitions.map(/** 선택기에 필요한 정의 ID·희귀도·최소 단계만 추린다. */ ({ itemId, rarity, minStage }) => ({
    itemId,
    rarity,
    minStage,
  }));
  const selected: Record<RepeatWeighting, number> = { normal: 0, uniform: 0 };
  const candidateCounts: Record<RepeatWeighting, number> = { normal: 0, uniform: 0 };

  for (let index = 0; index < sampleCount; index += 1) {
    for (const repeatWeighting of REPEAT_WEIGHTINGS) {
      const result = selectMajorRewardCandidates({
        rng: createRng(`qa-p-fixed-offer-${index + 1}`),
        content,
        majorRewardOptions: options,
        progressionStage: 20,
        count: 3,
        classId: 'warrior',
        idPrefix: `qa-p-fixed-${index + 1}`,
        player: fixedPlayer,
        rewardHistory: history,
        source: 'boss',
        repeatWeighting,
      });
      const repeatedInChoice = result.choices.filter(
        /** 실제 제시된 후보 중 기보유 고유 장비와 정의가 같은 개체를 센다. */
        (item) => item.defId === repeatedUnique.defId,
      ).length;
      selected[repeatWeighting] += repeatedInChoice;
      candidateCounts[repeatWeighting] += result.choices.length;
    }
  }

  return {
    sampleCount,
    fixedPool: options.map(/** 재현에 쓰도록 실험 풀의 장비 ID를 순서대로 남긴다. */ (option) => option.itemId),
    ownedRepeatedCandidate: repeatedUnique.defId,
    rngBranches: `qa-p-fixed-offer-1..${sampleCount}`,
    repeatCandidateOccurrences: selected,
    selectedCandidateDenominators: candidateCounts,
    repeatCandidateRate: {
      normal: rate(selected.normal, candidateCounts.normal),
      uniform: rate(selected.uniform, candidateCounts.uniform),
    },
  };
}

/** 같은 실험 조건의 실행을 묶어 전체 비율과 실행별 분포, 직업·정책과 첫 경로별 결과를 구분한다. */
function summarizeRuns(runs: readonly QaRun[]) {
  const playtestRuns = runs.map(/** 실험 설정에서 개별 플레이 결과만 분리한다. */ (entry) => entry.run);
  const routeGroups = new Map<string, RunMetric[]>();
  for (const run of playtestRuns) {
    const key = run.visitedNodeIds[1] ?? (run.visitedNodeIds.length === 0 ? '선형' : '시작 노드');
    const route = routeGroups.get(key) ?? [];
    route.push(run);
    routeGroups.set(key, route);
  }
  const experience = playtestRuns.reduce<MutableExperience>(
    /** 연속 무가치 보상은 최댓값을 유지하고 다른 계측값은 합산한다. */
    (total, run) => {
      for (const key of Object.keys(total) as (keyof PlaytestExperienceMetric)[]) {
        if (key === 'longestWorthlessRewardStreak') {
          total[key] = Math.max(total[key], run.experience[key]);
        } else {
          total[key] += run.experience[key];
        }
      }
      return total;
    },
    emptyExperience(),
  );
  const outcomeCounts = {
    victory: playtestRuns.filter(/** 목표를 달성한 실행 수를 구한다. */ (run) => run.status === 'victory').length,
    defeat: playtestRuns.filter(/** 사망으로 끝난 실행만 패배로 집계한다. */ (run) => run.status === 'defeat').length,
    abandoned: playtestRuns.filter(/** 직접 포기와 진행 한도 도달을 구별한다. */ (run) => run.status === 'abandoned').length,
    limited: playtestRuns.filter(/** 예산 안에 결말이 나지 않은 실행을 센다. */ (run) => run.status === 'playing').length,
  };
  const perRunWorthlessRates = playtestRuns.map(/** 실행별로 유용한 후보가 전혀 없던 제안의 비율을 계산한다. */ (run) =>
    rate(run.experience.worthlessMajorRewardOffers, run.experience.majorRewardOffers),
  );
  const perRunSignatureRepeatRates = playtestRuns.map(/** 모든 주요 보상 후보 중 이전과 성능 서명이 겹친 비율을 구한다. */ (run) =>
    rate(
      run.experience.repeatedPerformanceSignatureCandidates,
      run.experience.majorRewardCandidates,
    ),
  );
  const perRunEquipRates = playtestRuns.map(/** 10턴 이내 장착을 관찰 대상으로 잡은 보상 수에 대해 계산한다. */ (run) =>
    rate(
      run.experience.rewardItemsEquippedWithin10Turns,
      run.experience.rewardItemsObservedWithin10Turns,
    ),
  );
  const perRunCleanupRates = playtestRuns.map(/** 0턴 실행도 분모를 최소 1로 두고 정리 행동량을 100턴 기준으로 환산한다. */ (run) =>
    rate(run.experience.inventoryCleanupActions * 100, Math.max(1, run.turns)),
  );
  const byClassPolicy = Object.fromEntries(
    CLASSES.flatMap(/** 각 직업에 같은 정책 조합을 적용해 비교 표를 펼친다. */ (classId) =>
      POLICIES.map(/** 한 직업과 정책의 종료 결과와 보상 기회를 집계한다. */ (policy) => {
        const stratum = playtestRuns.filter(
          /** 동일 직업·정책 조건의 표본만 남긴다. */
          (run) => run.classId === classId && run.policy === policy,
        );
        return [
          `${classId}/${policy}`,
          {
            runs: stratum.length,
            wins: stratum.filter(/** 이 조건에서 성공한 탐험을 추린다. */ (run) => run.status === 'victory').length,
            defeats: stratum.filter(/** 같은 조건의 사망 빈도를 계산한다. */ (run) => run.status === 'defeat').length,
            limited: stratum.filter(/** 승패가 결정되기 전 예산을 소진한 표본을 고른다. */ (run) => run.status === 'playing').length,
            medianDepth: sortedQuantiles(
              stratum.map(
                /** 같은 시나리오의 진행 단위를 적용해 직업·정책별 분포를 만든다. */
                (run) => runProgress(runs[0]!.scenarioId, run)),
            ).median,
            rewardsWorthless: stratum.reduce(
              /** 쓸 만한 후보가 없던 제안 횟수를 실행 전체에서 합친다. */
              (sum, run) => sum + run.experience.worthlessMajorRewardOffers,
              0,
            ),
            rewardOffers: stratum.reduce(
              /** 제안별 비율의 분모가 되는 모든 주요 제안 횟수를 합친다. */
              (sum, run) => sum + run.experience.majorRewardOffers,
              0,
            ),
            repeatedSignatures: stratum.reduce(
              /** 같은 성능이 다시 등장한 후보 수를 누적한다. */
              (sum, run) => sum + run.experience.repeatedPerformanceSignatureCandidates,
              0,
            ),
            worthwhileOffers: stratum.reduce(
              /** 유용한 후보를 하나 이상 포함한 제안 수를 합산한다. */
              (sum, run) => sum + run.experience.worthwhileMajorRewardOffers,
              0,
            ),
            viableCandidates: stratum.reduce(
              /** 한 제안에 여러 개가 있어도 유용한 후보를 개별로 센다. */
              (sum, run) => sum + run.experience.worthwhileMajorRewardCandidates,
              0,
            ),
            candidates: stratum.reduce(
              /** 후보 단위 비율에 사용할 전체 후보 수를 합친다. */
              (sum, run) => sum + run.experience.majorRewardCandidates,
              0,
            ),
          },
        ] as const;
      }),
    ),
  );

  return {
    contentVariant: runs[0]?.contentVariant,
    scenarioId: runs[0]?.scenarioId,
    split: runs[0]?.split,
    repeatWeighting: runs[0]?.repeatWeighting,
    forgeEnabled: runs[0]?.forgeEnabled,
    runCount: playtestRuns.length,
    outcomes: outcomeCounts,
    turns: sortedQuantiles(playtestRuns.map(/** 실행 기간 분포에 사용할 경과 턴을 읽는다. */ (run) => run.turns)),
    depthOrNodeCount: sortedQuantiles(
      playtestRuns.map(/** 전체 진행도 분포도 경로형과 층형에 맞춰 계산한다. */ (run) => runProgress(runs[0]!.scenarioId, run)),
    ),
    level: sortedQuantiles(playtestRuns.map(/** 종료 시 캐릭터 레벨의 분포를 구할 표본을 고른다. */ (run) => run.level)),
    endingGold: sortedQuantiles(playtestRuns.map(/** 최종 소지금만 모아 지출 전 총수입과 구분한다. */ (run) => run.gold)),
    endingShards: sortedQuantiles(playtestRuns.map(/** 사용하고 남은 재련 조각을 실행별로 읽는다. */ (run) => run.reforgeShards)),
    rewards: {
      offers: experience.majorRewardOffers,
      candidates: experience.majorRewardCandidates,
      viableCandidates: experience.worthwhileMajorRewardCandidates,
      worthwhileOffers: experience.worthwhileMajorRewardOffers,
      worthlessOffers: experience.worthlessMajorRewardOffers,
      worthlessOfferRate: rate(
        experience.worthlessMajorRewardOffers,
        experience.majorRewardOffers,
      ),
      worthlessOfferRatePerRun: sortedQuantiles(perRunWorthlessRates),
      longestWorthlessStreak: experience.longestWorthlessRewardStreak,
      runsWithStreakOfTwo: playtestRuns.filter(/** 유용한 후보가 없는 제안이 연달아 두 번 이상 나온 실행을 센다. */ (run) =>
        run.experience.longestWorthlessRewardStreak >= 2
      ).length,
      repeatedSignatures: experience.repeatedPerformanceSignatureCandidates,
      ownedSignatures: experience.ownedPerformanceSignatureCandidates,
      signatureRepeatRate: rate(
        experience.repeatedPerformanceSignatureCandidates,
        experience.majorRewardCandidates,
      ),
      signatureRepeatRatePerRun: sortedQuantiles(perRunSignatureRepeatRates),
      repeatedUnique: experience.repeatedUniqueRewardCandidates,
      acquiredUniqueRepeated: experience.previouslyAcquiredUniqueRewardCandidates,
      uniqueCandidates: experience.uniqueRewardCandidates,
      uniqueRepeatRate: rate(
        experience.repeatedUniqueRewardCandidates,
        experience.uniqueRewardCandidates,
      ),
      equipmentAcquiredByRarity: {
        common: experience.commonEquipmentAcquired,
        magic: experience.magicEquipmentAcquired,
        rare: experience.rareEquipmentAcquired,
        unique: experience.uniqueEquipmentAcquired,
      },
      itemRewarded: experience.equipmentRewarded,
      equippedWithin10Turns: experience.rewardItemsEquippedWithin10Turns,
      observedEquipWindows: experience.rewardItemsObservedWithin10Turns,
      equippedWithin10Rate: rate(
        experience.rewardItemsEquippedWithin10Turns,
        experience.rewardItemsObservedWithin10Turns,
      ),
      equippedWithin10RatePerRun: sortedQuantiles(perRunEquipRates),
      rewardEquippedTurns: experience.rewardItemEquippedTurns,
    },
    uniqueEffects: {
      itemTurns: experience.uniqueEffectItemTurns,
      attackEvents: experience.uniqueEffectAttackEvents,
      triggerEvents: experience.uniqueEffectTriggers,
    },
    risk: {
      opportunities: experience.riskyEncounterOpportunities,
      accepted: experience.riskyEncounterAccepted,
      acceptedWithMajorReward: experience.riskyEncountersWithMajorReward,
      acceptanceRate: rate(
        experience.riskyEncounterAccepted,
        experience.riskyEncounterOpportunities,
      ),
      finalRunDefeats: outcomeCounts.defeat,
    },
    economy: {
      shardsEarned: experience.shardsEarned,
      shardsSpent: experience.shardsSpent,
      salvagedItems: experience.salvagedItems,
      rewardShardConversions: experience.rewardShardConversions,
      forgeLocationsSeen: experience.forgeLocationsSeen,
      forgeLocationsVisited: experience.forgeLocationsVisited,
      craftOpportunities: experience.forgeCraftOpportunities,
      crafts: experience.forgeCrafts,
      runsWithCrafts: playtestRuns.filter(
        /** 실제로 한 번이라도 제작한 실행을 추린다. */
        (run) => run.experience.forgeCrafts > 0).length,
      runsWithShardsButNoCraftOpportunity: playtestRuns.filter(/** 조각을 얻고도 제작 기회가 없던 실행을 별도로 센다. */ (run) =>
        run.experience.shardsEarned > 0 && run.experience.forgeCraftOpportunities === 0
      ).length,
      goldSpent: experience.goldSpent,
      goldEarned: experience.goldEarned,
      shopsVisited: experience.shopsVisited,
      shopPurchases: experience.shopPurchases,
      inventoryCleanupActions: experience.inventoryCleanupActions,
      cleanupPer100Turns: sortedQuantiles(perRunCleanupRates),
    },
    deathCauses: Object.entries(
      playtestRuns.reduce<Record<string, number>>(
        /** 패배만 사인별로 세고 원인을 알 수 없는 경우도 별도 항목으로 남긴다. */
        (causes, run) => {
          if (run.status === 'defeat') {
            const cause = run.deathCauseText ?? '원인 미상';
            causes[cause] = (causes[cause] ?? 0) + 1;
          }
          return causes;
        }, {}),
    ).sort(/** 가장 자주 발생한 사인부터 나열한다. */ (left, right) => right[1] - left[1]),
    examples: {
      worstRewardStreak: [...playtestRuns].sort(
        /** 유효한 보상을 얻지 못한 최장 연속 기록 순으로 사례를 정렬한다. */
        (left, right) =>
          right.experience.longestWorthlessRewardStreak - left.experience.longestWorthlessRewardStreak
      ).find(
        /** 한 번이라도 보상 제안이 무가치했던 사례만 예시로 채택한다. */
        (run) => run.experience.longestWorthlessRewardStreak > 0),
      firstVictory: playtestRuns.find(/** 승리 사례의 재현에 쓸 첫 성공 실행을 고른다. */ (run) => run.status === 'victory'),
      firstLimited: playtestRuns.find(/** 진행 예산으로 중단된 첫 사례를 남긴다. */ (run) => run.status === 'playing'),
    },
    byClassPolicy,
    byFirstRoute: Object.fromEntries(
      [...routeGroups].map(/** 첫 방문 경로에 따라 실행 수와 종료 결과를 짝짓는다. */ ([route, runs]) => [route, {
        runs: runs.length,
        wins: runs.filter(/** 이 경로로 시작한 승리 사례를 센다. */ (run) => run.status === 'victory').length,
        defeats: runs.filter(/** 같은 진입 경로에서 패배한 횟수를 구한다. */ (run) => run.status === 'defeat').length,
        limited: runs.filter(/** 결말이 나지 않은 채 측정이 끝난 경로 표본을 구분한다. */ (run) => run.status === 'playing').length,
      }]),
    ),
  };
}

/** 실험 묶음마다 독립된 누적기를 모든 계측 항목이 0인 상태로 만든다. */
function emptyExperience(): MutableExperience {
  return {
    majorRewardOffers: 0,
    majorRewardCandidates: 0,
    worthwhileMajorRewardOffers: 0,
    worthwhileMajorRewardCandidates: 0,
    worthlessMajorRewardOffers: 0,
    longestWorthlessRewardStreak: 0,
    repeatedPerformanceSignatureCandidates: 0,
    ownedPerformanceSignatureCandidates: 0,
    uniqueRewardCandidates: 0,
    repeatedUniqueRewardCandidates: 0,
    ownedUniqueRewardCandidates: 0,
    previouslyAcquiredUniqueRewardCandidates: 0,
    equipmentPickedUp: 0,
    equipmentRewarded: 0,
    rewardItemsEquippedWithin10Turns: 0,
    rewardItemsObservedWithin10Turns: 0,
    rewardItemEquippedTurns: 0,
    equipmentBought: 0,
    equipmentEquipped: 0,
    equippedItemTurns: 0,
    uniqueEffectItemTurns: 0,
    uniqueEffectAttackEvents: 0,
    uniqueEffectTriggers: 0,
    commonEquipmentAcquired: 0,
    magicEquipmentAcquired: 0,
    rareEquipmentAcquired: 0,
    uniqueEquipmentAcquired: 0,
    riskyEncounterOpportunities: 0,
    riskyEncounterAccepted: 0,
    riskyEncountersWithMajorReward: 0,
    shopsVisited: 0,
    shopEquipmentOffers: 0,
    shopPurchases: 0,
    inventoryCleanupActions: 0,
    shardsEarned: 0,
    shardsSpent: 0,
    rewardShardConversions: 0,
    salvagedItems: 0,
    forgeCrafts: 0,
    forgeLocationsSeen: 0,
    forgeLocationsVisited: 0,
    forgeCraftOpportunities: 0,
    goldSpent: 0,
    goldEarned: 0,
  };
}

/** 현행 콘텐츠에서 기본 가중치·재련 끔을 기준으로 동일 시드·직업·정책의 짝별 차이를 요약한다. */
function pairedDeltas(runs: readonly QaRun[]) {
  const cells = new Map<string, Map<string, QaRun>>();
  for (const entry of runs) {
    const cellKey = `${entry.contentVariant}/${entry.scenarioId}/${entry.split}/${entry.repeatWeighting}/${entry.forgeEnabled}`;
    const runKey = `${entry.run.seed}/${entry.run.classId}/${entry.run.policy}`;
    const cell = cells.get(cellKey) ?? new Map<string, QaRun>();
    cell.set(runKey, entry);
    cells.set(cellKey, cell);
  }
  const scenarios = new Set(runs.map(/** 실험에 실제 포함된 시나리오 ID를 모은다. */ (entry) => entry.scenarioId));
  const splits = new Set(runs.map(/** 평가와 보류 표본을 섞지 않도록 구획을 추출한다. */ (entry) => entry.split));
  const comparisons: Array<Record<string, unknown>> = [];

  for (const scenarioId of scenarios) {
    for (const split of splits) {
      const base = cells.get(`current/${scenarioId}/${split}/normal/false`);
      for (const repeatWeighting of REPEAT_WEIGHTINGS) {
        for (const forgeEnabled of [false, true]) {
          if (repeatWeighting === 'normal' && !forgeEnabled) continue;
          const treatment = cells.get(
            `current/${scenarioId}/${split}/${repeatWeighting}/${forgeEnabled}`,
          );
          if (!base || !treatment) continue;
          const commonKeys = [...base.keys()].filter(
            /** 기준 조건과 비교 조건 양쪽에 결과가 있는 실행 키만 남긴다. */
            (key) => treatment.has(key));
          const deltas = commonKeys.map(/** 보상·진행·재화·승리 지표를 비교 조건에서 기준 조건을 뺀 값으로 기록한다. */ (key) => {
            const before = base.get(key)!.run;
            const after = treatment.get(key)!.run;
            return {
              worthlessOffers:
                after.experience.worthlessMajorRewardOffers -
                before.experience.worthlessMajorRewardOffers,
              repeatSignatures:
                after.experience.repeatedPerformanceSignatureCandidates -
                before.experience.repeatedPerformanceSignatureCandidates,
              depth:
                treatment.get(key)!.scenarioId === 'forgotten_kingdom' ||
                treatment.get(key)!.scenarioId === 'seven_citadels'
                  ? after.visitedNodeIds.length - before.visitedNodeIds.length
                  : after.maxFloorReached - before.maxFloorReached,
              endingGold: after.gold - before.gold,
              endingShards: after.reforgeShards - before.reforgeShards,
              win: Number(after.status === 'victory') - Number(before.status === 'victory'),
            };
          });
          /** 같은 지표의 짝별 차이로 사분위수를 계산한다. */
          const quantilesOf = (key: keyof (typeof deltas)[number]) =>
            sortedQuantiles(deltas.map(/** 선택한 차이 열을 수치 표본으로 변환한다. */ (delta) => Number(delta[key])));
          comparisons.push({
            scenarioId,
            split,
            treatment: `${repeatWeighting}/${forgeEnabled ? 'forge-on' : 'forge-off'}`,
            pairedRuns: deltas.length,
            medianDeltaVsBaseline: {
              worthlessOffers: quantilesOf('worthlessOffers').median,
              repeatSignatures: quantilesOf('repeatSignatures').median,
              depth: quantilesOf('depth').median,
              endingGold: quantilesOf('endingGold').median,
              endingShards: quantilesOf('endingShards').median,
              win: quantilesOf('win').median,
            },
          });
        }
      }
    }
  }
  return comparisons;
}

/** 동일한 실행 조건에서 L0 정의와 현행 정의의 결과 차이를 짝지어 중앙값으로 요약한다. */
function l0ContentDeltas(runs: readonly QaRun[]) {
  const comparisons: Array<Record<string, unknown>> = [];
  const scenarios = new Set(runs.map(/** 콘텐츠 리비전을 대조할 시나리오를 구분한다. */ (entry) => entry.scenarioId));
  const splits = new Set(runs.map(/** 리비전 비교에서도 평가용과 보류용 시드를 분리한다. */ (entry) => entry.split));
  for (const scenarioId of scenarios) {
    for (const split of splits) {
      const candidate = runs.filter(
        /** 현행 결과 중 균일 가중치에 재련을 끈 조건만 선택한다. */
        (entry) =>
          entry.contentVariant === 'current' &&
          entry.scenarioId === scenarioId &&
          entry.split === split &&
          entry.repeatWeighting === 'uniform' &&
          !entry.forgeEnabled,
      );
      const baseline = runs.filter(
        /** 같은 시나리오와 구획의 L0 결과를 기준으로 한정한다. */
        (entry) =>
          entry.contentVariant === 'l0-content' &&
          entry.scenarioId === scenarioId &&
          entry.split === split,
      );
      const baselineByKey = new Map(
        baseline.map(/** L0 실행을 시드·직업·정책의 조합으로 색인한다. */ (entry) => [
          `${entry.run.seed}/${entry.run.classId}/${entry.run.policy}`,
          entry.run,
        ]),
      );
      const pairs = candidate.flatMap(/** 같은 키의 과거 결과가 있는 현행 실행만 비교 쌍으로 만든다. */ (entry) => {
        const key = `${entry.run.seed}/${entry.run.classId}/${entry.run.policy}`;
        const before = baselineByKey.get(key);
        return before ? [{ before, after: entry.run }] : [];
      });
      if (pairs.length === 0) continue;
      /** 표본별 차이를 먼저 구한 뒤 그 차이들의 중앙값을 쓴다. */
      const medianDelta = (select: (before: RunMetric, after: RunMetric) => number) =>
        sortedQuantiles(pairs.map(
          /** 동일한 쌍의 과거와 현재 결과를 비교 함수에 차례로 전달한다. */
          ({ before, after }) => select(before, after))).median;
      comparisons.push({
        scenarioId,
        split,
        baseline: `L0 content @ ${L0_CONTENT_REVISION}, shared current engine/policy`,
        candidate: 'current content, same seed/class/policy, repeat weighting off, forge off',
        pairedRuns: pairs.length,
        medianDeltaCurrentMinusL0: {
          worthlessOffers: medianDelta(
            /** 무가치한 보상 제안이 현행 정의에서 얼마나 늘었는지 구한다. */
            (before, after) =>
              after.experience.worthlessMajorRewardOffers -
              before.experience.worthlessMajorRewardOffers,
          ),
          repeatSignatures: medianDelta(
            /** 성능 서명이 중복된 후보 수의 변화를 구한다. */
            (before, after) =>
              after.experience.repeatedPerformanceSignatureCandidates -
              before.experience.repeatedPerformanceSignatureCandidates,
          ),
          depth: medianDelta(/** 왕국·성채는 방문 지역 수의 차이로, 나머지는 최대 층 차이로 비교한다. */ (before, after) =>
            scenarioId === 'forgotten_kingdom' || scenarioId === 'seven_citadels'
              ? after.visitedNodeIds.length - before.visitedNodeIds.length
              : after.maxFloorReached - before.maxFloorReached,
          ),
          endingGold: medianDelta(/** 두 실행이 끝났을 때 남은 금액의 차이를 구한다. */ (before, after) => after.gold - before.gold),
          win: medianDelta(
            /** 승리 전환은 1, 승리 상실은 -1, 나머지는 0으로 기록한다. */
            (before, after) =>
              Number(after.status === 'victory') - Number(before.status === 'victory'),
          ),
        },
      });
    }
  }
  return comparisons;
}

/** 시드 집합과 가중치·재련 조합을 실행해 보상 감사 결과를 출력한다. 알 수 없는 시나리오는 종료 코드 2로 거부한다. */
function runQaBatch(): void {
  const args = process.argv.slice(2);
  let seedTag = 'qa-p';
  let evaluationSeeds = 3;
  let holdoutSeeds = 2;
  let maxSteps = 3500;
  let selectedScenario: (typeof SCENARIOS)[number] | undefined;
  let fixtureSamples = 1000;
  let includeL0Content = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--seed-tag' && args[index + 1]) {
      seedTag = args[++index]!;
    } else if (arg === '--evaluation-seeds' && args[index + 1]) {
      evaluationSeeds = Math.max(0, Number(args[++index]) || 0);
    } else if (arg === '--holdout-seeds' && args[index + 1]) {
      holdoutSeeds = Math.max(0, Number(args[++index]) || 0);
    } else if (arg === '--max-steps' && args[index + 1]) {
      maxSteps = Math.max(50, Number(args[++index]) || 3500);
    } else if (arg === '--scenario') {
      const value = args[++index];
      selectedScenario = SCENARIOS.find(
        /** 일괄 감사가 지원하는 시나리오 이름인지 정확히 대조한다. */
        (scenario) => scenario === value);
      if (selectedScenario === undefined) {
        process.stderr.write(`--scenario: ${SCENARIOS.join(', ')} 중 하나를 지정하세요.\n`);
        process.exitCode = 2;
        return;
      }
    } else if (arg === '--fixture-samples' && args[index + 1]) {
      fixtureSamples = Math.max(1, Number(args[++index]) || 1000);
    } else if (arg === '--include-l0-content') {
      includeL0Content = true;
    }
  }

  const content = getNodeContentPack();
  const scenarios = selectedScenario ? [selectedScenario] : SCENARIOS;
  const seeds: Readonly<Record<Split, readonly string[]>> = {
    evaluation: Array.from(
      { length: evaluationSeeds },
      /** 평가용 시드에 별도 접두어와 1부터 시작하는 순번을 붙인다. */
      (_, index) => `${seedTag}-eval-${index + 1}`,
    ),
    holdout: Array.from(
      { length: holdoutSeeds },
      /** 평가용 시드와 겹치지 않도록 보류 집합 이름을 구분한다. */
      (_, index) => `${seedTag}-holdout-${index + 1}`,
    ),
  };
  const allRuns: QaRun[] = [];
  const startedAt = Date.now();

  for (const scenarioId of scenarios) {
    for (const split of ['evaluation', 'holdout'] as const) {
      for (const repeatWeighting of REPEAT_WEIGHTINGS) {
        for (const forgeEnabled of [false, true]) {
          const scenarioContent = contentWithForge(content, scenarioId, forgeEnabled);
          for (const seed of seeds[split]) {
            for (const classId of CLASSES) {
              for (const policy of POLICIES) {
                const run = simulateRun(
                  `${scenarioId}-${seed}`,
                  classId,
                  policy,
                  maxSteps,
                  scenarioId,
                  scenarioContent,
                  {
                    majorRewardRepeatWeighting: repeatWeighting,
                    forgePolicy: 'opportunistic',
                    firstRouteNodeId: FIRST_ROUTES[scenarioId]?.[policy],
                  },
                );
                allRuns.push({
                  contentVariant: 'current',
                  scenarioId,
                  split,
                  repeatWeighting,
                  forgeEnabled,
                  run,
                });
              }
            }
          }
          process.stderr.write(
            `[완료] ${scenarioId} ${split} 반복=${repeatWeighting} 대장간=${forgeEnabled ? '켜짐' : '꺼짐'} 런=${seeds[split].length * CLASSES.length * POLICIES.length}\n`,
          );
        }
      }
    }
  }

  let l0ContentVersion: string | undefined;
  if (includeL0Content) {
    const l0Content = contentAtRevision(L0_CONTENT_REVISION);
    l0ContentVersion = l0Content.version;
    for (const scenarioId of scenarios) {
      for (const split of ['evaluation', 'holdout'] as const) {
        for (const seed of seeds[split]) {
          for (const classId of CLASSES) {
            for (const policy of POLICIES) {
              const run = simulateRun(
                `${scenarioId}-${seed}`,
                classId,
                policy,
                maxSteps,
                scenarioId,
                contentWithForge(l0Content, scenarioId, false),
                {
                  majorRewardRepeatWeighting: 'uniform',
                  forgePolicy: 'opportunistic',
                  firstRouteNodeId: FIRST_ROUTES[scenarioId]?.[policy],
                },
              );
              allRuns.push({
                contentVariant: 'l0-content',
                scenarioId,
                split,
                repeatWeighting: 'uniform',
                forgeEnabled: false,
                run,
              });
            }
          }
        }
        process.stderr.write(
          `[완료] L0 콘텐츠 ${scenarioId} ${split} 런=${seeds[split].length * CLASSES.length * POLICIES.length}\n`,
        );
      }
    }
  }

  const groups = new Map<string, QaRun[]>();
  for (const entry of allRuns) {
    const key = `${entry.contentVariant}/${entry.scenarioId}/${entry.split}/${entry.repeatWeighting}/${entry.forgeEnabled}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }

  const report = {
    protocol: {
      engineVersion: ENGINE_VERSION,
      contentVersion: content.version,
      l0ContentRevision: includeL0Content ? L0_CONTENT_REVISION : null,
      l0ContentVersion,
      scenarioIds: scenarios,
      classes: CLASSES,
      policies: POLICIES,
      firstRoutes: FIRST_ROUTES,
      evaluationSeeds: seeds.evaluation,
      holdoutSeeds: seeds.holdout,
      maxSteps,
      pairedKeys: 'scenarioId + split + seed + classId + policy',
      repeatWeighting: {
        normal: '현재 소유/획득/제시/엄격 열등 가중치와 새 고유 후보 보너스',
        uniform: '반복 패널티만 1로 중립화; 첫 고유 후보 보너스는 유지',
      },
      forgeVariant: '시나리오의 reforgeEnabled=false 콘텐츠 변형; 제품 옵션은 추가하지 않음',
      commonPolicy: 'forge opportunistic; PlayerObservation 기반 선택, 대장간 off에서는 미노출',
      totalRuns: allRuns.length,
      elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
    },
    fixedOfferFixture: fixedOfferFixture(content, fixtureSamples),
    groups: [...groups.values()].map(summarizeRuns),
    pairedDeltas: pairedDeltas(allRuns),
    l0ContentPairedDeltas: l0ContentDeltas(allRuns),
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('loot-qa.ts');

if (isEntryPoint) {
  runQaBatch();
}
