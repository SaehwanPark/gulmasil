import { createHash } from 'node:crypto';
import { bodyRadius } from '../../src/application/motion.ts';
import { getCurrentFloorState } from '../../src/engine/step.ts';
import type { run } from './run.ts';

type Run = ReturnType<typeof run>;
/** 직렬화 가능한 관측 자료를 JSON 키 순서까지 포함해 SHA-256 16진수로 요약한다. */
export function digest(data: unknown) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

/** 배치·실제 시작 자원은 정책 종료 뒤에만 읽는다. 시드 이름과 RNG 상태는 배치와 별도로 비교한다. */
function start(initial: Run['initial']) {
  const { game, gaze, rules } = initial;
  const floor = getCurrentFloorState(game);
  const { map, enemies, groundItems, relicPos, encounters } = floor;
  const layout = digest({ map, enemies, groundItems, relicPos, encounters });
  const { player } = game;
  const equipment = [player.equippedWeapon?.defId, player.equippedArmor?.defId];
  return {
    layout, equipment, rules, pack: game.contentVersion, version: game.version, gaze,
    condition: digest({ layout, player, gaze }), rng: digest(game.rng), snapshot: digest(initial),
    enemies: enemies.length,
  };
}

/** 관찰 표본에서 동시 노출·예고 개수와 머문 칸 수를 계산한다. 표본 횟수는 지속 시간과 구별한다. */
function exposure(samples: Run['samples']) {
  const targets = samples.map(/** 매 표본에 드러난 몸체 수를 읽는다. */ s => s.bodies.length);
  const pressure = samples.map(/** 몸체의 직접 위협과 반경이 겹치는 지면 예고를 같은 시각 기준으로 모은다. */ s => {
    const direct = s.bodies.flatMap(
      /** 현재 위험한 직접 공격의 도달 예정 시각만 추린다. */
      b => b.threat?.danger ? [b.threat.impactAt] : []);
    const area = s.warnings.flatMap(
      /** 가장 빠른 피격 시각이 알려지고 몸체까지 닿는 지면 예고를 남긴다. */
      w => w.earliestImpactAt !== null &&
        Math.hypot(w.targetPos.x - s.pos.x, w.targetPos.y - s.pos.y) <= w.radius + bodyRadius ? [w.earliestImpactAt] : []);
    const times = [...direct, ...area];
    return { at: s.timeMs, count: times.length, remaining: times.map(
      /** 예고 시각에서 표본 시각을 빼 남은 밀리초로 바꾼다. */
      t => t - s.timeMs) };
  });
  return {
    peakBodies: Math.max(0, ...targets), bodySamples: targets.filter(/** 적이 하나 이상 드러난 표본만 센다. */ n => n > 0).length,
    firstBodySample: samples.find(/** 몸체를 처음 확인한 표본 시각을 찾는다. */ s => s.bodies.length)?.timeMs ?? null,
    peakWarnings: Math.max(0, ...pressure.map(/** 최대 동시 예고 수를 비교할 표본별 개수를 읽는다. */ p => p.count)),
    warningSamples: pressure.filter(/** 위협이 겹치지 않은 빈 표본은 경고 상세에서 뺀다. */ p => p.count),
    occupiedCells: new Set(samples.map(
      /** 연속 좌표를 가장 가까운 정수 칸으로 묶어 중복 방문을 제거한다. */
      s => [Math.round(s.pos.x), Math.round(s.pos.y)].join(','))).size,
  };
}

/** 공개된 직접 타격과 상태 피해를 섞지 않는다. 원경 명중만 확인된 경우 피해량은 알 수 없다. */
function combat({ state, samples, timeline: rows }: Run) {
  const player = state.game.player.id;
  const strikes = rows.filter(/** 공격 결과가 있는 전투 행만 모은다. */ r => r.attack);
  const targets = new Set(samples.flatMap(
    /** 각 표본에서 공개된 적 ID를 수집한다. */
    s => s.bodies.flatMap(
      /** 식별되지 않은 윤곽은 적별 통계에서 뺀다. */
      b => b.id ? [b.id] : [])));
  const contacts = new Set<number>();
  const effects = rows.flatMap(
    /** 전투 행이 가리키는 공개 사건 구간에만 시간을 연결한다. */
    row => state.publicEvents.slice(row.from, row.to).flatMap(
      /** 공격 시작 시각과 사건을 연결하고 피해·사망·상태·밀침·지형 효과만 남긴다. */
      (event, offset) => {
        const start = row.attack?.start ?? row.ticks?.find(
          /** 행 안의 상대 위치를 전체 사건 번호로 환산해 해당 틱을 찾는다. */
          t => t.event === row.from + offset)?.start;
        if (event.type === 'attacked' && event.attackerId === player && start !== undefined) {
          contacts.add(start);
          targets.add(event.targetId);
        }
        if (event.type === 'actor_died' || event.type === 'attacked' || event.type === 'status_ticked' ||
          event.type === 'knocked_back' || event.type === 'status_applied' || event.type === 'terrain_triggered') {
          return [{ at: row.at, start, event }];
        }
        return [];
      }));
  const enemies = [...targets].map(/** 대상별 최초 관찰·명중·누적 피해·사망 시각을 연결한다. */ id => {
    const hits = effects.flatMap(
      /** 해당 대상에 플레이어가 직접 가한 양수 피해만 명중으로 기록한다. */
      e => e.event.type === 'attacked' && e.event.attackerId === player &&
        e.event.targetId === id && e.event.damage > 0 ? [{ at: e.at, damage: e.event.damage }] : []);
    const killedAt = effects.find(
      /** 대상의 사망이 공개 사건에 처음 기록된 시각을 찾는다. */
      e => e.event.type === 'actor_died' && e.event.actorId === id)?.at ?? null;
    return {
      id, seenAt: samples.find(
        /** 이 적이 식별된 가장 이른 표본을 찾는다. */
        s => s.bodies.some(
          /** 현재 표본에 같은 ID의 몸체가 있는지 확인한다. */
          b => b.id === id))?.timeMs ?? null,
      firstHit: hits[0]?.at ?? null, hits: hits.length, damage: hits.reduce(
        /** 직접 명중의 피해만 합산한다. */
        (n, hit) => n + hit.damage, 0), killedAt,
    };
  });
  return {
    resolved: strikes.filter(/** 중단되지 않고 판정된 공격 행을 센다. */ r => r.attack?.outcome !== 'interrupted').length,
    interrupted: strikes.filter(/** 공격 도중 끊긴 사례를 별도로 센다. */ r => r.attack?.outcome === 'interrupted').length,
    pending: state.pendingAction?.kind === 'ranged' || state.pendingAction?.kind === 'melee',
    publicContacts: contacts.size, enemies, effects, rows,
  };
}

/** 정책 실행 후에만 내부 초기 상태를 읽고 공개 전투·노출 지표와 비교용 시간별 해시를 구성한다. */
export function measure(result: Run) {
  const { config, summary, initial, samples, inputs } = result;
  const battle = combat(result);
  const firstKill = battle.enemies.flatMap(
    /** 사망이 확인된 적에서만 사망 시각을 추린다. */
    e => e.killedAt === null ? [] : [e.killedAt]).sort(
    /** 여러 사망 시각 중 첫 처치 시점을 고르도록 오름차순으로 정렬한다. */
    (a, b) => a - b)[0];
  return {
    summary, config, start: start(initial), battle, exposure: exposure(samples),
    afterFirstKill: firstKill === undefined ? null : exposure(samples.filter(
      /** 첫 처치가 일어난 시점부터의 노출만 다시 계산한다. */
      s => s.timeMs >= firstKill)),
    phases: {
      keeper: battle.enemies.find(
        /** 심장 파수꾼의 사망 시각을 단계 전환 기준으로 읽는다. */
        e => e.id === 'heart-keeper')?.killedAt ?? null,
      collectedBy: summary.collectedAt ?? null, escaped: summary.stop === 'victory' ? summary.timeMs : null,
    },
    observations: samples.map(
      /** 공개 관찰의 최초 분기를 찾도록 시각과 표본 해시를 남긴다. */
      s => ({ at: s.timeMs, hash: digest(s) })),
    actions: inputs.map(
      /** 시각이 같은 입력도 순서와 내용의 차이를 확인할 수 있게 기록한다. */
      i => ({ at: i.at, hash: digest(i) })),
    outcomes: battle.rows.map(
      /** 각 전투 행과 그 행에 속한 공개 사건을 묶어 결과 해시를 만든다. */
      row => ({ at: row.at, hash: digest([row, result.state.publicEvents.slice(row.from, row.to)]) })),
  };
}
