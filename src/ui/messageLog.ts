import { inEnglish, tr, label as localText } from '../i18n/presentation.ts';
import type { PlayerObservation } from '../application/session.ts';
import {
  chebyshevDistance,
  sameCoord,
  type Coord,
  type GameEvent,
} from '../engine/index.ts';

const effectNames = new Map([
  ['stunned', 'Stun'], ['poisoned', 'Poison'], ['burning', 'Burn'], ['shielded', 'Fortified'],
  ['fire_trap', 'Fire trap'], ['poison_cloud', 'Poison cloud'], ['spike_trap', 'Spike trap'],
]);

/** The event log keeps stable effect IDs. Resolve them only for the English description. */
function effectName(id: string) {
  return inEnglish ? effectNames.get(id) ?? id : id;
}

export type LogTone = 'normal' | 'danger' | 'reward' | 'system';

export interface LogMessage {
  readonly id: number;
  readonly turn: number;
  readonly tone: LogTone;
  readonly text: string;
}

export const MAX_LOG_MESSAGES = 300;

/**
 * 플레이어와 다른 좌표 사이의 8방위 방향을 반환한다.
 */
export function formatDirectionKo(from: Coord, to: Coord): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return tr('발밑');
  const ns = dy < 0 ? tr('북') : dy > 0 ? tr('남') : '';
  const ew = dx > 0 ? tr('동') : dx < 0 ? tr('서') : '';
  return `${ns}${ew}`;
}

/**
 * 원본 엔진 이벤트를 플레이어용 메시지로 변환한다.
 * 일상 이동(moved)과 시야 밖 액터에 대한 비공개 사건은 제외한다.
 */
export function formatPlayerEvent(
  event: GameEvent,
  visibleActorIds: ReadonlySet<string>,
): { readonly tone: LogTone; readonly text: string } | null {
  switch (event.type) {
    case 'moved':
      return null;
    case 'run_started':
      return {
        tone: 'system',
        text: tr('던전 탐색을 시작했습니다 (시드: {0}).', event.seed),
      };
    case 'waited':
      return { tone: 'normal', text: tr('한 턴 대기하며 주변을 살핍니다.') };
    case 'guard_resolved':
      return {
        tone: event.result === 'perfect' ? 'reward' : 'system',
        text: event.result === 'perfect'
          ? event.style === 'deflect'
            ? tr('{0}의 공격을 쳐냈습니다! (STA +{1})', event.attackerName, event.staminaRefund)
            : tr('{0}의 공격을 저스트 디펜스로 막아냈습니다! (STA +{1})', event.attackerName, event.staminaRefund)
          : tr('{0}의 공격을 막아 피해 {1} 경감 (피해 {2}).', event.attackerName, event.prevented, event.damage),
      };
    case 'rested':
      return {
        tone: 'reward',
        text: tr('휴식하여 체력을 {0} 회복했습니다.', event.healed),
      };
    case 'attacked': {
      const involvesPlayer =
        event.attackerId === 'player' || event.targetId === 'player';
      if (
        !involvesPlayer &&
        !visibleActorIds.has(event.attackerId) &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: event.targetId === 'player' ? 'danger' : 'normal',
        text: tr('{0}이(가) {1}에게 {2}{3} 피해 (남은 HP {4}).', event.attackerName, event.targetName, event.isRanged ? tr('원거리') + ' ' : '', event.damage, event.targetHpAfter),
      };
    }
    case 'skill_used':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return { tone: 'normal', text: tr('{0} 스킬을 사용했습니다!', event.skillName) };
    case 'skill_learned':
      return {
        tone: 'reward',
        text: tr('레벨 {0} 스킬 [{1}]을(를) 학습했습니다!', event.level, event.skillName),
      };
    case 'skill_equipped':
      return {
        tone: 'system',
        text: tr('[{0}]을(를) 슬롯 {1}에 장착했습니다.', event.skillName, event.slotIndex + 1),
      };
    case 'barrier_blocked':
      if (!visibleActorIds.has(event.targetId)) return null;
      return { tone: 'normal', text: localText(event.targetName) + ' · ' + tr('장벽 차단') };
    case 'melee_response':
      if (!visibleActorIds.has(event.targetId)) return null;
      return { tone: 'normal', text: event.targetName + ' ' +
        (event.interrupted ? tr('· 준비 중단') : event.pushed ? tr('· 밀침') : tr('· 버팀')) };
    case 'knocked_back':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: 'normal',
        text: tr('{0}이(가) 밀려났습니다!', event.targetName),
      };
    case 'status_applied':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: event.targetId === 'player' ? 'danger' : 'normal',
        text: tr('{0}에게 [{1}] 적용 ({2}턴).', event.targetName, effectName(event.statusId), event.duration),
      };
    case 'status_ticked':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: event.targetId === 'player' ? 'danger' : 'normal',
        text: tr('{0}이(가) [{1}]로 {2} 피해.', event.targetName, effectName(event.statusId), event.damage),
      };
    case 'status_expired':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: 'normal',
        text: tr('[{0}] 상태가 해제되었습니다.', effectName(event.statusId)),
      };
    case 'actor_stunned':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return {
        tone: event.actorId === 'player' ? 'danger' : 'normal',
        text: tr('{0}은(는) 기절해 행동할 수 없습니다!', event.actorName),
      };
    case 'terrain_triggered':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return {
        tone: 'danger',
        text: tr('{0}이(가) 위험 지형({1})에서 {2} 피해!', event.actorName, effectName(event.terrain), event.damage),
      };
    case 'actor_died':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return {
        tone: event.actorId === 'player' ? 'danger' : 'reward',
        text: tr('{0}이(가) 쓰러졌습니다!', event.actorName),
      };
    case 'xp_gained':
      return {
        tone: 'reward',
        text: tr('경험치 +{0} 획득 (누적 {1}).', event.amount, event.totalXp),
      };
    case 'leveled_up': {
      const statParts: string[] = [];
      if (event.statGains?.str) statParts.push(tr('힘 +{0}', event.statGains.str));
      if (event.statGains?.dex) statParts.push(tr('민첩 +{0}', event.statGains.dex));
      if (event.statGains?.int) statParts.push(tr('지능 +{0}', event.statGains.int));
      if (event.attackBonus > 0) statParts.push(tr('공격 +{0}', event.attackBonus));
      const detail = [
        tr('최대 HP +{0}', event.maxHpBonus),
        ...statParts,
        tr('자원 완전 회복'),
      ].join(', ');
      return {
        tone: 'reward',
        text: tr('레벨 업! Lv.{0} ({1}).', event.newLevel, detail),
      };
    }
    case 'floor_changed':
      return {
        tone: 'system',
        text: tr('지하 {0}층 → 지하 {1}층으로 이동했습니다.', event.fromFloor, event.toFloor),
      };
    case 'item_picked_up':
      return { tone: 'reward', text: tr('{0}을(를) 주웠습니다.', event.itemName) };
    case 'item_used':
      return {
        tone: 'reward',
        text: tr('{0} 사용 (HP +{1}).', event.itemName, event.healed),
      };
    case 'item_equipped':
      return { tone: 'normal', text: tr('{0}을(를) 장착했습니다.', event.itemName) };
    case 'item_dropped':
      return {
        tone: 'normal',
        text: tr('{0}을(를) 바닥에 내려놓았습니다.', event.itemName),
      };
    case 'relic_collected':
      return {
        tone: 'reward',
        text: tr('목표 유물 [{0}] 회수! 탈출 계단으로 향하세요.', event.relicName),
      };
    case 'encounter_resolved':
      return {
        tone: 'system',
        text: `[${localText(event.encounterName)}] ${localText(event.choiceLabel)}`,
      };
    case 'victory_escaped':
      return {
        tone: 'reward',
        text: tr('승리! {0}턴 만에 던전을 돌파하고 생환했습니다.', event.turn),
      };
    case 'defeat_slain':
      return {
        tone: 'danger',
        text: tr('패배... {0}턴 만에 쓰러졌습니다.', event.turn),
      };
    case 'run_abandoned':
      return {
        tone: 'system',
        text: tr('탐험을 포기했습니다 (턴 {0}).', event.turn),
      };
    case 'telegraph_started':
      if (!visibleActorIds.has(event.actorId)) return null;
      return {
        tone: 'danger',
        text: tr('경고! {0}이(가) ({1}, {2})에 [{3}]을(를) 예고했습니다!', event.actorName, event.targetPos.x, event.targetPos.y, event.label),
      };
    case 'telegraph_executed':
      if (!visibleActorIds.has(event.actorId)) return null;
      return {
        tone: event.damage > 0 ? 'danger' : 'normal',
        text:
          event.damage > 0
            ? tr('{0}의 예고 공격이 명중해 {1} 피해!', event.actorName, event.damage)
            : tr('{0}의 예고 공격을 회피했습니다.', event.actorName),
      };
    case 'boss_phase_changed':
      if (!visibleActorIds.has(event.bossId)) return null;
      return {
        tone: 'danger',
        text: tr('{0}이(가) 2페이즈에 돌입했습니다!', event.bossName),
      };
    case 'boss_reward_offered':
      return {
        tone: 'reward',
        text: tr('보스 [{0}] 처치 보상 선택지가 열렸습니다!', event.bossName),
      };
    case 'boss_reward_claimed':
      return {
        tone: 'reward',
        text: tr('고유 보상 [{0}]을(를) 획득했습니다!', event.itemName),
      };
    case 'boss_reward_converted':
      return {
        tone: 'reward',
        text: tr('보상 대신 재련 조각 {0}개를 받았습니다 (보유: {1}개).', event.amount, event.totalShards),
      };
    case 'item_salvaged':
      return {
        tone: 'reward',
        text: tr('[{0}]을(를) 분해해 재련 조각 {1}개를 얻었습니다 (보유: {2}개).', event.itemName, event.amount, event.totalShards),
      };
    case 'forge_item_crafted':
      return {
        tone: 'reward',
        text: tr('[{0}]을(를) {1}조각에 제작했습니다 (남은 제작 {2}회).', event.itemName, event.cost, event.remainingUses),
      };
    case 'gold_gained':
      return {
        tone: 'reward',
        text: tr('{0}G를 획득했습니다 (보유: {1}G).', event.amount, event.totalGold),
      };
    case 'item_bought':
      return {
        tone: 'system',
        text: tr('[{0}]을(를) {1}G에 구매했습니다.', event.itemName, event.price),
      };
    case 'item_sold':
      return {
        tone: 'reward',
        text: tr('[{0}]을(를) {1}G에 판매했습니다.', event.itemName, event.price),
      };
  }
}

/**
 * before/after 현재 시야(FOV) 차이를 비교해 새 발견·재등장 위협 메시지를 생성한다.
 * explored 기반 캐시가 아니라 obs.visible[y][x]만 사용하여 숨은 정보를 누출하지 않는다.
 */
/**
 * 턴 내 이벤트를 플레이어 로그 항목으로 변환하며, 다중 피격/처치 스킬은 집계 요약을 제공합니다.
 */
export function formatTurnEventsForLog(
  events: readonly GameEvent[],
  visibleActorIds: ReadonlySet<string>,
): Array<{ readonly tone: LogTone; readonly text: string }> {
  const playerSkill = events.find(
    /** 한 턴의 연속 명중을 묶을 플레이어 기술 사용을 찾는다. */
    (e): e is Extract<GameEvent, { type: 'skill_used' }> =>
      e.type === 'skill_used' && e.actorId === 'player',
  );
  const playerAttacks = events.filter(
    /** 기술 요약에 합칠 플레이어의 타격 사건을 추린다. */
    (e): e is Extract<GameEvent, { type: 'attacked' }> =>
      e.type === 'attacked' && e.attackerId === 'player',
  );
  if (playerSkill && playerAttacks.length >= 2) {
    const kills = events.filter(
      /** 같은 턴에 플레이어가 처치한 대상만 센다. */
      (e): e is Extract<GameEvent, { type: 'actor_died' }> =>
        e.type === 'actor_died' && e.byActorId === 'player',
    ).length;
    const entries: Array<{ readonly tone: LogTone; readonly text: string }> = [
      {
        tone: kills > 0 ? 'reward' : 'normal',
        text: tr('{0}: {1}명 적중{2}!', playerSkill.skillName, playerAttacks.length, kills > 0 ? tr(', {0}명 처치', kills) : ''),
      },
    ];
    for (const ev of events) {
      if (
        ev.type === 'skill_used' ||
        (ev.type === 'attacked' && ev.attackerId === 'player') ||
        (ev.type === 'actor_died' && ev.byActorId === 'player')
      ) {
        continue;
      }
      const formatted = formatPlayerEvent(ev, visibleActorIds);
      if (formatted) entries.push(formatted);
    }
    return entries;
  }

  const entries: Array<{ readonly tone: LogTone; readonly text: string }> = [];
  for (const ev of events) {
    const formatted = formatPlayerEvent(ev, visibleActorIds);
    if (formatted) entries.push(formatted);
  }
  return entries;
}

/** 같은 층의 연속 관찰에서 새 발견과 재등장을 구별하며 처음 본 대상 키를 전달받은 집합에 추가한다. */
export function deriveDiscoveryMessages(
  before: PlayerObservation,
  after: PlayerObservation,
  knownEntityKeys: Set<string>,
): Array<{ readonly tone: LogTone; readonly text: string }> {
  if (before.currentFloor !== after.currentFloor) {
    return [];
  }

  const messages: Array<{ readonly tone: LogTone; readonly text: string }> = [];
  const prevEnemyIds = new Set(before.visibleEnemies.map(
    /** 계속 시야에 있던 적의 중복 알림을 막기 위해 직전 ID를 모은다. */
    (e) => e.id));

  for (const enemy of after.visibleEnemies) {
    if (prevEnemyIds.has(enemy.id)) continue;
    const key = `enemy:${enemy.id}`;
    const dist = chebyshevDistance(after.player.pos, enemy.pos);
    const dir = formatDirectionKo(after.player.pos, enemy.pos);
    if (knownEntityKeys.has(key)) {
      messages.push({
        tone: 'danger',
        text: tr('{0}이(가) 다시 시야에 나타났습니다 ({1} {2}칸).', enemy.name, dir, dist),
      });
    } else {
      knownEntityKeys.add(key);
      messages.push({
        tone: 'danger',
        text: tr('{0}을(를) 발견했습니다 ({1} {2}칸)!', enemy.name, dir, dist),
      });
    }
  }

  if (
    after.visibleRelicPos &&
    after.visible[after.visibleRelicPos.y]?.[after.visibleRelicPos.x]
  ) {
    const key = `relic:${after.currentFloor}`;
    if (!knownEntityKeys.has(key)) {
      knownEntityKeys.add(key);
      const dist = chebyshevDistance(after.player.pos, after.visibleRelicPos);
      const dir = formatDirectionKo(after.player.pos, after.visibleRelicPos);
      messages.push({
        tone: 'reward',
        text: tr('목표 유물 [{0}] 발견 ({1} {2}칸)!', after.relicName, dir, dist),
      });
    }
  }

  for (const g of after.visibleGroundItems) {
    if (!after.visible[g.pos.y]?.[g.pos.x]) continue;
    const key = `item:${g.item.id}`;
    if (!knownEntityKeys.has(key)) {
      knownEntityKeys.add(key);
      const dist = chebyshevDistance(after.player.pos, g.pos);
      const dir = formatDirectionKo(after.player.pos, g.pos);
      messages.push({
        tone: 'normal',
        text: tr('바닥에서 {0} 발견 ({1} {2}칸).', g.item.name, dir, dist),
      });
    }
  }

  for (const enc of after.visibleEncounters) {
    if (!after.visible[enc.pos.y]?.[enc.pos.x]) continue;
    const key = `enc:${enc.id}`;
    if (!knownEntityKeys.has(key)) {
      knownEntityKeys.add(key);
      const dist = chebyshevDistance(after.player.pos, enc.pos);
      const dir = formatDirectionKo(after.player.pos, enc.pos);
      messages.push({
        tone: 'system',
        text: tr('조우 [{0}] 발견 ({1} {2}칸).', enc.name, dir, dist),
      });
    }
  }

  return messages;
}

/**
 * 현재 시야(obs.visible[y][x])에 실제로 보이는 위협·목표·아이템·계단·위험 지형을
 * 우선순위(적 → 발밑/목표/계단/조우 → 아이템/함정) 순으로 1~2줄 요약한다.
 * explored 상태만으로는 시야 요약에 포함하지 않는다.
 */
export function buildSurroundingsSummary(obs: PlayerObservation): string {
  const entries: string[] = [];
  const p = obs.player.pos;

  // 1. 시야 내 적
  const sortedEnemies = [...obs.visibleEnemies].sort(
    /** 주변 대상을 플레이어와의 칸 거리가 가까운 순으로 정렬한다. */
    (a, b) => chebyshevDistance(p, a.pos) - chebyshevDistance(p, b.pos),
  );
  for (const enemy of sortedEnemies.slice(0, 2)) {
    const dist = chebyshevDistance(p, enemy.pos);
    const dir = formatDirectionKo(p, enemy.pos);
    entries.push(tr('{0}({1} {2}칸)', enemy.name, dir, dist));
  }
  if (sortedEnemies.length > 2) {
    entries.push(tr('적 +{0}명', sortedEnemies.length - 2));
  }

  // 2. 현재 시야 내 유물 / 조우
  if (
    obs.visibleRelicPos &&
    obs.visible[obs.visibleRelicPos.y]?.[obs.visibleRelicPos.x]
  ) {
    const dist = chebyshevDistance(p, obs.visibleRelicPos);
    const dir = formatDirectionKo(p, obs.visibleRelicPos);
    entries.push(
      dist === 0
        ? tr('유물 {0}(발밑)', obs.relicName)
        : tr('유물 {0}({1} {2}칸)', obs.relicName, dir, dist),
    );
  }

  for (const enc of obs.visibleEncounters) {
    if (!obs.visible[enc.pos.y]?.[enc.pos.x]) continue;
    const dist = chebyshevDistance(p, enc.pos);
    const dir = formatDirectionKo(p, enc.pos);
    entries.push(
      dist === 0 ? tr('조우:{0}(발밑)', enc.name) : tr('조우:{0}({1} {2}칸)', enc.name, dir, dist),
    );
  }

  // 3. 현재 시야 내 계단 & 위험 지형
  let stairsLabel: string | null = null;
  let hazardCount = 0;
  let nearestHazard: { label: string; pos: Coord } | null = null;
  for (let y = 0; y < obs.mapHeight; y += 1) {
    for (let x = 0; x < obs.mapWidth; x += 1) {
      if (!obs.visible[y]?.[x]) continue;
      const tile = obs.tiles[y]?.[x];
      if (!tile) continue;
      if (
        tile === 'stairs_down' ||
        tile === 'stairs_up' ||
        tile === 'stairs_exit'
      ) {
        const dist = chebyshevDistance(p, { x, y });
        const dir = formatDirectionKo(p, { x, y });
        const name =
          tile === 'stairs_exit'
            ? tr('탈출 계단')
            : tile === 'stairs_down'
              ? tr('아래층 계단')
              : tr('위층 계단');
        stairsLabel = sameCoord(p, { x, y })
          ? tr('{0}(발밑)', name)
          : tr('{0}({1} {2}칸)', name, dir, dist);
      } else if (
        tile === 'fire_trap' ||
        tile === 'poison_cloud' ||
        tile === 'spike_trap'
      ) {
        hazardCount += 1;
        if (!nearestHazard) {
          nearestHazard = {
            label:
              tile === 'fire_trap'
                ? tr('화염 함정')
                : tile === 'poison_cloud'
                  ? tr('독구름')
                  : tr('가시 함정'),
            pos: { x, y },
          };
        }
      }
    }
  }
  if (stairsLabel) entries.push(stairsLabel);

  // 4. 현재 시야 내 아이템
  const visibleItems = obs.visibleGroundItems.filter(
    /** 기억만 남은 물품을 현재 주변 목록에서 제외한다. */
    (g) => obs.visible[g.pos.y]?.[g.pos.x],
  );
  if (visibleItems.length > 0) {
    const first = visibleItems[0]!;
    const dist = chebyshevDistance(p, first.pos);
    const dir = formatDirectionKo(p, first.pos);
    const base =
      dist === 0
        ? tr('{0}(발밑)', first.item.name)
        : tr('{0}({1} {2}칸)', first.item.name, dir, dist);
    entries.push(
      visibleItems.length > 1
        ? tr('{0} 외 {1}개', base, visibleItems.length - 1)
        : base,
    );
  }

  if (nearestHazard) {
    const dist = chebyshevDistance(p, nearestHazard.pos);
    const dir = formatDirectionKo(p, nearestHazard.pos);
    entries.push(
      hazardCount > 1
        ? tr('{0}({1} {2}칸) 외 위험 {3}', nearestHazard.label, dir, dist, hazardCount - 1)
        : tr('{0}({1} {2}칸)', nearestHazard.label, dir, dist),
    );
  }

  if (entries.length === 0) {
    return tr('주변 시야: 특이 사항 없음');
  }
  return tr('주변 시야: {0}{1}', entries.slice(0, 4).join(' · '), entries.length > 4 ? tr(' (+{0}, x로 확인)', entries.length - 4) : '');
}
