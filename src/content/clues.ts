import { z } from 'zod';
import type { EncounterDefinition, ScenarioGraphDefinition } from './schema.ts';

const id = z.string().min(1);
const decision = z.strictObject({ node: id, encounter: id, choice: id });
export const clues = z.strictObject({
  sites: z.array(z.strictObject({
    landmark: z.enum(['mill', 'flag', 'rail', 'brazier']).optional(), entrance: id, destination: id, rumor: id, report: id, solution: decision,
  })).min(1),
  sources: z.array(decision.extend({
    kind: z.enum(['rumor', 'report']), destinations: z.array(id).min(1),
  })).min(1),
});

/** 입수 지점에서 잠금·편도를 거치지 않고 현장까지 걸어갈 수 있어야 한다. */
function connected(graph: ScenarioGraphDefinition, start: string) {
  const seen = new Set([start]);
  for (const node of seen) {
    for (const edge of graph.edges) {
      if (!edge.bidirectional || edge.requiredSealCount || edge.requiredBossIds?.length) continue;
      if (edge.fromNodeId === node) seen.add(edge.toNodeId);
      if (edge.toNodeId === node) seen.add(edge.fromNodeId);
    }
  }
  return seen;
}

export function clueError(graph: ScenarioGraphDefinition, encounters: ReadonlyMap<string, EncounterDefinition>) {
  const data = graph.clues;
  if (!data) return;
  const find = (entry: z.infer<typeof decision>) => {
    const node = graph.nodes.find(n => n.id === entry.node);
    if (!node?.encounterIds?.includes(entry.encounter)) return;
    const definition = encounters.get(entry.encounter);
    if (!definition || node.encounterBudget === 0 || definition.zoneIds && !definition.zoneIds.includes(node.id)) return;
    if (definition.targetFloor !== undefined && definition.targetFloor !== node.depthLevel) return;
    if (definition.floorRange && (node.depthLevel < definition.floorRange[0] || node.depthLevel > definition.floorRange[1])) return;
    return definition.choices.find(c => c.id === entry.choice);
  };
  const destinations = new Set<string>();
  for (const site of data.sites) {
    if (graph.nodes.find(n => n.id === site.entrance)?.isHub) return '간편 출정 거점에 숨은 입구를 둘 수 없습니다.';
    const edge = graph.edges.find(e => e.fromNodeId === site.entrance && e.toNodeId === site.destination);
    if (destinations.has(site.destination) || !edge?.bidirectional || edge.requiredBossIds?.length ||
      edge.requiredSealCount || site.entrance === site.destination || site.solution.node !== site.destination ||
      !find(site.solution)) return '곁길 입구 또는 해결 선택 오류: ' + site.destination;
    destinations.add(site.destination);
  }
  const keys = new Set<string>();
  for (const source of data.sources) {
    const choice = find(source);
    const key = JSON.stringify([source.node, source.encounter, source.choice]);
    if (!choice || keys.has(key) || choice.grantItemIds?.length || choice.rewardPoolIds?.length ||
      choice.majorRewardOptions?.length || choice.xpReward || new Set(source.destinations).size !== source.destinations.length) {
      return '정보 전용 선택 오류: ' + source.encounter;
    }
    keys.add(key);
    const reachable = connected(graph, source.node);
    for (const id of source.destinations) {
      const site = data.sites.find(s => s.destination === id);
      if (!site || id === source.node || !reachable.has(site.entrance)) return '왕복 불가능한 단서: ' + id;
    }
  }
}
