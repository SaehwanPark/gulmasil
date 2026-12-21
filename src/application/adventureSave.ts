import { drawSchema, validDraw } from './draw.ts';
import { guardSchema } from './guard.ts';
import { longbow, masterAt, masters } from '../content/masters.ts';
import { barrageSchema, nextPattern, pattern, patterns } from './barrage.ts';
import { feudSchema, retaliationMs, revengeDuration } from './retaliation.ts';
import { flameSchema } from './breath.ts';
import { glideAt, span, wyvernSchema } from './wyvern.ts';
import { roomToFly } from './wyvernBody.ts';
import { patrolAt } from './mixedFields.ts';
import { patrols } from '../content/patrol.ts';
import { staggerMs } from './pressure.ts';
import { silk } from './web.ts';
import { forms, wingOf } from '../engine/stature.ts';
import { noticeLimit, recoveryMs } from './awareness.ts';
import { initialLoadout, loadoutSchema, restoreBelt, validLoadout } from './loadout.ts';
import { campaignCombat, clockRules } from './clockRules.ts';
import { usesWatch } from './sentry.ts';
import { attackDelay, crossfireEnabled, boltSchema, pointSchema } from './volley.ts';
import { activeCourse, fieldCompanies } from './stroll.ts';
import { attackOutcome, timelineSchema } from './combatTimeline.ts';
import { heroFor } from '../content/heroes.ts';
import { supportsMode, compatibleAdventurePack } from './scenarioAccess.ts';
import { MAX_INVENTORY_SIZE } from '../engine/step.ts';
import { verticalMovement } from './jump.ts';
import { climbMs, reachableLip } from './mantle.ts';
import { groundHeight } from '../engine/elevation.ts';
import { cell, fits, motionMs } from './motion.ts';
import { chebyshevDistance, sameCoord, type Actor, type Coord, type DungeonMap, type GameState } from '../engine/types.ts';
import { launch } from './pulse.ts';
import { z } from 'zod';
import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { GameEventSchema } from '../engine/events.ts';
import { readStoredGame, separateGraphItems, serializeSave } from '../engine/save.ts';
import { direction, field, intent, portal, ranged, travel } from './clockReplay.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';

const at = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 60_000);
const id = z.string().min(1);
const ticks = z.array(z.strictObject({ id, at }));
const timers = z.strictObject({
  id, statusTicks: ticks, cooldownTicks: ticks,
  regenAt: at.optional(), telegraphAt: at.optional(), queenRegenAt: at.optional(), stunImmunityAt: at.optional(),
}).transform(
  /** 선택적인 적 효과 시각도 키를 유지해 복원한 타이머와 실행 중 표현을 맞춘다. */
  t => ({ ...t, regenAt: t.regenAt, telegraphAt: t.telegraphAt, queenRegenAt: t.queenRegenAt, stunImmunityAt: t.stunImmunityAt }));
const strike = z.enum(['sweep', 'crush', 'fissure']);
const schedule = {
  flames: flameSchema.optional(),
  enemies: z.array(z.strictObject({ id, at, phase: z.enum(['ready', 'impact']),
    feud: feudSchema.optional(), drawingBow: z.literal(true).optional(),
    support: z.strictObject({ pos: z.strictObject({ x: at, y: at }), until: at }).optional(),
    wyvern: wyvernSchema.optional(),
    staggerAt: at.optional(),
    recoveryYaw: z.number().min(-Math.PI).max(Math.PI).optional(),
    barrageRecovery: z.literal(true).optional(), lastPattern: pattern.optional(),
    lastStrike: strike.optional(), rallyAt: at.optional(), commander: id.optional(), shaken: z.literal(true).optional(),
    sound: z.strictObject({ at, pos: z.strictObject({ x: at, y: at }) }).optional(),
    facing: z.number().finite().min(-Math.PI).max(Math.PI).optional(),
    notice: z.strictObject({ at, exposure: at.lt(noticeLimit), pos: z.strictObject({ x: at, y: at }).optional() }).optional(),
    sighting: z.strictObject({ impact: z.literal(true).optional(), lostAt: at.optional(), at, pos: z.strictObject({ x: at, y: at }) }).optional(),
    from: z.strictObject({ x: at, y: at }).optional(),
    windup: z.strictObject({ draw: drawSchema.optional(), barrage: barrageSchema.optional(), reprisal: z.literal(true).optional(), second: z.literal(true).optional(), rush: at.min(1).max(3).optional(), web: z.literal(true).optional(), strike: strike.optional(), mark: pointSchema.optional(), duration: at.min(200).max(3000).optional(),
      slope: z.number().finite().optional(), yaw: z.number().finite(), ranged: z.boolean() }).nullable().optional() })),
  enemyTimers: z.array(timers), respawnTickAt: at.optional(),
};
const frozen = z.strictObject({ ...schedule, depth: at, leftAt: at })
  .transform(/** 휴면 층에서 재등장 일정이 없는 경우도 같은 형태로 복원한다. */ f => ({ ...f, respawnTickAt: f.respawnTickAt }));
const pending = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ranged'), intent: ranged, start: at, impactAt: at }),
  z.strictObject({ kind: z.literal('move'), slowed: z.literal(true).optional(), dir: direction, impactAt: at }),
  z.strictObject({ kind: z.literal('travel'), action: z.union([travel, portal]), impactAt: at }),
  z.strictObject({ kind: z.literal('field'), action: field, impactAt: at }),
  z.strictObject({ kind: z.literal('melee'), targetId: id, impactAt: at }),
]);
const outcome = z.strictObject({ outcome: attackOutcome, timeMs: at });
const snapshot = z.strictObject({
  loadout: loadoutSchema.optional(),
  distantHitAt: at.optional(), revealedUntil: at.optional(),
  lootIds: z.array(id).nonempty().optional(),
  trail: z.array(z.strictObject({ depth: at, x: at, y: at })).optional(),
  webs: z.array(z.strictObject({ pos: pointSchema, until: at })).min(1).max(64).optional(),
  bolts: z.array(boltSchema).min(1).max(64).optional(),
  pulse: z.strictObject({ kind: z.enum(['wave', 'orb', 'flame']), at }).optional(),
  shot: z.strictObject({
    at, origin: z.strictObject({ x: z.number().nonnegative(), y: z.number().nonnegative() }),
    height: z.number(), distance: z.number().nonnegative(), yaw: z.number(), pitch: z.number().min(-1.25).max(1.25),
  }).optional(),
  gripEnabled: z.boolean().optional(),
  air: z.strictObject({
    grip: z.strictObject({
      target: z.strictObject({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative() }),
      resumeUntil: at.optional(), since: at, startFoot: z.number().min(-1.5).max(4.14),
    }).optional(),
    foot: z.number().min(-1.5).max(4.14), speed: z.number().min(-13).max(4.2), at,
    launch: z.number().nullable().optional(), graceUntil: at.optional(), bufferUntil: at.optional(),
  }).optional(),
  position: z.strictObject({ x: z.number().nonnegative(), y: z.number().nonnegative() }).optional(),
  ...schedule, timeMs: at, playerReadyAt: at, resourceTickAt: at, statusTicks: ticks, cooldownTicks: ticks,
  combat: timelineSchema.optional(),
  guard: guardSchema.optional(),
  riposteUntil: at.optional(),
  lastMovedAt: at.optional(),
  frozen: z.array(frozen), publicEvents: z.array(GameEventSchema), paused: z.literal(true),
  queued: z.strictObject({ intent, floor: at, origin: z.strictObject({ x: at, y: at }) }).optional(),
  pendingAction: pending.optional(), lastMeleeOutcome: outcome.optional(), lastRangedOutcome: outcome.optional(),
});
const envelope = z.strictObject({
  mode: z.literal('adventure'), schema: z.literal(1), rules: clockRules,
  game: z.string(), clock: snapshot, yaw: z.number().finite(), pitch: z.number().min(-1.25).max(1.25),
});

/** 기본 근접 밀침보다 긴 이동은 실제로 사용한 기술의 거리 이내여야 한다. */
function skillPush(game: GameState, content: ContentPack, index: number, distance: number) {
  for (let i = index - 1; i >= 0; i--) {
    const event = game.eventLog[i];
    if (event?.type === 'skill_used' && event.actorId === game.player.id) {
      return content.skills.get(event.skillId)?.effects.some(e => e.type === 'knockback' && e.distance >= distance);
    }
  }
  return false;
}

/**
 * 밀침은 점유 칸만 바꾼다. 도약·돌진은 일반 이동 사건을 남기지 않으며 회복이 끝나면 방향도 사라진다.
 * 같은 적의 마지막 밀침부터 거슬러 올라가 원래 한 걸음의 도착 칸을 찾는다. 이후 보행이 있으면 이전 밀침은 무효다.
 */
function pushedStep(game: GameState, map: DungeonMap, actor: Actor, from: Coord, content: ContentPack) {
  let end = actor.pos;
  for (let i = game.eventLog.length - 1; i >= 0; i--) {
    const event = game.eventLog[i];
    if (event?.type === 'moved' && event.actorId === actor.id) return false;
    if (event?.type !== 'knocked_back' || event.targetId !== actor.id) continue;
    if (!sameCoord(end, event.to)) return false;
    const dx = end.x - event.from.x, dy = end.y - event.from.y;
    const distance = chebyshevDistance(end, event.from);
    if (distance === 0 || dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) return false;
    if (distance > 1 && !skillPush(game, content, i, distance)) return false;
    for (let step = 0; step <= distance; step++) {
      const tile = map.tiles[end.y - Math.sign(dy) * step]?.[end.x - Math.sign(dx) * step];
      if (!tile || tile === 'wall') return false;
    }
    end = event.from;
    if (chebyshevDistance(from, end) === 1) return true;
  }
  return false;
}

/** 활성 층은 현재 시각, 동결 층은 떠난 시각을 기준으로 개체와 예약·목격의 일관성을 검사한다. */
function validFloor(game: GameState, content: ContentPack, rules: number, depth: number, time: number, clock: z.infer<typeof frozen> | z.infer<typeof snapshot>) {
  const floor = game.floors[depth - 1];
  if (!floor) return false;
  const fire = clock.flames;
  if (fire && (fire.at < time || fire.at > time + 500 || !roomToFly(floor.map, fire.from, fire.from))) return false;
  const actors = new Set(floor.enemies.filter(
    /** 시간표가 필요한 생존 적만 남긴다. */
    e => e.hp > 0).map(
    /** 층의 적과 두 종류의 시계를 대조할 개체 ID를 모은다. */
    e => e.id));
  for (const entries of [clock.enemies, clock.enemyTimers]) {
    if (entries.length !== actors.size || new Set(entries.map(
      /** 예약 행의 ID가 중복됐는지 집합 크기로 확인한다. */
      e => e.id)).size !== actors.size ||
      entries.some(/** 층에 없는 개체의 예약을 거부한다. */ e => !actors.has(e.id))) return false;
  }
  for (const entry of clock.enemies) {
    const member = floor.enemies.find(/** 행동 기록의 병종과 수호자 자격을 개체 정의와 대조한다. */ actor => actor.id === entry.id);
    if (entry.staggerAt !== undefined && (entry.staggerAt > time ||
      time - entry.staggerAt < staggerMs && (entry.phase !== 'ready' || entry.at !== entry.staggerAt + staggerMs))) return false;
    if (entry.feud && ('leftAt' in clock || entry.feud.target === entry.id || !actors.has(entry.feud.target) ||
      entry.feud.until <= time || entry.feud.until > time + retaliationMs)) return false;
    const w = entry.wyvern;
    if (member?.form === 'wyvern') {
      if (entry.phase !== 'ready' || entry.from || entry.recoveryYaw !== undefined || entry.staggerAt !== undefined ||
        w && entry.at > time + span[w.phase]) return false;
      if (w && 'to' in w) {
        const p = w.phase === 'rise' ? w.from : cell(glideAt(w, 1 - (entry.at - time) / span.glide));
        if (!sameCoord(p, member.pos) || Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y) > 5.7 ||
          !roomToFly(floor.map, w.from, w.to)) return false;
      } else if (!roomToFly(floor.map, member.pos, member.pos)) return false;
    } else if (w) return false;
    const wing = member && wingOf(member);
    const draw = entry.windup?.draw;
    if (draw && (!entry.windup || member?.form !== 'duelist' || entry.from || entry.windup.reprisal ||
      entry.windup.slope !== undefined || entry.at > time + (draw.step ? motionMs : forms.duelist.windup) ||
      !validDraw(floor.map, member.pos, draw, entry.windup.yaw))) return false;
    if (member?.form === 'duelist' && entry.windup && !entry.windup.reprisal && !draw) return false;
    if (entry.windup?.second && (wing?.attack !== 'pair' || entry.windup.mark || entry.windup.duration !== 680)) return false;
    if (entry.windup?.rush && (member?.form !== 'beetle' || entry.windup.mark || entry.windup.web ||
      entry.windup.rush < 3 && (!entry.from || entry.at > time + 160))) return false;
    if (entry.windup?.web && (member?.form !== 'weaver' || !entry.windup.mark)) return false;
    if (entry.recoveryYaw !== undefined && (!member?.form || entry.phase !== 'ready' ||
      entry.at > time + forms[member.form].recovery)) return false;
    const archer = member?.form === 'longbow';
    if (entry.drawingBow && (!archer || entry.phase !== 'ready' || entry.windup || entry.from ||
      entry.recoveryYaw !== undefined || entry.at > time + longbow.aim)) return false;
    if (archer && entry.windup && !entry.windup.reprisal &&
      (!entry.windup.ranged || entry.windup.slope === undefined || Math.abs(entry.windup.yaw) > Math.PI ||
        entry.at > time + forms.longbow.windup || entry.from)) return false;
    const mage = member?.form === 'mage';
    if (mage && (entry.windup && !entry.windup.barrage && !entry.windup.reprisal ||
      (entry.windup?.barrage || entry.barrageRecovery) && (entry.from || entry.recoveryYaw !== undefined))) return false;
    if (member?.form && entry.windup && !entry.windup.barrage &&
      (entry.windup.ranged && !archer || !entry.windup.second && entry.windup.duration !== forms[member.form].windup)) return false;
    const unit = member?.company;
    const guardian = member?.stature === 'shrine' || member?.stature === 'heart';
    const aim = entry.windup;
    if (entry.lastPattern && (mage ? entry.lastPattern !== 'salvo' : member?.stature !== 'heart' || entry.lastPattern === 'salvo')) return false;
    if (aim?.barrage && !mage && member?.stature !== 'heart') return false;
    if (entry.barrageRecovery && (!entry.lastPattern || entry.phase !== 'ready' || entry.lastStrike ||
      entry.at > time + patterns[entry.lastPattern].recovery)) return false;
    if (aim?.barrage && (aim.barrage.pattern !== (mage ? 'salvo' : nextPattern(entry.lastPattern)) ||
      !aim.ranged || aim.mark || aim.strike || aim.reprisal || aim.rush || aim.web ||
      aim.second || aim.slope !== undefined || Math.abs(aim.yaw) > Math.PI ||
      aim.duration !== patterns[aim.barrage.pattern][aim.barrage.stage] || entry.at > time + aim.duration)) return false;
    if (aim?.reprisal && (!entry.feud || entry.at >= entry.feud.until || aim.ranged || aim.mark || aim.strike ||
      aim.web || aim.second || aim.rush || aim.slope !== undefined ||
      !member || aim.duration !== revengeDuration(member) || entry.at > time + aim.duration)) return false;
    if ((entry.lastStrike || entry.windup?.strike) && !guardian ||
      entry.windup?.strike && Boolean(entry.windup.mark) !== (entry.windup.strike !== 'sweep')) return false;
    if (aim?.duration && !aim.reprisal && !unit && !guardian && !member?.form &&
      (!campaignCombat(game.scenarioId, rules) || !member ||
        aim.duration !== attackDelay(member, aim.ranged, content) || entry.at > time + aim.duration)) return false;
    if (entry.rallyAt !== undefined && (entry.rallyAt > time || unit?.rank !== 'captain') ||
      entry.commander && (!unit || !floor.enemies.some(
        /** 지휘관으로 기록한 개체가 같은 부대의 대장인지 확인한다. */
        e => e.id === entry.commander &&
          e.company?.rank === 'captain' && e.company.band === unit.band)) ||
      entry.shaken && (!unit || entry.phase !== 'ready') ||
      entry.windup?.mark && (!guardian && !entry.windup.web && wing?.attack !== 'dive' && wing?.attack !== 'pair' && unit?.rank !== 'hex' ||
        !floor.map.tiles[Math.round(entry.windup.mark.y)]?.[Math.round(entry.windup.mark.x)])) return false;
    if (entry.support && (!entry.commander || entry.windup || unit?.rank === 'captain' ||
      entry.support.until > time + 2400 || floor.map.tiles[entry.support.pos.y]?.[entry.support.pos.x] !== 'floor')) return false;
    if (entry.notice && entry.notice.at > time || entry.sound && entry.sighting) return false;
    if (entry.sighting?.lostAt !== undefined && (entry.sighting.impact || entry.sighting.lostAt < entry.sighting.at ||
      entry.sighting.lostAt > time)) return false;
    for (const clue of [entry.sighting, entry.sound, entry.notice?.pos && { at: entry.notice.at, pos: entry.notice.pos }]) {
      if (!clue) continue;
      const { pos, at } = clue;
      const tile = floor.map.tiles[pos.y]?.[pos.x];
      if (at > time || !tile || tile === 'wall') return false;
    }
    if (!entry.from) continue;
    const tile = floor.map.tiles[entry.from.y]?.[entry.from.x];
    if (!member || !tile || tile === 'wall' ||
      chebyshevDistance(entry.from, member.pos) !== 1 && !pushedStep(game, floor.map, member, entry.from, content)) return false;
  }
  return (clock.respawnTickAt === undefined || clock.respawnTickAt >= time) &&
    clock.enemies.every(
      /** 다음 적 행동이 이미 지난 시점에 예약되면 복원을 막는다. */
      e => e.at >= time) && clock.enemyTimers.every(
      /** 적마다 재생·예고·면역과 상태·기술 일정이 유효한지 확인한다. */
      t =>
        [t.regenAt, t.telegraphAt, t.queenRegenAt, t.stunImmunityAt].every(
          /** 예약이 없는 효과는 허용하되 과거의 예약은 거부한다. */
          n => n === undefined || n >= time) &&
        [...t.statusTicks, ...t.cooldownTicks].every(
          /** 상태 피해와 대기 시간의 다음 틱이 기준 시각보다 이르지 않아야 한다. */
          tick => tick.at >= time));
}

// 그래프의 시계는 방문 순서로 동결된다. 노드의 설계 깊이는 여러 지역에서 같을 수 있다.
/** 선형 층 순서 또는 그래프 방문 순서와 봉인 획득 근거를 검증한다. */
function validLayout(game: GameState, graph: ScenarioDefinition['graph']) {
  if (!graph) return game.floors.length === game.totalFloors &&
    game.floors.every(
      /** 선형 던전에는 노드 ID가 없고 층 번호가 1부터 연속이어야 한다. */
      (floor, index) => floor.depth === index + 1 && !floor.nodeId);
  const seals = game.collectedSeals;
  return seals !== undefined && new Set(seals).size === seals.length &&
    seals.every(
      /** 저장한 봉인마다 실제 획득할 수 있었던 지점을 요구한다. */
      id => game.floors.some(
      /** 해당 봉인을 주며 보스가 남아 있지 않은 층을 찾는다. */
      floor => floor.grantsSealId === id && !floor.enemies.some(
      /** 살아 있는 보스가 있으면 그 층은 봉인 획득의 근거가 될 수 없다. */
      e => e.isBoss && e.hp > 0))) &&
    game.floors[0]?.nodeId === graph.startNodeId &&
    game.floors.length === game.visitedNodeIds?.length &&
    new Set(game.visitedNodeIds).size === game.floors.length &&
    game.floors.every(
      /** 저장된 층의 순서를 방문 ID 목록과 대조한다. */
      (floor, index) => floor.nodeId === game.visitedNodeIds?.[index] &&
        graph.nodes.some(
          /** 그래프 정의와 깊이·봉인·거점 여부가 일치하는지 본다. */
          node => node.id === floor.nodeId && node.depthLevel === floor.depth &&
            node.grantsSealId === floor.grantsSealId && Boolean(node.isHub) === Boolean(floor.isHub)));
}

/**
 * 저장 시점에서 정지한다. 입력 장치 상태·자동 행동·벽시계는 복원하지 않는다.
 * @throws 비교 실험은 공식 원정의 규칙과 다르므로 저장할 수 없다.
 */
export function encodeAdventure(state: ExperimentalClockState, yaw = state.gaze?.yaw ?? 0, pitch = state.gaze?.pitch ?? 0) {
  if (state.trial) throw new Error('전투 비교는 정식 원정으로 저장할 수 없습니다.');
  const { game, rules, gaze: _gaze, ...clock } = state;
  return JSON.stringify({ mode: 'adventure', schema: 1, rules, game: serializeSave(game, rules >= 59 || rules >= 30 && fieldCompanies(game.scenarioId, rules)),
    clock: { ...clock, sneakHeld: undefined, primaryHeld: undefined, jumpHeld: undefined, steering: undefined, paused: true }, yaw, pitch });
}

/** 정지한 모험과 시선을 복원한다. 규칙·팩·시계나 전장 상태가 호환되지 않으면 undefined를 반환한다. */
export function decodeAdventure(raw: string, content: ContentPack) {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return undefined; }
  const parsed = envelope.safeParse(value);
  if (!parsed.success) return undefined;
  const { clock, yaw, pitch } = parsed.data;
  const decoded = readStoredGame(parsed.data.game);
  if (!decoded.ok) return undefined;
  if (!compatibleAdventurePack(decoded.state.contentVersion, content.version,
    decoded.state.scenarioId, parsed.data.rules)) return undefined;
  const game = { ...decoded.state, contentVersion: content.version };
  const scenario = content.scenarios.get(game.scenarioId);
  if (scenario?.graph?.clues && game.floors.some(
    /** 방문한 모든 층에서 단서 조우의 선택 이력을 검증한다. */
    floor => floor.encounters.some(
      /** 해결 여부와 저장된 선택이 맞지 않는 조우를 찾는다. */
      entry =>
        entry.resolved ? !content.encounters.get(entry.defId)?.choices.some(
          /** 당시 선택 ID가 조우 정의에 실제로 있는지 확인한다. */
          choice => choice.id === entry.choiceId)
          : entry.choiceId !== undefined))) return undefined;
  const armor = game.player.equippedArmor;
  if ([...game.player.inventory, ...(armor ? [armor] : [])].some(
    /** 부력 속성을 현재 아이템 정의와 대조해 허위 횡단 능력을 거부한다. */
    item =>
      Boolean(item.buoyant) !== Boolean(content.items.get(item.defId)?.buoyant))) return undefined;
  const time = clock.timeMs;
  const companies = parsed.data.rules >= 24 && fieldCompanies(game.scenarioId, parsed.data.rules);
  if (game.floors.some(
    /** 어느 층에든 지원하지 않는 특수 체형이 있는지 검사한다. */
    f => {
      const roost = parsed.data.rules >= 45 && scenario?.graph?.nodes.find(node => node.id === f.nodeId)?.adventureRoost;
      const layer = f === game.floors[game.currentFloor - 1] ? clock : clock.frozen.find(entry => game.floors[entry.depth - 1] === f);
      if (layer?.enemies.some(e => e.lastPattern && e.lastPattern !== 'salvo' ||
        e.windup?.barrage && e.windup.barrage.pattern !== 'salvo') &&
        (!companies || parsed.data.rules < 49 || activeCourse(scenario, f.depth) !== 'heart')) return true;
      if (layer?.flames && !roost || f.enemies.filter(e => e.form === 'wyvern').length > 1) return true;
      const master = companies ? masterAt(activeCourse(scenario, f.depth), parsed.data.rules) : undefined;
      const stationed = f.enemies.filter(e => masters.some(m => m.form === e.form));
      if (stationed.length > 1 || stationed.some(e => !master || e.form !== master.form || e.kind !== master.kind ||
        e.id !== master.kind || e.tier !== 'elite' || e.isBoss)) return true;
      const post = parsed.data.rules >= 44 && patrolAt(scenario, f, companies ? activeCourse(scenario, f.depth) : undefined);
      return f.enemies.some(
        /** 규칙 버전·개체 ID·비행 방식이 특수 체형과 일치해야 한다. */
        e => e.form !== content.enemies.get(e.kind)?.adventureForm ||
          e.form && (Boolean(e.stature) || Boolean(e.flight) || Boolean(e.company) ||
            (e.form === 'wyvern' ? roost !== e.kind :
            e.form !== master?.form && !(post && patrols[post].some(([id]) => id === e.kind)) &&
            (wingOf(e) ? parsed.data.rules < 41 || !companies || content.enemies.get(e.kind)?.wingCourse !== activeCourse(scenario, f.depth) :
              parsed.data.rules < (e.form === 'hound' ? 39 : 40) || e.kind !== scenario?.adventureIntro || f.depth !== 1))) ||
          e.stature && (parsed.data.rules < 25 || !companies ||
          (e.stature === 'specter' ? e.id !== 'court-wraith' : e.id !== f.gateBossId) ||
          (e.stature === 'specter' || e.stature === 'gallery' ? e.flight !== 'dive' : Boolean(e.flight))));
    })) return undefined;
  if (game.floors.some(
    /** 주둔 부대가 해당 층 지도에 속하는지 검사한다. */
    f => f.enemies.some(
      /** 부대 규칙이 없거나 주둔지가 바닥이 아니면 거부한다. */
      e => e.company && (!companies ||
        f.map.tiles[e.company.home.y]?.[e.company.home.x] !== 'floor')))) return undefined;
  if (clock.revealedUntil !== undefined && (parsed.data.rules < 29 || clock.revealedUntil > time + recoveryMs.attack)) return undefined;
  const watches = usesWatch(game.scenarioId, parsed.data.rules);
  if ([clock, ...clock.frozen].some(
    /** 현재 시계와 동결 시계에 같은 감시 규칙을 적용한다. */
    f => f.enemies.some(
      /** 감시 규칙에 맞지 않는 방향·노출·목격 소실 조합을 찾는다. */
      e => watches
        ? Boolean(e.notice && (!e.notice.pos || !e.notice.exposure || e.sighting))
        : e.facing !== undefined || e.notice?.pos || e.sighting?.lostAt !== undefined))) return undefined;
  if ((!crossfireEnabled(game.scenarioId, parsed.data.rules) || parsed.data.rules < 48) && clock.enemies.some(e => e.feud)) return undefined;
  if (parsed.data.rules < 29 && [clock, ...clock.frozen].some(
    /** 구 규칙에서 비활성 층에 남은 잠행 기록까지 검사한다. */
    f => f.enemies.some(
    /** 도입 전의 소리·주의 기록은 허용하지 않는다. */
    e => e.sound || e.notice))) return undefined;
  if (parsed.data.rules < 27 && [clock, ...clock.frozen].some(
    /** 지원 명령 도입 이전 저장의 모든 층을 대조한다. */
    f => f.enemies.some(
    /** 적에게 당시 불가능했던 지원 일정이 있는지 찾는다. */
    e => e.support))) return undefined;
  if (parsed.data.rules < 40 && (clock.webs || clock.pendingAction?.kind === 'move' && clock.pendingAction.slowed)) return undefined;
  if (clock.webs?.some(w => {
    const tile = game.floors[game.currentFloor - 1]?.map.tiles[Math.round(w.pos.y)]?.[Math.round(w.pos.x)];
    return !tile || tile === 'wall' || w.until <= time || w.until > time + silk.duration;
  })) return undefined;
  if (clock.bolts?.some(/** 화살의 현재 위치와 다음 이동 예약이 한 보폭 안에 유효한지 검사한다. */ b => {
    const floor = game.floors[game.currentFloor - 1];
    const tile = floor?.map.tiles[Math.round(b.pos.y)]?.[Math.round(b.pos.x)];
    const course = activeCourse(scenario, game.currentFloor);
    const master = masterAt(course, parsed.data.rules);
    if (Boolean(b.longbow) !== (master?.form === 'longbow' && b.owner === master.kind) ||
      b.longbow && (b.pattern || b.power !== longbow.power || Math.abs(b.yaw) > Math.PI)) return true;
    if (b.pattern && (b.power !== patterns[b.pattern].power || b.slope !== 0)) return true;
    if ((b.pattern === 'salvo') !== (master?.form === 'mage' && b.owner === master.kind)) return true;
    if (b.pattern && b.pattern !== 'salvo' && (parsed.data.rules < 49 || course !== 'heart' ||
      floor?.gateBossId && b.owner !== floor.gateBossId)) return true;
    return !companies && !campaignCombat(game.scenarioId, parsed.data.rules) || !tile || tile === 'wall' || b.at <= time || b.at > time + motionMs;
  })) return undefined;
  if (parsed.data.rules < 54 && (clock.publicEvents.some(e => e.type === 'barrier_blocked') ||
    clock.lastRangedOutcome?.outcome === 'blocked' || clock.lastMeleeOutcome?.outcome === 'blocked' ||
    clock.combat?.some(row => row.attack?.outcome === 'blocked'))) return undefined;
  if (clock.combat?.some(
    /** 전투 구간이 시간 순으로 정렬되고 공개 사건 범위 안에서 겹치지 않는지 확인한다. */
    (row, i, rows) => row.at > time || row.at < (rows[i - 1]?.at ?? 0) ||
      row.from < (rows[i - 1]?.to ?? 0) || row.to < row.from || row.to > clock.publicEvents.length ||
      (row.attack && row.attack.start > row.at) || row.ticks?.some(
        /** 틱이 같은 구간의 상태 피해 사건을 가리키고 구간 시각까지 시작했는지 확인한다. */
        t => t.event < row.from || t.event >= row.to ||
        clock.publicEvents[t.event]?.type !== 'status_ticked' || t.start > row.at))) return undefined;
  if (scenario?.adventureCourse === 'pulse' && time < (parsed.data.rules >= 21 ? launch.flame : launch.orb) && !clock.pulse) return undefined;
  if (clock.pulse) {
    if (clock.pulse.kind === 'flame' && (parsed.data.rules < 21 || time < launch.orb)) return undefined;
    const start = launch[clock.pulse.kind];
    if (scenario?.adventureCourse !== 'pulse' || clock.pulse.at < start || clock.pulse.at > start + 2000 ||
      clock.pulse.at % motionMs || clock.pulse.at <= time || clock.pulse.at > Math.max(start, time + motionMs)) return undefined;
  }
  if (clock.shot && (parsed.data.rules < 19 || clock.shot.at > time)) return undefined;
  if (clock.distantHitAt !== undefined && (parsed.data.rules < 17 || clock.distantHitAt > time)) return undefined;
  if (clock.lootIds) {
    const here = game.floors[game.currentFloor - 1]?.groundItems.filter(
      /** 가방 교환을 복원할 때 실제 발밑에 있는 물품을 추린다. */
      entry => sameCoord(entry.pos, game.player.pos));
    if (parsed.data.rules < 10 || game.unlimitedInventory || game.player.inventory.length !== MAX_INVENTORY_SIZE ||
      game.pendingBossReward || clock.queued || new Set(clock.lootIds).size !== clock.lootIds.length ||
      clock.lootIds.some(
        /** 저장한 교환 후보 중 사라진 개체가 있으면 거부한다. */
        id => !here?.some(
          /** 이름이나 종류 대신 동일한 개체 ID로 교환 후보를 찾는다. */
          entry => entry.item.id === id))) return undefined;
  }
  if (!scenario || !supportsMode(scenario, 'adventure') || game.status !== 'playing' ||
    game.rng.seed !== game.seed || game.rng.state < 0 || game.rng.state > 0xffffffff ||
    game.floors.some(
      /** 방문한 층마다 콘텐츠에 없는 적이 섞였는지 검사한다. */
      floor => floor.enemies.some(
        /** 적 종류가 현재 팩에 정의되어 있어야 한다. */
        enemy => !content.enemies.has(enemy.kind))) ||
    game.maxFloorReached < game.currentFloor || game.maxFloorReached > game.totalFloors ||
    !heroFor(content, game.scenarioId, game.classId) || game.totalFloors !== scenario.totalFloors || !validLayout(game, scenario.graph) ||
    !game.visible[game.player.pos.y]?.[game.player.pos.x] || clock.resourceTickAt < time ||
    [...clock.statusTicks, ...clock.cooldownTicks].some(
      /** 플레이어 상태·대기 시간의 과거 틱은 다시 실행하지 않는다. */
      t => t.at < time) ||
    clock.queued && clock.queued.floor !== game.currentFloor ||
    clock.pendingAction && (clock.pendingAction.impactAt < time || clock.pendingAction.impactAt > clock.playerReadyAt) ||
    !validFloor(game, content, parsed.data.rules, game.currentFloor, time, clock) ||
    new Set(clock.frozen.map(/** 동결한 층 번호가 중복되지 않는지 확인한다. */ f => f.depth)).size !== clock.frozen.length ||
    clock.frozen.some(
      /** 현재 층의 중복 동결이나 미래에 떠난 기록을 거부하고 떠난 시점의 상태를 검사한다. */
      f => f.depth === game.currentFloor || f.leftAt > time || !validFloor(game, content, parsed.data.rules, f.depth, f.leftAt, f))) return undefined;
  if ([clock, ...clock.frozen].some(
    /** 모든 층의 추적·이동 기록이 저장 당시 규칙에서 가능한지 확인한다. */
    layer => layer.enemies.some(
      /** 목격·점유 이전 칸·공격 준비 기록의 도입 버전과 행동 단계를 대조한다. */
      entry =>
        entry.staggerAt !== undefined && parsed.data.rules < 43 || entry.sighting?.impact && parsed.data.rules < 17 || entry.sighting && parsed.data.rules < 7 || entry.from && parsed.data.rules < (entry.phase === 'impact' ? 8 : 6) ||
        entry.windup !== undefined && (parsed.data.rules < 4 || entry.phase !== 'impact')))) return undefined;
  if (parsed.data.rules < 3 && (clock.queued?.intent.kind === 'aim' ||
    clock.pendingAction?.kind === 'ranged' && clock.pendingAction.intent.kind === 'aim')) return undefined;
  const ledge = verticalMovement(scenario, parsed.data.rules);
  const level = groundHeight(game.floors[game.currentFloor - 1]?.map.ground, clock.position ?? game.player.pos);
  const grip = clock.air?.grip;
  if (clock.gripEnabled && !ledge || grip && (parsed.data.rules < 57 && !clock.gripEnabled || !clock.position ||
    grip.since > time || grip.resumeUntil !== undefined && grip.resumeUntil > time + 100 || time - grip.since >= climbMs || !reachableLip(game, clock.position, grip) ||
    clock.pendingAction || clock.queued || clock.air?.speed !== 0)) return undefined;
  if (clock.air && scenario.adventureCourse === 'ledge' && (clock.air.foot > 1.64 || clock.air.speed < -7)) return undefined;
  if (clock.air && (!ledge || !clock.position || clock.air.at <= time || clock.air.at > time + motionMs ||
    clock.air.foot < level || clock.air.foot === level && clock.air.speed <= 0 ||
    clock.air.speed > 0 && clock.air.launch === undefined ||
    clock.air.graceUntil !== undefined && (clock.air.graceUntil > time + 100 || clock.air.launch !== undefined) ||
    clock.air.bufferUntil !== undefined && clock.air.bufferUntil > time + 100 || clock.lootIds)) return undefined;
  if (clock.position && (parsed.data.rules < 3 || !sameCoord(cell(clock.position), game.player.pos) ||
    !fits(game, clock.position, ledge ? clock.air?.foot ?? level : undefined, parsed.data.rules))) return undefined;
  if (clock.trail?.some(/** 방문한 층의 탐색된 비벽 칸만 이동 흔적으로 복원한다. */ ({ depth, x, y }) => {
    const floor = game.floors[depth - 1];
    return !floor?.explored[y]?.[x] || floor.map.tiles[y]?.[x] === 'wall';
  })) return undefined;
  if (!clock.loadout && parsed.data.rules >= 28 || clock.queued?.intent.kind === 'potion') return undefined;
  const loadout = clock.loadout ?? initialLoadout(game);
  if (!validLoadout(loadout, game, content)) return undefined;
  const state: ExperimentalClockState = {
    ...(parsed.data.rules >= 15 && { gaze: { yaw, pitch } }),
    ...clock, loadout, rules: parsed.data.rules, game, pendingAction: clock.pendingAction, queued: clock.queued, respawnTickAt: clock.respawnTickAt,
    lastMeleeOutcome: clock.lastMeleeOutcome, lastRangedOutcome: clock.lastRangedOutcome,
  };
  // 손상된 참조를 정상 물품으로 바꾸지 않도록 원본의 모든 연결을 검사한 뒤에만 이관한다.
  // 명시적으로 이전 입력을 재생하다 정지한 경우에만 이후의 물품 명령도 같은 ID를 가리켜야 한다.
  if (game.replayDepthItems) return parsed.data.rules < 38 && scenario.graph ? { state, yaw, pitch } : undefined;
  const distinct = separateGraphItems(game);
  if (distinct === game) return { state, yaw, pitch };
  const index = game.currentFloor - 1;
  const lootIds = clock.lootIds?.map(/** 같은 바닥 항목이 유지된 순번으로 교환 대상을 다시 연결한다. */ id => {
    const position = game.floors[index]?.groundItems.findIndex(
      /** 다른 위치에서 같은 번호로 발견된 물건과 구별한다. */
      entry => entry.item.id === id && sameCoord(entry.pos, game.player.pos));
    return distinct.floors[index]?.groundItems[position ?? -1]?.item.id ?? id;
  });
  const belt = restoreBelt(loadout.belt, game.player.inventory, distinct.player.inventory);
  return { state: { ...state, game: distinct, lootIds, loadout: { ...loadout, belt } }, yaw, pitch };
}
