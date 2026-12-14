import { createHash } from 'node:crypto';
import { bodyRadius } from '../../src/application/motion.ts';
import { getCurrentFloorState } from '../../src/engine/step.ts';
import type { run } from './run.ts';

type Run = ReturnType<typeof run>;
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

function exposure(samples: Run['samples']) {
  const targets = samples.map(s => s.bodies.length);
  const pressure = samples.map(s => {
    const direct = s.bodies.flatMap(b => b.threat?.danger ? [b.threat.impactAt] : []);
    const area = s.warnings.flatMap(w => w.earliestImpactAt !== null &&
      Math.hypot(w.targetPos.x - s.pos.x, w.targetPos.y - s.pos.y) <= w.radius + bodyRadius ? [w.earliestImpactAt] : []);
    const times = [...direct, ...area];
    return { at: s.timeMs, count: times.length, remaining: times.map(t => t - s.timeMs) };
  });
  return {
    peakBodies: Math.max(0, ...targets), bodySamples: targets.filter(n => n > 0).length,
    firstBodySample: samples.find(s => s.bodies.length)?.timeMs ?? null,
    peakWarnings: Math.max(0, ...pressure.map(p => p.count)),
    warningSamples: pressure.filter(p => p.count),
    occupiedCells: new Set(samples.map(s => [Math.round(s.pos.x), Math.round(s.pos.y)].join(','))).size,
  };
}

/** 공개된 직접 타격과 상태 피해를 섞지 않는다. 원경 명중만 확인된 경우 피해량은 알 수 없다. */
function combat({ state, samples, timeline: rows }: Run) {
  const player = state.game.player.id;
  const strikes = rows.filter(r => r.attack);
  const targets = new Set(samples.flatMap(s => s.bodies.flatMap(b => b.id ? [b.id] : [])));
  const contacts = new Set<number>();
  const effects = rows.flatMap(row => state.publicEvents.slice(row.from, row.to).flatMap((event, offset) => {
    const start = row.attack?.start ?? row.ticks?.find(t => t.event === row.from + offset)?.start;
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
  const enemies = [...targets].map(id => {
    const hits = effects.flatMap(e => e.event.type === 'attacked' && e.event.attackerId === player &&
      e.event.targetId === id && e.event.damage > 0 ? [{ at: e.at, damage: e.event.damage }] : []);
    const killedAt = effects.find(e => e.event.type === 'actor_died' && e.event.actorId === id)?.at ?? null;
    return {
      id, seenAt: samples.find(s => s.bodies.some(b => b.id === id))?.timeMs ?? null,
      firstHit: hits[0]?.at ?? null, hits: hits.length, damage: hits.reduce((n, hit) => n + hit.damage, 0), killedAt,
    };
  });
  return {
    resolved: strikes.filter(r => r.attack?.outcome !== 'interrupted').length,
    interrupted: strikes.filter(r => r.attack?.outcome === 'interrupted').length,
    pending: state.pendingAction?.kind === 'ranged' || state.pendingAction?.kind === 'melee',
    publicContacts: contacts.size, enemies, effects, rows,
  };
}

export function measure(result: Run) {
  const { config, summary, initial, samples, inputs } = result;
  const battle = combat(result);
  const firstKill = battle.enemies.flatMap(e => e.killedAt === null ? [] : [e.killedAt]).sort((a, b) => a - b)[0];
  return {
    summary, config, start: start(initial), battle, exposure: exposure(samples),
    afterFirstKill: firstKill === undefined ? null : exposure(samples.filter(s => s.timeMs >= firstKill)),
    phases: {
      keeper: battle.enemies.find(e => e.id === 'heart-keeper')?.killedAt ?? null,
      collectedBy: summary.collectedAt ?? null, escaped: summary.stop === 'victory' ? summary.timeMs : null,
    },
    observations: samples.map(s => ({ at: s.timeMs, hash: digest(s) })),
    actions: inputs.map(i => ({ at: i.at, hash: digest(i) })),
    outcomes: battle.rows.map(row => ({ at: row.at, hash: digest([row, result.state.publicEvents.slice(row.from, row.to)]) })),
  };
}
