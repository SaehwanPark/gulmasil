import { label as localText, tr } from '../i18n/presentation.ts';
import { bodyRadius } from '../application/motion.ts';
import { boltSpeed, volley } from '../application/volley.ts';
import { inBlast } from '../application/direct.ts';
import type { View } from './crypt.ts';
import { chebyshevDistance, type Coord } from '../engine/types.ts';

export const traits = {
  berserk: { label: tr('▲ 광폭'), tint: 0xff5033 },
  regenerating: { label: tr('✚ 재생'), tint: 0x72ff9b },
  venomous: { label: tr('● 맹독'), tint: 0xdf65ff },
  warded: { label: tr('◇ 수호'), tint: 0x62d9ff },
};

/** 공개된 지면 예고 중 지정 위치를 덮는 것이 있는지 확인한다. */
export function threatened(view: View, tile: Coord) {
  return view.visibleTelegraphs.some(
    /** 규칙 5부터 지형 차단을 적용하고 옛 규칙은 칸 거리만 쓴다. */
    t => view.rules >= 5 ? inBlast(view.tiles, t.targetPos, t.radius, tile, view.ground) : chebyshevDistance(tile, t.targetPos) <= t.radius);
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

const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

/** 피격과 위험 예고가 같은 시점 기준 8방향을 사용한다. */
export function relativeArrow(origin: Coord, source: Coord, facing: number) {
  const angle = Math.atan2(source.x - origin.x, origin.y - source.y);
  return arrows[(Math.round(angle * 4 / Math.PI) + 16 - facing) % 8];
}

/** 공개된 예고와 비행체를 표시 시각(ms) 기준으로 요약한다. 경고가 없으면 undefined다. */
export function warning(view: View, now: number, facing: number) {
  const origin = view.player.pos;
  const entries = view.visibleTelegraphs.map(
    /** 지면 예고에 상대 방향과 가장 빠른 피격 시각을 붙이고 미정 시각은 대기로 둔다. */
    t => {
      const danger = view.rules >= 5 ? inBlast(view.tiles, t.targetPos, t.radius, view.position, view.ground) : chebyshevDistance(origin, t.targetPos) <= t.radius;
      const source = view.visibleEnemies.find(e => e.id === t.actorId && e.flight);
      const arrow = relativeArrow(origin, t.targetPos, facing);
      const from = source ? ' ' + relativeArrow(view.position, source.pos, facing) : '';
      const ms = t.earliestImpactAt === null ? Infinity : Math.max(0, t.earliestImpactAt - now);
      const time = Number.isFinite(ms) ? tr('최단 {0}초', (Math.ceil(ms / 100) / 10).toFixed(1)) : tr('대기');
      return { danger, ms, brief: `${from.trim()} ${localText(t.label)} ${time}`.trim(), text: `${danger ? tr('⚠ 위험') + from : arrow} · ${localText(t.label)} · ${time}` };
    });
  if (view.bow && view.bow.stage !== 'reload') {
    const { stage, direction, danger } = view.bow;
    const action = stage === 'draw' ? tr('조준 중 · 엄폐') : danger ? tr('고정 · 옆으로') : tr('고정 · 사선 밖');
    const brief = arrows[(direction + 8 - facing) % 8] + ' ' + tr('장궁') + ' · ' + action;
    entries.push({ danger, ms: Infinity, brief, text: (danger ? '⚠ ' : '') + brief });
  }
  const burst = view.barrage;
  if (burst) {
    const ms = Math.max(0, burst.at - now);
    const time = tr('{0}초', (Math.ceil(ms / 100) / 10).toFixed(1));
    const kind = burst.pattern === 'fan' ? tr('부채꼴') :
      (burst.pattern === 'salvo' ? tr('마법탄') : tr('연속 사격')) + ' ' + burst.shot + '/' + burst.shots;
    const action = burst.stage === 'aim' ? tr('조준 중') : burst.danger
      ? burst.pattern === 'fan' ? tr('고정 · 틈으로') : tr('고정 · 옆으로') : tr('고정 · 사선 밖');
    const yaw = burst.incomingYaw;
    const direction = yaw === undefined ? '' : relativeArrow(view.position,
      { x: view.position.x - Math.sin(yaw), y: view.position.y + Math.cos(yaw) }, facing) + ' ';
    const brief = direction + kind + ' · ' + action + ' ' + time;
    entries.push({ danger: burst.danger, ms, brief, text: (burst.danger ? '⚠ ' : '') + brief });
  }
  const direct = view.visibleEnemies.flatMap(/** 공격을 예고한 적만 추려 남은 시간과 회피 방향을 표시한다. */ enemy => {
    const attack = enemy.warning;
    if (!attack) return [];
    const ms = Math.max(0, attack.impactAt - now);
    const direction = relativeArrow(view.position, enemy.pos, facing);
    const label = enemy.cut ? enemy.cut.cutting ? tr('발도') : tr('발도 · 옆으로') : attack.second ? tr('연타 · 뒤로') : enemy.form === 'wasp' ? tr('독침 · 옆으로') :
      enemy.form === 'beetle' ? tr('돌진 · 옆으로') : enemy.form === 'hound' ? tr('도약 물기 · 옆으로') : attack.strike === 'sweep' ? tr('팔 휩쓸기 · 뒤로') : enemy.rank ? attack.ranged ? tr('사격 · 옆으로') : tr('내려찍기 · 뒤로') : attack.ranged ? tr('사격') : tr('근접');
    const time = tr('{0}초', (Math.ceil(ms / 100) / 10).toFixed(1));
    const text = `${attack.danger ? tr('⚠ 위험') : tr('범위 밖')} ${direction} ${localText(enemy.name)} · ${label} ${time}`;
    const brief = `${direction} ${label} ${time}`;
    return [{ ms, danger: attack.danger, text, brief }];
  });
  const incoming = (view.bolts ?? []).flatMap(
    /** 이미 지나갔거나 몸을 비껴가는 화살은 제외하고 접촉까지의 시간을 추정한다. */
    bolt => {
      const dx = view.position.x - bolt.pos.x, dy = view.position.y - bolt.pos.y;
      const along = dx * Math.sin(bolt.yaw) - dy * Math.cos(bolt.yaw);
      if (along < 0 || Math.abs(dx * Math.cos(bolt.yaw) + dy * Math.sin(bolt.yaw)) > bodyRadius + volley.radius) return [];
      const ms = Math.max(0, (along - bodyRadius - volley.radius) / boltSpeed(bolt));
      const brief = relativeArrow(view.position, bolt.pos, facing) + ' ' + (bolt.pattern ? tr('탄막 · 옆으로') :
        bolt.longbow ? tr('장궁 화살 · 옆으로') : tr('날아오는 화살 · 옆으로'));
      return [{ ms, danger: true, text: '⚠ ' + brief, brief }];
    });
  const dragon = view.visibleEnemies.find(e => e.wyvern);
  const bite = dragon?.wyvern?.phase === 'bite' && dragon.wyvern;
  if (view.fire || bite) {
    const { fire, position } = view;
    const danger = fire?.danger ?? (bite && bite.danger);
    const from = dragon?.pos ?? (fire && { x: position.x - Math.sin(fire.yaw), y: position.y + Math.cos(fire.yaw) });
    const ms = Math.max(0, (fire?.at ?? (bite ? bite.until : now)) - now);
    const label = danger
      ? bite ? tr('물기 · 옆으로') : fire?.live ? tr('잔불 · 불길 밖으로') : tr('브레스 · 기둥 뒤나 옆으로')
      : bite ? tr('물기') : fire?.live ? tr('잔불') : tr('브레스');
    const time = tr('{0}초', (Math.ceil(ms / 100) / 10).toFixed(1));
    const brief = [from && relativeArrow(position, from, facing), label, time].join(' ');
    direct.push({ ms, danger, text: (danger ? tr('⚠ 위험') : tr('범위 밖')) + ' ' + brief, brief });
  }
  const ordered = [...entries, ...direct, ...incoming].sort(
    /** 현재 위험한 항목부터 같은 위험도에서는 도착이 빠른 순으로 정렬한다. */
    (a, b) => Number(b.danger) - Number(a.danger) || a.ms - b.ms);
  const first = ordered[0];
  // 다른 부대의 공격이 겹쳐도 늦게 터지는 지면 예고의 회피 지시가 묻히지 않게 한다.
  if (view.rules >= 26 && ordered[2]?.danger && view.visibleEnemies.some(
    /** 세 위험을 함께 표시할 부대 전투인지 확인한다. */
    e => e.rank)) {
    const extra = ordered.slice(3).filter(/** 앞의 세 예고를 뺀 뒤 남은 실질 위험만 센다. */ e => e.danger).length;
    const alarms = ordered.slice(0, 3).map(/** 동시에 읽을 세 예고를 짧은 회피 문구로 줄인다. */ e => e.brief).join(' / ');
    return tr('⚠ 위험') + ' ' + alarms + (extra ? ' ' + tr('· 추가 위험 {0}건', extra) : '');
  }
  if (view.rules >= 44 && first && ordered[1]?.danger && view.visibleEnemies.some(e => e.form)) {
    const extra = ordered.slice(2).filter(entry => entry.danger).length;
    return tr('⚠ 위험') + ' ' + [first.brief, ordered[1].brief].join(' / ') +
      (extra ? ' ' + tr('· 추가 위험 {0}건', extra) : '');
  }
  if (first && ordered[1] && (incoming.length || view.visibleEnemies.some(
    /** 화살 없이도 두 예고를 병기할 계급 보유 적을 찾는다. */
    e => e.rank))) {
    return [first, ordered[1]].map(/** 우선순위가 높은 두 예고의 상세 문구를 이어 붙인다. */ e => e.text).join('　/　');
  }
  const count = ordered.filter(/** 대표 경고에 더할 개수에서 범위 밖 예고는 뺀다. */ entry => entry.danger).length;
  return first && count > 1 ? tr('{0} · 추가 위험 {1}건', first.text, count - 1) : first?.text;
}
