import { heightAt } from '../engine/elevation.ts';
import { groundWaypoint } from '../application/ground.ts';
import { engagedByBow } from '../application/longbow.ts';
import { tr } from '../i18n/presentation.ts';
import { clockMovement, findKnownPath, findNearestExplorationTarget } from '../application/session.ts';
import { sameCoord, type Coord } from '../engine/types.ts';
import type { View } from './crypt.ts';

type Portal = View['visiblePortals'][number];

/** 공개된 보스·인장 조건으로 관문이 닫힌 사유를 구하고 통과 가능하면 빈 문자열을 반환한다. */
export function lockReason(view: View, portal: Portal) {
  if (view.gateSealed || portal.bossLocked) return tr('보스 처치 필요');
  if ((portal.requiredSealCount ?? 0) > view.collectedSeals.length) return tr('인장 부족');
  return '';
}

/** 공개된 목적지까지만 안내한다. 목표가 아직 안 보이면 자동 탐색과 같은 경계를 가리킨다. */
export function guidance(view: View, pin: string | undefined) {
  if (view.isHub || view.status !== 'playing' || engagedByBow(view) || view.visibleEnemies.length || view.visibleTelegraphs.length) return;
  const movement = clockMovement(view.rules);
  const obs = {
    tiles: view.tiles, mapWidth: view.tiles[0]?.length ?? 0, mapHeight: view.tiles.length,
    ...(view.ground && { ground: view.ground }), visibleEnemies: view.visibleEnemies,
    player: { pos: view.player.pos, equippedArmor: view.armor },
  };
  /** 이미 아는 안전 경로의 첫 걸음과 목적지 이름만 안내한다. */
  function toward(pos: Coord, label: string) {
    const step = findKnownPath(obs, pos, movement)?.[0];
    if (step) return { step, label };
  }
  const chosen = view.visiblePortals.find(
    /** 경로를 고정한 관문이 현재도 알려져 있고 잠기지 않았을 때만 따른다. */
    p => p.id === pin && !lockReason(view, p));
  if (chosen) return toward(chosen.pos, chosen.label);
  const needsRelic = view.relicRequired && !view.relicCollected;
  if (view.relicHere || !view.gateSealed && (view.onStairs === 'exit' && !needsRelic || view.onStairs === 'down')) return;
  if (needsRelic && view.visibleRelicPos) return toward(view.visibleRelicPos, view.relicName);
  if (!view.gateSealed && (!view.currentNodeId || view.isExitNode)) {
    for (const [y, row] of view.tiles.entries()) {
      const x = row.findIndex(
        /** 다음 층 계단 또는 유물 조건을 충족한 출구를 찾는다. */
        tile => tile === 'stairs_down' || tile === 'stairs_exit' && !needsRelic);
      if (x >= 0) return toward({ x, y }, row[x] === 'stairs_exit' ? tr('탈출') : tr('아래층'));
    }
  }
  const open = view.visiblePortals.filter(/** 보스나 인장이 막는 관문을 후보에서 제외한다. */ p => !lockReason(view, p));
  const onward = open.filter(
    /** 공략을 마치지 않은 미방문 목적지를 추린다. */
    p => !p.conquered && !view.visitedNodeIds.includes(p.targetNodeId));
  const cleared = view.routes.some(/** 현재 구역 공략을 끝냈는지 방문 기록에서 확인한다. */ r => r.current && r.cleared);
  const portal = onward.length === 1 ? onward[0] : cleared && !onward.length && open.length === 1 ? open[0] : undefined;
  if (portal && !view.isExitNode && !view.sealPending) return toward(portal.pos, portal.label);
  if (onward.length > 1) return { step: undefined, label: tr('지역 연결도에서 선택') };
  const edge = findNearestExplorationTarget(obs, movement);
  if (edge) return toward(edge, tr('탐색'));
}

/** 같은 칸에서 시점이나 논리 시각만 변하면 경로를 다시 찾지 않는다. */
export function guidanceChanged(a: View, b: View) {
  return a.currentFloor !== b.currentFloor || !sameCoord(a.player.pos, b.player.pos) ||
    a.status !== b.status || engagedByBow(a) !== engagedByBow(b) || a.armor?.buoyant !== b.armor?.buoyant || a.relicCollected !== b.relicCollected ||
    a.gateSealed !== b.gateSealed || a.collectedSeals.length !== b.collectedSeals.length ||
    a.visibleEnemies.length !== b.visibleEnemies.length || a.visibleTelegraphs.length !== b.visibleTelegraphs.length;
}

/** 공유 변 한가운데의 턱 높이(칸). 중심끼리 비교하면 이어진 비탈에도 도약 안내가 뜬다. */
export function brassRimHeight(view: View, x: number, y: number, dx: number, dy: number) {
  if (!view.visible[y]?.[x] || view.tiles[y]?.[x] !== 'floor' || view.tiles[y + dy]?.[x + dx] !== 'floor') return;
  const near = view.ground?.[y + dy]?.[x + dx], high = view.ground?.[y]?.[x];
  if (!near || !high) return;
  const top = heightAt(high, dx / 2, dy / 2);
  const rise = top - heightAt(near, -dx / 2, -dy / 2);
  if (rise <= .25 || rise > 1.1) return;
  if (!groundWaypoint(view.tiles, view.ground, { x: x + dx, y: y + dy }, { x, y }, 0, view.armor?.buoyant)) return top;
}

/** 정면의 두 단에 집중할 때는 먼 목표 대신 현재 지정한 도약 키를 알려 준다. */
export function ledgeHint(view: View, facing: number, key: string) {
  if (view.rules < 31 || !view.jumpEnabled || view.grip || view.verticalSpeed !== undefined || facing % 2) return;
  const dx = Math.round(Math.sin(facing * Math.PI / 4)), dy = -Math.round(Math.cos(facing * Math.PI / 4));
  let { x, y } = view.player.pos;
  for (let i = 0; i < 4; i++) {
    x += dx;
    y += dy;
    if (!view.visible[y]?.[x] || view.tiles[y]?.[x] !== 'floor') return;
    if (brassRimHeight(view, x, y, -dx, -dy) !== undefined) {
      return tr('황동 턱 ·') + ' ' + key.replace(/^Key/, '') + ' ' + tr('점프 · 높은 턱은 길게 누르기');
    }
  }
}
