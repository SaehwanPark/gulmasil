import type { ScenarioGraphDefinition } from '../content/schema.ts';
import { createRng, pick } from '../engine/rng.ts';
import type { GameState } from '../engine/types.ts';

/** 이미 저장된 선택과 탐험한 관문만 읽는다. 미방문 지역을 생성하거나 런 RNG를 진행하지 않는다. */
export function journal(game: GameState, data: NonNullable<ScenarioGraphDefinition['clues']>) {
  const decided = (key: { node: string; encounter: string; choice: string }) =>
    game.floors.find(f => f.nodeId === key.node)?.encounters.find(e =>
      e.resolved && e.defId === key.encounter && e.choiceId === key.choice);
  const reports = data.sources.flatMap(source => {
    const entry = decided(source);
    if (!entry) return [];
    const rng = createRng(JSON.stringify([game.seed, game.scenarioId, source.node, source.encounter]));
    return [{ destination: pick(rng, source.destinations).value, kind: source.kind, source: entry.name }];
  });
  return data.sites.flatMap(site => {
    const floor = game.floors.find(f => f.nodeId === site.entrance);
    const portal = floor?.portals?.find(p => p.targetNodeId === site.destination);
    const found = portal && floor?.explored[portal.pos.y]?.[portal.pos.x];
    const sources = reports.filter(r => r.destination === site.destination);
    const solved = Boolean(decided(site.solution));
    if (!found && !solved && !sources.length) return [];
    const status = solved ? 'solved' : found ? 'found' : sources.some(s => s.kind === 'report') ? 'report' : 'rumor';
    return [{ destination: site.destination, region: site.entrance, status, sources,
      hint: status === 'rumor' ? site.rumor : site.report, ...(found && { entrance: portal.pos }) }];
  });
}
