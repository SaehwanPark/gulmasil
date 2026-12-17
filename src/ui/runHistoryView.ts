import { tr } from '../i18n/presentation.ts';
import type { PlayerObservation } from '../application/session.ts';
import { getRunRankingGroup, getTopTenForGroup, type RunRecord } from '../engine/index.ts';

export interface RunHistoryView {
  readonly rankingGroup: string;
  readonly groups: readonly { readonly id: string; readonly label: string }[];
  readonly currentSummary: RunRecord | null;
  readonly topTen: readonly RunRecord[];
  readonly abandonedRuns: readonly RunRecord[];
  readonly selectableRuns: readonly RunRecord[];
}

/** 화면과 키보드 탐색이 표시된 비교 그룹의 같은 행을 선택하도록 한다. */
export function buildRunHistoryView(
  observation: Pick<PlayerObservation, 'scenarioId' | 'reforgeEnabled' | 'runSummary'>,
  records: readonly RunRecord[],
  requestedGroup?: string,
): RunHistoryView {
  const currentGroup = getRunRankingGroup(observation);
  const labels = new Map([[currentGroup, tr('현재 탐험 규칙')]]);
  const scenarioRecords = records.filter((record) => record.scenarioId === observation.scenarioId);
  for (const record of [...scenarioRecords].reverse()) {
    if (!labels.has(record.rankingGroup)) {
      const rules = record.rankingGroup.endsWith(':forge-v1') ? tr('재련 가능') : tr('재련 없음');
      labels.set(record.rankingGroup, tr('이전 규칙 (v{0}, {1})', record.engineVersion, rules));
    }
  }

  const rankingGroup = requestedGroup && labels.has(requestedGroup)
    ? requestedGroup
    : currentGroup;
  const currentSummary = observation.runSummary?.rankingGroup === rankingGroup
    ? observation.runSummary
    : null;
  const topTen = getTopTenForGroup(scenarioRecords, rankingGroup);
  const abandonedRuns = scenarioRecords
    .filter((record) => record.rankingGroup === rankingGroup && record.outcome === 'abandoned')
    .slice(-5)
    .reverse();
  const selectableRuns = [...topTen, ...abandonedRuns];
  if (currentSummary && !selectableRuns.some((record) => record.runId === currentSummary.runId)) {
    selectableRuns.unshift(currentSummary);
  }

  return {
    rankingGroup,
    groups: [...labels].map(([id, label]) => ({ id, label })),
    currentSummary,
    topTen,
    abandonedRuns,
    selectableRuns,
  };
}
