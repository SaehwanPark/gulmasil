import { safeReturns } from '../engine/settlements.ts';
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

/** 방문지에서 공개된 연결만 남긴다. 거점에서는 모든 관문이 처음부터 공개된다. */
export function routeGraph(game: GameState) {
  const names = new Map(game.floors.map(f => [f.nodeId, f.zoneName]));
  return game.floors.map((floor, i) => ({
    current: game.currentFloor === i + 1,
    name: floor.zoneName,
    cleared: Boolean(floor.grantsSealId && game.collectedSeals?.includes(floor.grantsSealId)),
    links: (floor.portals ?? []).filter(p => floor.isHub || floor.explored[p.pos.y]?.[p.pos.x]).map(p => ({
      id: p.id, label: p.label, bidirectional: p.bidirectional, visitedName: names.get(p.targetNodeId),
    })),
  }));
}

/** 방문한 지역의 기록만 투영한다. 보고를 받았더라도 현장에서 보지 않은 관문은 목록에 넣지 않는다. */
export function campaignMap(game: GameState, graph: ScenarioGraphDefinition, routes = routeGraph(game)) {
  const briefing = graph.briefing ?? [];
  const regions = routes.map(({ links, ...region }) => ({ ...region, exits: links.map(p => p.label) }));
  const locals = game.floors[game.currentFloor - 1]?.nodeId === graph.startNodeId ? briefing : [];
  const guide = locals.find(n => Math.hypot(n.x - game.player.pos.x, n.y - game.player.pos.y) <= 1);
  const floor = game.floors[game.currentFloor - 1];
  const pos = game.player.pos;
  const outside = floor?.map.ground?.[pos.y]?.[pos.x]?.ceiling === null;
  const visits = game.eventLog.filter(e => e.type === 'floor_changed' && e.toFloor === game.currentFloor).length;
  const offset = createRng(JSON.stringify([game.seed, floor?.nodeId, 'weather'])).state;
  const weather = outside ? (['낮', '밤', '비', '안개'] as const)[(visits + offset) % 4] : undefined;
  return { weather, regions, briefing, guide, locals, returns: safeReturns(game, graph) };
}
