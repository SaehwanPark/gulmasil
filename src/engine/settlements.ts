import type { ScenarioGraphDefinition } from '../content/schema.ts';
import type { GameState } from './types.ts';

/** 첫 방문과 위험 구간은 걷는다. 중간 지역의 시계나 생성 상태를 변경하지 않는다. */
export function safeReturns(game: GameState, graph: ScenarioGraphDefinition) {
  const start = game.floors[game.currentFloor - 1]?.nodeId;
  if (!start || !graph.nodes.find(n => n.id === start)?.settlement || game.player.statuses.length) return [];
  const safe = new Set(graph.nodes.flatMap(node => {
    if (node.enemyBudget !== 0 || node.hazardBudget !== 0 || node.bossEnemyId || node.isExit) return [];
    const floor = game.floors.find(f => f.nodeId === node.id);
    if (!floor || floor.enemies.some(e => e.hp > 0)) return [];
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
  return graph.nodes.filter(n => n.settlement && reached.has(n.id) && n.id !== start)
    .map(n => ({ name: n.name, id: 'return:' + n.id, destination: n.id }));
}
