import type { ContentPack } from '../../src/content/schema.ts';
import type { measure } from './metrics.ts';
import type { run } from './run.ts';

/** 첫 직접 피해 전까지의 손실과 선제 피해를 구분한다. 같은 ms는 양쪽 모두 제외한다. */
export function opening(result: ReturnType<typeof run>, report: ReturnType<typeof measure>, pack: ContentPack) {
  const { initial, samples, state, config } = result;
  const { battle, exposure } = report;
  const player = initial.game.player;
  const outgoing = [], incoming = [], losses = [];
  let kill: number | null = null;
  for (const { at, event } of battle.effects) {
    if (event.type === 'actor_died' && event.actorId !== player.id) kill ??= at;
    if (event.type === 'attacked' && event.damage > 0) {
      const hit = { at, damage: event.damage };
      if (event.attackerId === player.id) outgoing.push(hit);
      if (event.targetId === player.id) {
        incoming.push(hit);
        losses.push(hit);
      }
    }
    if ((event.type === 'terrain_triggered' && event.actorId === player.id) ||
      (event.type === 'status_ticked' && event.targetId === player.id)) losses.push({ at, damage: event.damage });
  }
  const firstHit = outgoing[0]?.at ?? null;
  const firstTaken = incoming[0]?.at ?? null;
  const approach = losses.reduce((sum, h) => sum + (firstHit === null || h.at < firstHit ? h.damage : 0), 0);
  const lead = outgoing.reduce((sum, h) => sum + (firstTaken === null || h.at < firstTaken ? h.damage : 0), 0);
  let mana = 0, stamina = 0;
  for (const event of state.publicEvents) {
    if (event.type !== 'skill_used' || event.actorId !== player.id) continue;
    const skill = pack.skills.get(event.skillId);
    if (!skill) throw new Error(event.skillId);
    mana += skill.cost.mana;
    stamina += skill.cost.stamina;
  }
  // 관찰 당시 행동 가능했으나 공격 입력이 없던 표본만 센다. 회복 시간은 제외한다.
  const attacks = new Set(result.inputs.flatMap(i => i.command === 'primary' && i.down ||
    i.command === 'submit' && (i.intent.kind === 'aim' || i.intent.kind === 'cast') ? [i.at] : []));
  const idle = samples.filter(s => s.bodies.length && s.timeMs >= s.readyAt &&
    !attacks.has(s.timeMs + config.delayMs)).length;
  return { seen: exposure.firstBodySample, firstHit, firstTaken, kill, approach, maxHp: player.maxHp,
    lossPercent: 100 * approach / player.maxHp, lead, taken: incoming.reduce((n, h) => n + h.damage, 0),
    hits: outgoing.length, contacts: battle.publicContacts, resolved: battle.resolved,
    misses: battle.rows.filter(r => r.attack?.outcome === 'miss').length,
    mana, stamina, idleSamples: idle, coverSamples: samples.filter(s => s.cover).length };
}
