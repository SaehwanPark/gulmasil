import type { ScenarioGraphDefinition } from '../content/schema.ts';
import type { GameState } from './types.ts';

/** 첫 방문과 위험 구간은 걷는다. 중간 지역의 시계나 생성 상태를 변경하지 않는다. */
export function safeReturns(game: GameState, graph: ScenarioGraphDefinition) {
  const start = game.floors[game.currentFloor - 1]?.nodeId;
  if (!start || !graph.nodes.find(
    /** 현재 층이 귀환을 시작할 수 있는 정착지인지 찾는다. */
    n => n.id === start)?.settlement || game.player.statuses.length) return [];
  const safe = new Set(graph.nodes.flatMap(/** 출구와 위험 지역, 미방문 지역을 제외해 귀환 경로의 허용 집합을 만든다. */ node => {
    if (node.enemyBudget !== 0 || node.hazardBudget !== 0 || node.bossEnemyId || node.isExit) return [];
    const floor = game.floors.find(/** 생성된 층에서 같은 노드를 찾아 방문 여부를 판정한다. */ f => f.nodeId === node.id);
    if (!floor || floor.enemies.some(/** 생존한 적이 한 명이라도 있으면 통과를 막는다. */ e => e.hp > 0)) return [];
    return [node.id];
  }));
  if (!safe.has(start)) return [];
  const reached = new Set([start]);
  for (const id of reached) {
    for (const edge of graph.edges) {
      if (!edge.bidirectional || edge.requiredBossIds?.length || edge.requiredSealCount) continue;
      if (edge.fromNodeId === id && safe.has(edge.toNodeId)) reached.add(edge.toNodeId);
      if (edge.toNodeId === id && safe.has(edge.fromNodeId)) reached.add(edge.fromNodeId);
    }
  }
  return graph.nodes.filter(
    /** 안전한 양방향 경로로 이어진 다른 정착지만 남긴다. */
    n => n.settlement && reached.has(n.id) && n.id !== start)
    .map(/** 일반 출구와 구별되는 귀환 명령 ID를 붙인다. */ n => ({ name: n.name, id: 'return:' + n.id, destination: n.id }));
}
