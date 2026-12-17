import { z } from 'zod';
import { GameEventSchema } from './events.ts';
import { DeathCauseSchema, ObservedBossSchema } from './stateSchemas.ts';
import type { ContentPack } from '../content/schema.ts';
import type {
  DeathCause,
  GameEvent,
  GameState,
  ItemInstance,
  ObservedBossSnapshot,
  StatusSource,
} from './types.ts';

export const HISTORY_SCHEMA_VERSION = 1;
export const MAX_HISTORY_RECORDS = 100;

export type TerminalOutcome = 'victory' | 'defeat' | 'abandoned';

export interface SkillSummary {
  readonly id: string;
  readonly name: string;
}

export interface EquipmentSummary {
  readonly defId: string;
  readonly name: string;
  readonly attackBonus?: number | undefined;
  readonly defenseBonus?: number | undefined;
}

export interface RunRecord {
  readonly schemaVersion: number;
  readonly runId: string;
  readonly rankingGroup: string;
  readonly scenarioId: string;
  readonly scenarioName: string;
  readonly classId: string;
  readonly className: string;
  readonly level: number;
  readonly maxFloorReached: number;
  readonly endFloor: number;
  readonly totalFloors: number;
  readonly defeatedBossIds: readonly string[];
  readonly turn: number;
  readonly outcome: TerminalOutcome;
  readonly deathCause?: DeathCause | undefined;
  readonly observedBoss?: ObservedBossSnapshot | undefined;
  readonly seed: string;
  readonly contentVersion: string;
  readonly engineVersion: string;
  readonly endedAt: string;
  readonly finalWeapon: EquipmentSummary | null;
  readonly finalArmor: EquipmentSummary | null;
  readonly finalSkills: readonly SkillSummary[];
  readonly recentEvents: readonly GameEvent[];
  readonly milestones: readonly string[];
  readonly collectedSealsCount?: number | undefined;
  readonly visitedNodesCount?: number | undefined;
  readonly conquestTier?: 'normal' | 'full_conquest' | 'enhanced_conquest' | undefined;
}

export interface RunHistoryStore {
  readonly schemaVersion: number;
  readonly records: readonly RunRecord[];
}

export interface RankingOptions {
  /** 그룹 내 다음 보스 순서가 고정인 경우 true(기본값). 고정이 아니면 보스 HP 타이브레이커를 전체 생략해 추이성을 보장한다. */
  readonly fixedBossOrder?: boolean | undefined;
}

const EquipmentSummarySchema = z.object({
  defId: z.string(),
  name: z.string(),
  attackBonus: z.number().optional(),
  defenseBonus: z.number().optional(),
});

const RunRecordSchema = z.object({
  schemaVersion: z.number().int(),
  runId: z.string().min(1),
  rankingGroup: z.string().min(1),
  scenarioId: z.string(),
  scenarioName: z.string(),
  classId: z.string(),
  className: z.string(),
  level: z.number().int().min(1),
  maxFloorReached: z.number().int().min(1),
  endFloor: z.number().int().min(1),
  totalFloors: z.number().int().min(1),
  defeatedBossIds: z.array(z.string()),
  turn: z.number().int().min(0),
  outcome: z.enum(['victory', 'defeat', 'abandoned']),
  deathCause: DeathCauseSchema.optional(),
  observedBoss: ObservedBossSchema.optional(),
  seed: z.string(),
  contentVersion: z.string(),
  engineVersion: z.string(),
  endedAt: z.string(),
  finalWeapon: EquipmentSummarySchema.nullable(),
  finalArmor: EquipmentSummarySchema.nullable(),
  finalSkills: z.array(z.object({ id: z.string(), name: z.string() })),
  recentEvents: z.array(GameEventSchema),
  milestones: z.array(z.string()),
  collectedSealsCount: z.number().int().min(0).optional(),
  visitedNodesCount: z.number().int().min(1).optional(),
  conquestTier: z.enum(['normal', 'full_conquest', 'enhanced_conquest']).optional(),
});

const RunHistoryStoreSchema = z.object({
  schemaVersion: z.number().int(),
  records: z.array(RunRecordSchema),
});

/** 함정과 독 구름을 사인에 쓸 지형명으로 바꾼다. */
function terrainLabel(
  terrain: 'fire_trap' | 'poison_cloud' | 'spike_trap',
): string {
  if (terrain === 'fire_trap') return '화염 함정';
  if (terrain === 'poison_cloud') return '독 구름';
  return '가시 함정';
}

/** 지속 피해에 기록된 원인을 출처 유형에 맞게 설명한다. */
function formatStatusSource(source: StatusSource): string {
  switch (source.kind) {
    case 'actor':
      return source.actorName;
    case 'terrain':
      return terrainLabel(source.terrain);
    case 'encounter':
      return source.encounterName;
    case 'skill':
      return source.skillName;
    case 'unknown':
      return '불명 출처';
  }
}

/** 구조화된 사망 원인을 사람이 읽기 쉬운 한국어 문장으로 변환합니다. */
export function formatDeathCause(cause: DeathCause | undefined): string {
  if (!cause) return '원인 불명';
  switch (cause.kind) {
    case 'direct_attack':
      return `${cause.attackerName}의 ${cause.isRanged ? '원거리 공격' : '근접 공격'}에 사망 (피해 ${cause.damage})`;
    case 'status_effect': {
      const origin =
        cause.source.kind === 'unknown'
          ? ''
          : `${formatStatusSource(cause.source)}의 `;
      return `${origin}${cause.statusName} 지속 피해로 사망 (피해 ${cause.damage})`;
    }
    case 'terrain':
      return `${terrainLabel(cause.terrain)} 피해로 사망 (피해 ${cause.damage})`;
    case 'encounter':
      return `[${cause.encounterName}] 선택(${cause.choiceLabel}) 대가로 사망 (피해 ${cause.damage})`;
    case 'recoil':
      return `${cause.sourceLabel} 반동 피해로 사망 (피해 ${cause.damage})`;
    case 'unknown':
      return '원인 불명의 피해로 사망';
  }
}

/** 기록에 남길 장비 식별자와 표시 수치만 추리고 빈 슬롯은 유지한다. */
function summarizeEquipment(item: ItemInstance | null): EquipmentSummary | null {
  if (!item) return null;
  return {
    defId: item.defId,
    name: item.name,
    attackBonus: item.attackBonus,
    defenseBonus: item.defenseBonus,
  };
}

/** 이벤트 순서대로 성장·진행·조우·보스 처치의 이정표를 추출한다. */
function extractMilestones(state: GameState): readonly string[] {
  const milestones: string[] = [];
  for (const ev of state.eventLog) {
    if (ev.type === 'leveled_up') {
      milestones.push(`레벨 ${ev.newLevel} 달성`);
    } else if (ev.type === 'floor_changed' && ev.toFloor > ev.fromFloor) {
      milestones.push(`지하 ${ev.toFloor}층 도달`);
    } else if (ev.type === 'relic_collected') {
      milestones.push(`[${ev.relicName}] 회수`);
    } else if (ev.type === 'encounter_resolved') {
      milestones.push(`[${ev.encounterName}] ${ev.choiceLabel}`);
    } else if (
      ev.type === 'actor_died' &&
      state.defeatedBossIds.includes(ev.actorId)
    ) {
      milestones.push(`보스 [${ev.actorName}] 처치`);
    }
  }
  return milestones;
}

/** 비플레이어의 이동 좌표는 가시 액터 관찰을 통해서만 공개한다. */
export function isPlayerTrailEvent(event: GameEvent): boolean {
  return event.type !== 'moved' || event.actorId === 'player';
}

/** 숨은 적 이동은 최근 공개 사건의 개수나 순서를 바꾸지 않는다. */
export function recentPlayerTrailEvents(
  events: readonly GameEvent[],
  limit: number,
): readonly GameEvent[] {
  const recent: GameEvent[] = [];
  for (let index = events.length - 1; index >= 0 && recent.length < limit; index -= 1) {
    const event = events[index];
    if (event && isPlayerTrailEvent(event)) recent.push(event);
  }
  return recent.reverse();
}

/** 비교 규칙이 같은 실행만 한 순위표에 넣습니다. */
export function getRunRankingGroup(run: Pick<GameState, 'scenarioId' | 'reforgeEnabled'>): string {
  return `${run.scenarioId}:combat-v2:rewards-v2${run.reforgeEnabled ? ':forge-v1' : ''}`;
}

/** 종료된 게임 상태에서 탐험 기록을 생성합니다. 진행 중인 런이면 null을 반환합니다. */
export function buildRunRecord(
  state: GameState,
  content: ContentPack,
  endedAt = '',
): RunRecord | null {
  if (state.status === 'playing') return null;

  const finalSkills: SkillSummary[] = state.player.skills.map(/** 습득한 기술의 정의가 사라졌을 때도 ID를 표시한다. */ (id) => ({
    id,
    name: content.skills.get(id)?.name ?? id,
  }));

  const sealCount = state.collectedSeals?.length ?? 0;
  const totalSealNodes =
    content.scenarios
      .get(state.scenarioId)
      ?.graph?.nodes.filter(/** 봉인을 주는 지점만 진행도 산정에 넣는다. */ (n) => Boolean(n.grantsSealId)).length ?? 0;
  const conquestTier =
    state.status !== 'victory'
      ? undefined
      : state.enhancedFinalChallenge
        ? 'enhanced_conquest'
        : totalSealNodes > 0 && sealCount >= totalSealNodes
          ? 'full_conquest'
          : 'normal';

  return {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    runId: state.runId,
    rankingGroup: getRunRankingGroup(state),
    scenarioId: state.scenarioId,
    scenarioName: state.scenarioName,
    classId: state.classId,
    className: state.className,
    level: state.player.level,
    maxFloorReached: state.maxFloorReached,
    endFloor: state.currentFloor,
    totalFloors: state.totalFloors,
    defeatedBossIds: [...state.defeatedBossIds],
    turn: state.turn,
    outcome: state.status,
    deathCause: state.status === 'defeat' ? state.deathCause : undefined,
    observedBoss: state.observedBoss,
    seed: state.seed,
    contentVersion: state.contentVersion,
    engineVersion: state.version,
    endedAt,
    finalWeapon: summarizeEquipment(state.player.equippedWeapon),
    finalArmor: summarizeEquipment(state.player.equippedArmor),
    finalSkills,
    recentEvents: recentPlayerTrailEvents(state.eventLog, 15),
    milestones: extractMilestones(state),
    collectedSealsCount: state.collectedSeals ? sealCount : undefined,
    visitedNodesCount: state.visitedNodeIds?.length,
    conquestTier,
  };
}

/** 관찰한 보스의 잃은 체력 비율을 0에서 1로 제한하고 비교 불가 시 0으로 본다. */
function bossProgressScore(record: RunRecord): number {
  if (!record.observedBoss || record.observedBoss.maxHp <= 0) {
    return 0;
  }
  const ratio = record.observedBoss.hp / record.observedBoss.maxHp;
  return Math.max(0, Math.min(1, 1 - ratio));
}

/**
 * TOP 10 정렬 비교자 (추이적 strict weak ordering).
 * 1) 클리어 우선 → 2) 최대 도달층 내림차순 → 3) 처치 보스 수 내림차순 →
 * 4) 고정 보스 그룹일 때 다음 보스 진척(남은 HP 낮을수록 우선, 미조우/미기록은 100%) →
 * 5) 턴 오름차순 → 6) 종료 시각 오름차순 → 7) 안정 runId 오름차순
 */
export function compareRunRecords(
  a: RunRecord,
  b: RunRecord,
  options?: RankingOptions,
): number {
  const aClear = a.outcome === 'victory' ? 1 : 0;
  const bClear = b.outcome === 'victory' ? 1 : 0;
  if (aClear !== bClear) return bClear - aClear;

  if (a.maxFloorReached !== b.maxFloorReached) {
    return b.maxFloorReached - a.maxFloorReached;
  }

  if (a.defeatedBossIds.length !== b.defeatedBossIds.length) {
    return b.defeatedBossIds.length - a.defeatedBossIds.length;
  }

  const fixedBossOrder = options?.fixedBossOrder ?? true;
  if (fixedBossOrder && a.outcome !== 'victory' && b.outcome !== 'victory') {
    const aProg = bossProgressScore(a);
    const bProg = bossProgressScore(b);
    if (Math.abs(aProg - bProg) > 1e-9) {
      return bProg - aProg;
    }
  }

  if (a.turn !== b.turn) return a.turn - b.turn;

  const timeCmp = a.endedAt.localeCompare(b.endedAt);
  if (timeCmp !== 0) return timeCmp;

  return a.runId.localeCompare(b.runId);
}

/** 특정 비교 그룹의 TOP 10 기록을 반환합니다 (포기 기록은 제외). */
export function getTopTenForGroup(
  records: readonly RunRecord[],
  rankingGroup: string,
  options?: RankingOptions,
): readonly RunRecord[] {
  return records
    .filter(/** 같은 순위 그룹에서 포기한 탐험을 제외한다. */ (r) => r.rankingGroup === rankingGroup && r.outcome !== 'abandoned')
    .sort(/** 선택한 기준에 따라 상위 기록부터 정렬한다. */ (a, b) => compareRunRecords(a, b, options))
    .slice(0, 10);
}

/** 처음 저장할 때 현재 스키마로 빈 탐험 이력을 연다. */
export function createEmptyHistoryStore(): RunHistoryStore {
  return {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    records: [],
  };
}

/**
 * runId 기준 멱등하게 기록을 추가하고 용량 상한을 유지합니다.
 * 각 비교 그룹의 TOP 10은 우선 보존하고 나머지 슬롯에 최신 기록을 유지합니다.
 */
export function upsertRunRecord(
  store: RunHistoryStore,
  record: RunRecord,
  maxRecords = MAX_HISTORY_RECORDS,
): RunHistoryStore {
  if (store.records.some(/** 이미 저장한 실행인지 고유 ID로 확인한다. */ (r) => r.runId === record.runId)) {
    return store;
  }

  const combined = [...store.records, record];
  if (combined.length <= maxRecords) {
    return {
      schemaVersion: HISTORY_SCHEMA_VERSION,
      records: combined,
    };
  }

  const keepIds = new Set<string>();
  const groups = new Set(combined.map(/** 그룹마다 상위 기록을 보존할 수 있게 그룹 키를 추린다. */ (r) => r.rankingGroup));
  for (const group of groups) {
    for (const top of getTopTenForGroup(combined, group)) {
      keepIds.add(top.runId);
    }
  }

  const sortedRecent = [...combined].sort(/** 최신 종료 시각부터 보존하고 동점은 실행 ID 역순으로 확정한다. */ (a, b) => {
    const t = b.endedAt.localeCompare(a.endedAt);
    return t !== 0 ? t : b.runId.localeCompare(a.runId);
  });

  for (const r of sortedRecent) {
    if (keepIds.size >= maxRecords) break;
    keepIds.add(r.runId);
  }

  return {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    records: combined.filter(/** 보존 대상에 든 실행만 원래 순서로 남긴다. */ (r) => keepIds.has(r.runId)),
  };
}

/** 저장소에 쓸 이력 전체를 버전과 함께 JSON으로 인코딩한다. */
export function serializeRunHistory(store: RunHistoryStore): string {
  return JSON.stringify(store);
}

export type LoadHistoryResult =
  | { readonly ok: true; readonly store: RunHistoryStore }
  | { readonly ok: false; readonly message: string };

/** 구문·구조·버전 오류를 구분해 실패 메시지를 반환하고 유효한 이력만 복원한다. */
export function deserializeRunHistory(raw: string): LoadHistoryResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      message: '탐험 기록 데이터가 올바른 JSON 형식이 아닙니다.',
    };
  }

  const parsed = RunHistoryStoreSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      message: `탐험 기록 구조 검증 실패: ${parsed.error.issues[0]?.message ?? '알 수 없는 오류'}`,
    };
  }

  if (parsed.data.schemaVersion !== HISTORY_SCHEMA_VERSION) {
    return {
      ok: false,
      message: `호환되지 않는 탐험 기록 버전입니다 (저장: v${parsed.data.schemaVersion}, 현재: v${HISTORY_SCHEMA_VERSION}).`,
    };
  }

  return {
    ok: true,
    store: parsed.data,
  };
}
