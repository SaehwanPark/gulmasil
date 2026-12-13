import { findKnownPath, findNearestExplorationTarget } from '../application/session.ts';
import { sameCoord, type Coord } from '../engine/types.ts';
import type { View } from './crypt.ts';

type Portal = View['visiblePortals'][number];

export function lockReason(view: View, portal: Portal) {
  if (view.gateSealed || portal.bossLocked) return '보스 처치 필요';
  if ((portal.requiredSealCount ?? 0) > view.collectedSeals.length) return '인장 부족';
  return '';
}

/** 공개된 목적지까지만 안내한다. 목표가 아직 안 보이면 자동 탐색과 같은 경계를 가리킨다. */
export function guidance(view: View, pin: string | undefined) {
  if (view.isHub || view.status !== 'playing' || view.visibleEnemies.length || view.visibleTelegraphs.length) return;
  const obs = {
    tiles: view.tiles, mapWidth: view.tiles[0]?.length ?? 0, mapHeight: view.tiles.length,
    ...(view.ground && { ground: view.ground }), visibleEnemies: view.visibleEnemies,
    player: { pos: view.player.pos, equippedArmor: view.armor },
  };
  function toward(pos: Coord, label: string) {
    const step = findKnownPath(obs, pos)?.[0];
    if (step) return { step, label };
  }
  const chosen = view.visiblePortals.find(p => p.id === pin && !lockReason(view, p));
  if (chosen) return toward(chosen.pos, chosen.label);
  const needsRelic = view.relicRequired && !view.relicCollected;
  if (view.relicHere || !view.gateSealed && (view.onStairs === 'exit' && !needsRelic || view.onStairs === 'down')) return;
  if (needsRelic && view.visibleRelicPos) return toward(view.visibleRelicPos, view.relicName);
  if (!view.gateSealed && (!view.currentNodeId || view.isExitNode)) {
    for (const [y, row] of view.tiles.entries()) {
      const x = row.findIndex(tile => tile === 'stairs_down' || tile === 'stairs_exit' && !needsRelic);
      if (x >= 0) return toward({ x, y }, row[x] === 'stairs_exit' ? '탈출' : '아래층');
    }
  }
  const open = view.visiblePortals.filter(p => !lockReason(view, p));
  const onward = open.filter(p => !p.conquered && !view.visitedNodeIds.includes(p.targetNodeId));
  const cleared = view.routes.some(r => r.current && r.cleared);
  const portal = onward.length === 1 ? onward[0] : cleared && !onward.length && open.length === 1 ? open[0] : undefined;
  if (portal && !view.isExitNode && !view.sealPending) return toward(portal.pos, portal.label);
  if (onward.length > 1) return { step: undefined, label: '지역 연결도에서 선택' };
  const edge = findNearestExplorationTarget(obs);
  if (edge) return toward(edge, '탐색');
}

/** 같은 칸에서 시점이나 논리 시각만 변하면 경로를 다시 찾지 않는다. */
export function guidanceChanged(a: View, b: View) {
  return a.currentFloor !== b.currentFloor || !sameCoord(a.player.pos, b.player.pos) ||
    a.status !== b.status || a.armor?.buoyant !== b.armor?.buoyant || a.relicCollected !== b.relicCollected ||
    a.gateSealed !== b.gateSealed || a.collectedSeals.length !== b.collectedSeals.length ||
    a.visibleEnemies.length !== b.visibleEnemies.length || a.visibleTelegraphs.length !== b.visibleTelegraphs.length;
}
