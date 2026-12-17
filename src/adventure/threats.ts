import { label as localText, tr } from '../i18n/presentation.ts';
import { bodyRadius } from '../application/motion.ts';
import { volley } from '../application/volley.ts';
import { inBlast } from '../application/direct.ts';
import type { View } from './crypt.ts';
import { chebyshevDistance, type Coord } from '../engine/types.ts';

export const traits = {
  berserk: { label: tr('▲ 광폭'), tint: 0xff5033 },
  regenerating: { label: tr('✚ 재생'), tint: 0x72ff9b },
  venomous: { label: tr('● 맹독'), tint: 0xdf65ff },
  warded: { label: tr('◇ 수호'), tint: 0x62d9ff },
};

export function threatened(view: View, tile: Coord) {
  return view.visibleTelegraphs.some(t => view.rules >= 5 ? inBlast(view.tiles, t.targetPos, t.radius, tile, view.ground) : chebyshevDistance(tile, t.targetPos) <= t.radius);
}

/** 규칙 5부터 예고의 거리와 벽 차단을 피해 판정과 공유한다. */
export function dangerTiles(view: View): Coord[] {
  const result: Coord[] = [];
  const marked = new Set<number>();
  for (const { targetPos, radius } of view.visibleTelegraphs) {
    for (let y = Math.ceil(targetPos.y - radius - bodyRadius); y <= targetPos.y + radius + bodyRadius; y++) {
      const row = view.tiles[y];
      if (!row) continue;
      for (let x = Math.ceil(targetPos.x - radius - bodyRadius); x <= targetPos.x + radius + bodyRadius; x++) {
        const tile = row[x];
        if (view.rules >= 5 && !inBlast(view.tiles, targetPos, radius, { x, y }, view.ground)) continue;
        const index = y * row.length + x;
        if (!tile || tile === 'unknown' || tile === 'wall' || marked.has(index)) continue;
        result.push({ x, y });
        marked.add(index);
      }
    }
  }
  return result;
}

/** 피격과 위험 예고가 같은 시점 기준 8방향을 사용한다. */
export function relativeArrow(origin: Coord, source: Coord, facing: number) {
  const angle = Math.atan2(source.x - origin.x, origin.y - source.y);
  return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][(Math.round(angle * 4 / Math.PI) + 16 - facing) % 8];
}

export function warning(view: View, now: number, facing: number) {
  const origin = view.player.pos;
  const entries = view.visibleTelegraphs.map(t => {
    const danger = view.rules >= 5 ? inBlast(view.tiles, t.targetPos, t.radius, view.position, view.ground) : chebyshevDistance(origin, t.targetPos) <= t.radius;
    const arrow = relativeArrow(origin, t.targetPos, facing);
    const ms = t.earliestImpactAt === null ? Infinity : Math.max(0, t.earliestImpactAt - now);
    const time = Number.isFinite(ms) ? tr('최단 {0}초', (Math.ceil(ms / 100) / 10).toFixed(1)) : tr('대기');
    return { danger, ms, brief: `${localText(t.label)} ${time}`, text: `${danger ? tr('⚠ 위험') : arrow} · ${localText(t.label)} · ${time}` };
  });
  const direct = view.visibleEnemies.flatMap(enemy => {
    const attack = enemy.warning;
    if (!attack) return [];
    const ms = Math.max(0, attack.impactAt - now);
    const direction = relativeArrow(view.position, enemy.pos, facing);
    const label = attack.strike === 'sweep' ? tr('팔 휩쓸기 · 뒤로') : enemy.rank ? attack.ranged ? tr('사격 · 옆으로') : tr('내려찍기 · 뒤로') : attack.ranged ? tr('사격') : tr('근접');
    const time = tr('{0}초', (Math.ceil(ms / 100) / 10).toFixed(1));
    const text = `${attack.danger ? tr('⚠ 위험') : tr('범위 밖')} ${direction} ${localText(enemy.name)} · ${label} ${time}`;
    const brief = `${direction} ${label} ${time}`;
    return [{ ms, danger: attack.danger, text, brief }];
  });
  const incoming = (view.bolts ?? []).flatMap(bolt => {
    const dx = view.position.x - bolt.pos.x, dy = view.position.y - bolt.pos.y;
    const along = dx * Math.sin(bolt.yaw) - dy * Math.cos(bolt.yaw);
    if (along < 0 || Math.abs(dx * Math.cos(bolt.yaw) + dy * Math.sin(bolt.yaw)) > bodyRadius + volley.radius) return [];
    const ms = Math.max(0, (along - bodyRadius - volley.radius) / volley.speed);
    const brief = relativeArrow(view.position, bolt.pos, facing) + ' ' + tr('날아오는 화살 · 옆으로');
    return [{ ms, danger: true, text: '⚠ ' + brief, brief }];
  });
  const ordered = [...entries, ...direct, ...incoming].sort((a, b) => Number(b.danger) - Number(a.danger) || a.ms - b.ms);
  const first = ordered[0];
  // 다른 부대의 공격이 겹쳐도 늦게 터지는 지면 예고의 회피 지시가 묻히지 않게 한다.
  if (view.rules >= 26 && ordered[2]?.danger && view.visibleEnemies.some(e => e.rank)) {
    const extra = ordered.slice(3).filter(e => e.danger).length;
    const alarms = ordered.slice(0, 3).map(e => e.brief).join(' / ');
    return tr('⚠ 위험') + ' ' + alarms + (extra ? ' ' + tr('· 추가 위험 {0}건', extra) : '');
  }
  if (first && ordered[1] && (incoming.length || view.visibleEnemies.some(e => e.rank))) {
    return [first, ordered[1]].map(e => e.text).join('　/　');
  }
  const count = ordered.filter(entry => entry.danger).length;
  return first && count > 1 ? tr('{0} · 추가 위험 {1}건', first.text, count - 1) : first?.text;
}
