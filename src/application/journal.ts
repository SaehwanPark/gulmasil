import { safeReturns } from '../engine/settlements.ts';
import type { ScenarioGraphDefinition } from '../content/schema.ts';
import { createRng, pick } from '../engine/rng.ts';
import type { GameState } from '../engine/types.ts';

/** 이미 저장된 선택과 탐험한 관문만 읽는다. 미방문 지역을 생성하거나 런 RNG를 진행하지 않는다. */
export function journal(game: GameState, data: NonNullable<ScenarioGraphDefinition['clues']>) {
  /** 지정한 지역에서 해당 선택을 끝냈다는 기록을 찾는다. */
  const decided = (key: { node: string; encounter: string; choice: string }) =>
    game.floors.find(
      /** 방문한 층 중 단서의 출처와 일치하는 지역을 찾는다. */
      f => f.nodeId === key.node)?.encounters.find(
      /** 해결한 조우와 실제 선택 ID가 모두 맞아야 단서를 인정한다. */
      e =>
        e.resolved && e.defId === key.encounter && e.choiceId === key.choice);
  const reports = data.sources.flatMap(/** 이미 확보한 단서에만 출처별 독립 시드를 써서 보고 목적지를 정한다. */ source => {
    const entry = decided(source);
    if (!entry) return [];
    const rng = createRng(JSON.stringify([game.seed, game.scenarioId, source.node, source.encounter]));
    return [{ destination: pick(rng, source.destinations).value, kind: source.kind, source: entry.name }];
  });
  return data.sites.flatMap(/** 탐색·해결·보고 중 근거가 있는 장소에만 상태와 단서를 공개한다. */ site => {
    const floor = game.floors.find(/** 입구가 있는 지역을 이미 방문했는지 확인한다. */ f => f.nodeId === site.entrance);
    const portal = floor?.portals?.find(
      /** 단서의 목적지로 연결되는 실제 관문을 찾는다. */
      p => p.targetNodeId === site.destination);
    const found = portal && floor?.explored[portal.pos.y]?.[portal.pos.x];
    const sources = reports.filter(/** 같은 목적지에 관한 단서만 묶는다. */ r => r.destination === site.destination);
    const solved = Boolean(decided(site.solution));
    if (!found && !solved && !sources.length) return [];
    const status = solved ? 'solved' : found ? 'found' : sources.some(
      /** 직접 발견 전에는 보고가 소문보다 우선한다. */
      s => s.kind === 'report') ? 'report' : 'rumor';
    return [{ destination: site.destination, region: site.entrance, status, sources,
      hint: status === 'rumor' ? site.rumor : site.report, ...(found && { entrance: portal.pos }) }];
  });
}

/** 방문지에서 공개된 연결만 남긴다. 거점에서는 모든 관문이 처음부터 공개된다. */
export function routeGraph(game: GameState) {
  const names = new Map(game.floors.map(/** 방문한 지역 이름을 노드 ID로 색인한다. */ f => [f.nodeId, f.zoneName]));
  return game.floors.map(/** 방문 순서에 맞춰 현재 위치·봉인 획득과 공개 경로를 정리한다. */ (floor, i) => ({
    current: game.currentFloor === i + 1,
    name: floor.zoneName,
    cleared: Boolean(floor.grantsSealId && game.collectedSeals?.includes(floor.grantsSealId)),
    links: (floor.portals ?? []).filter(
      /** 거점 밖에서는 탐색한 관문만 연결도에 넣는다. */
      p => floor.isHub || floor.explored[p.pos.y]?.[p.pos.x]).map(
      /** 연결 방향과 이름을 표시하고 방문했던 목적지의 지역명만 덧붙인다. */
      p => ({
      id: p.id, label: p.label, bidirectional: p.bidirectional, visitedName: names.get(p.targetNodeId),
    })),
  }));
}

/** 방문한 지역의 기록만 투영한다. 보고를 받았더라도 현장에서 보지 않은 관문은 목록에 넣지 않는다. */
export function campaignMap(game: GameState, graph: ScenarioGraphDefinition, routes = routeGraph(game)) {
  const briefing = graph.briefing ?? [];
  const regions = routes.map(
    /** 경로의 내부 ID를 제외하고 지역 지도용 출구 안내를 만든다. */
    ({ links, ...region }) => ({ ...region, exits: links.map(
      /** 각 관문에서 표시용 이름만 뽑는다. */
      p => p.label) }));
  const locals = game.floors[game.currentFloor - 1]?.nodeId === graph.startNodeId ? briefing : [];
  const guide = locals.find(
    /** 시작 지역에서 한 칸 이내의 안내자를 찾는다. */
    n => Math.hypot(n.x - game.player.pos.x, n.y - game.player.pos.y) <= 1);
  const floor = game.floors[game.currentFloor - 1];
  const pos = game.player.pos;
  const outside = floor?.map.ground?.[pos.y]?.[pos.x]?.ceiling === null;
  const visits = game.eventLog.filter(
    /** 현재 지역으로 들어온 횟수를 세어 방문별 날씨를 결정한다. */
    e => e.type === 'floor_changed' && e.toFloor === game.currentFloor).length;
  const offset = createRng(JSON.stringify([game.seed, floor?.nodeId, 'weather'])).state;
  const weather = outside ? (['낮', '밤', '비', '안개'] as const)[(visits + offset) % 4] : undefined;
  return { weather, regions, briefing, guide, locals, returns: safeReturns(game, graph) };
}
