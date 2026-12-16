import { bearing, directional, guardYaw, investigate, profile, sampleMs, watch } from './sentry.ts';
import { attackSound, makeSound, perceive, reaction, searchMs, sneaking, sneakScale, type Awareness, type Sighting } from './awareness.ts';
import { assign, basicSpell, beltView, initialLoadout, syncLoadout, type Assignment, type Loadout } from './loadout.ts';
import { currentClockRules, type ClockRules } from './clockRules.ts';
import { fracture, giant, guardianAim, guardianContact, strikes, type Strike } from './guardian.ts';
import { circle, flyThrough, landingSite, liftOf } from './soar.ts';
import { formationGoal, officer, orderPhase, rally, releaseOrders } from './orders.ts';
import { advanceBolts, applyVolleyHit, launchBolt, visibleBolts, volley, type Bolt } from './volley.ts';
import { recordCombat, type CombatEntry } from './combatTimeline.ts';
import { openSanctum } from './heart.ts';
import { activeCourse, arriveRoute, fieldCompanies, hallTransition, isRoute, onward, startRoute } from './stroll.ts';
import { enterStreet, lowerBridge } from './streets.ts';
import { pulseView, tickPulse, type Pulse } from './pulse.ts';
import { courtLandmarks, enterCourt, ringBell } from './court.ts';
import { holdMs, mantle } from './mantle.ts';
import { drift, jumpInput, type Air } from './jump.ts';
import { enterLedge } from './ledge.ts';
import { lowerStairs } from './rooms.ts';
import { campaignMap, journal, routeGraph } from './journal.ts';
import { supportsMode } from './scenarioAccess.ts';
import { startVillage } from './village.ts';
import { enterExpedition } from './expedition.ts';
import { collectOnEntry, primaryAttack, upgrade } from './clockLoot.ts';
import { previewSkill } from './skillPreview.ts';
import { exposed, eyeHeight, groundHeight } from '../engine/elevation.ts';
import { visibleSamples, sightLane } from './distantBodies.ts';
import { enemyScale, projectilePath } from './projectile.ts';
import { arcs, clearPath, contacts, inBlast, type Direct } from './direct.ts';
import { bodyRadius, cell, crossCell, follow, motionMs, separation, stride, waypoint } from './motion.ts';
import type { ContentPack } from '../content/schema.ts';
import { projectObservation } from './session.ts';
import { publicExperimentalEvents } from './experimentalObservation.ts';
import { queenRegeneration } from '../engine/enemyTurn.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import { directionBetween, findPath } from '../engine/pathfinding.ts';
import { isActorStunned, regenerateTurnResources, tickActorStatusesDetailed, tickSelectedCooldowns } from '../engine/tactics.ts';
import {
  applyAttackEffects, applyPlayerAction,
  createEnemyTurnState,
  getCurrentFloorState,
  MAX_INVENTORY_SIZE,
  maybeRespawnMinions,
  runSingleEnemyTurn,
  settleEnemyConsequences,
  tickSingleEnemy,
} from '../engine/step.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Coord, type Direction, type GameAction, type GameState, type ItemInstance, type GameEvent, type RejectionReason } from '../engine/types.ts';

const ENEMY_READY_MS = 600;
const ENEMY_WINDUP_MS = 200;
const ENEMY_RECOVERY_MS = 400;
// 규칙 6~7은 회복 전반에만 이동한다.
const LEGACY_STRIDE_MS = 200;
const MOVE_IMPACT_MS = 100;
const MOVE_RECOVERY_MS = 200;
/** 연속 이동 효과 사이의 논리 시간(ms). 표시 계층도 같은 주기를 사용한다. */
export const stepMs = { player: MOVE_IMPACT_MS + MOVE_RECOVERY_MS, enemy: ENEMY_WINDUP_MS + ENEMY_RECOVERY_MS } as const;
const meleeTimes = {
  sword: { windup: 200, total: 600 },
  dagger: { windup: 130, total: 400 },
  heavy: { windup: 360, total: 900 },
};

function meleeStyle(weapon: ItemInstance | null, content: ContentPack) {
  return (weapon && content.items.get(weapon.defId)?.meleeStyle) ??
    (weapon?.weaponType === 'dagger' ? 'dagger' : 'sword');
}

/** 기본 근접 공격 시작 기준 시간(ms)과 부채꼴 반각(rad). 장착 전후에 같은 판정표를 쓴다. */
function meleeProfile(style: keyof typeof meleeTimes) {
  const { windup, total } = meleeTimes[style];
  return { style, ...arcs[style], impactMs: windup, cycleMs: total };
}

const PLAYER_TICK_MS = 600;

type Windup = { readonly strike?: Strike | undefined; readonly mark?: Coord | undefined; readonly duration?: number | undefined; readonly slope?: number | undefined; readonly yaw: number; readonly ranged: boolean };
type EnemySchedule = Awareness & {
  readonly lastStrike?: Strike | undefined;
  readonly rallyAt?: number | undefined;
  readonly support?: { readonly pos: Coord; readonly until: number } | undefined;
  readonly commander?: string | undefined;
  readonly shaken?: boolean | undefined;
  readonly from?: GameState['player']['pos'] | undefined;
  readonly windup?: Windup | null | undefined;
  readonly id: string;
  readonly phase: 'ready' | 'impact';
  readonly at: number;
};
type Portal = Extract<GameAction, { type: 'travel_portal' }>;
type Travel = 'ascend' | 'descend' | 'pickup' | 'use_exit';
export type CastIntent =
  | { readonly kind: 'cast'; readonly skillId: string; readonly target: GameState['player']['pos'] }
  | { readonly kind: 'self'; readonly skillId: string };
export type RangedIntent =
  | { readonly kind: 'shoot'; readonly targetId: string }
  | { readonly kind: 'skill'; readonly targetId: string; readonly skillId: string };
export type FieldAction =
  | Extract<GameAction, { type: 'use_item' | 'equip_item' | 'drop_item' | 'rest_turn' }>
  | { readonly type: 'interact'; readonly choiceId: string };
type FreeAction = Extract<GameAction, { type:
  | 'buy_item' | 'sell_item' | 'learn_skill' | 'equip_skill'
  | 'salvage_item' | 'craft_forge_item' | 'claim_boss_reward_shards'
}>;
export type Management = FreeAction | Assignment;
export type ClockIntent =
  | { readonly kind: 'potion'; readonly slot: number }
  | { readonly kind: 'field'; readonly action: FieldAction }
  | Direct
  | RangedIntent
  | CastIntent
  | { readonly kind: Travel }
  | { readonly kind: 'portal'; readonly action: Portal }
  | { readonly kind: 'move'; readonly dir: Direction }
  | { readonly kind: 'melee'; readonly targetId: string };
type PendingAction =
  | { readonly kind: 'field'; readonly action: FieldAction; readonly impactAt: number }
  | { readonly kind: 'ranged'; readonly intent: RangedIntent | CastIntent | Direct; readonly start: number; readonly impactAt: number }
  | { readonly kind: 'travel'; readonly action: Travel | Portal; readonly impactAt: number }
  | { readonly kind: 'move'; readonly dir: Direction; readonly impactAt: number }
  | { readonly kind: 'melee'; readonly targetId: string; readonly impactAt: number };
type AttackOutcome = { readonly outcome: 'resolved' | 'hit' | 'miss' | 'interrupted'; readonly timeMs: number };
type MoveRejection = RejectionReason | 'unavailable' | 'busy' | 'blocked' | 'unsupported';
type PlayerTimer = { readonly id: string; readonly at: number };
type EnemyTimer = { readonly id: string; readonly regenAt: number | undefined; readonly telegraphAt: number | undefined; readonly queenRegenAt: number | undefined; readonly stunImmunityAt: number | undefined; readonly statusTicks: readonly PlayerTimer[]; readonly cooldownTicks: readonly PlayerTimer[] };
type TimeRejection = 'invalid_time' | 'time_budget';

/** 실험 전용 권위 상태. 플레이어 관찰에는 적 일정이 포함되지 않는다. */
export interface ExperimentalClockState {
  readonly loadout: Loadout;
  readonly rules: ClockRules;
  /** 규칙 15부터 이동과 독립적인 절대 시선각(라디안). 북쪽과 수평이 0이다. */
  readonly gaze?: { readonly yaw: number; readonly pitch: number } | undefined;
  /** 플레이어가 확인한 원거리 명중 시각. 숨은 적의 생존·위치로 갱신하지 않는다. */
  readonly distantHitAt?: number | undefined;
  readonly lootIds?: readonly string[] | undefined;
  readonly position?: GameState['player']['pos'] | undefined;
  /** 실제로 점유한 칸만 층별로 기억한다. 구 저장은 현재 칸부터 시작한다. */
  readonly trail?: readonly { depth: number; x: number; y: number }[] | undefined;
  readonly air?: Air | undefined;
  readonly gripEnabled?: boolean | undefined;
  readonly bolts?: readonly Bolt[] | undefined;
  readonly pulse?: Pulse | undefined;
  readonly primaryHeld?: boolean | undefined;
  /** 마지막 즉발 사격의 공개 궤적. 회복 중 시선과 별개로 연출한다. */
  readonly shot?: { at: number; origin: Coord; height: number; yaw: number; pitch: number; distance: number } | undefined;
  readonly jumpHeld?: boolean | undefined;
  /** 수동 저속 이동 입력은 정지·저장 때 지운다. 공격과 착지로 은폐가 풀리는 기한(ms)은 보존한다. */
  readonly sneakHeld?: true | undefined;
  readonly revealedUntil?: number | undefined;
  readonly steering?: { readonly yaw: number; readonly at: number } | undefined;
  readonly frozen: readonly FrozenFloor[];
  readonly game: GameState;
  readonly combat?: readonly CombatEntry[] | undefined;
  readonly publicEvents: readonly GameEvent[];
  readonly timeMs: number;
  readonly paused: boolean;
  readonly playerReadyAt: number;
  readonly resourceTickAt: number;
  readonly respawnTickAt: number | undefined;
  readonly statusTicks: readonly PlayerTimer[];
  readonly cooldownTicks: readonly PlayerTimer[];
  readonly queued: { readonly intent: ClockIntent; readonly floor: number; readonly origin: GameState['player']['pos'] } | undefined;
  readonly pendingAction: PendingAction | undefined;
  readonly lastRangedOutcome: AttackOutcome | undefined;
  readonly lastMeleeOutcome: AttackOutcome | undefined;
  readonly enemies: readonly EnemySchedule[];
  readonly enemyTimers: readonly EnemyTimer[];
}

/** 정지와 보상 선택 중에는 시선으로 새로운 정보를 얻지 못한다. */
export function turnView(state: ExperimentalClockState, yaw: number, pitch: number): ExperimentalClockState {
  if (state.rules < 15 || state.paused || state.game.pendingBossReward || state.game.status !== 'playing' ||
    !Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(pitch) > 1.25) return state;
  return { ...state, gaze: { yaw, pitch } };
}

function entryGaze(game: GameState, first: boolean) {
  const floor = getCurrentFloorState(game);
  const ranged = game.classId === 'ranger' || game.classId === 'pyromancer';
  const yaw = first ? (floor.map.ground || ranged ? 0 : -Math.PI / 4) : game.player.pos.y > 6 ? 0 : Math.PI;
  // 첫 시선에는 수호자의 윤곽만 담는다. 이름과 단계는 실제로 관찰할 때 공개한다.
  const keeper = floor.gateBossId && floor.enemies.find(e => e.id === floor.gateBossId)?.stature;
  const pitch = keeper === 'heart' ? .28 : keeper === 'shrine' ? .11 : keeper === 'gallery' ? .41
    : floor.map.ground && floor.isHub ? .09 : -.11;
  return { yaw, pitch };
}

export function createExperimentalClock(game: GameState, rules: ClockRules = currentClockRules): ExperimentalClockState {
  const initial: ExperimentalClockState = {
    loadout: initialLoadout(game),
    game: rules >= 10 ? { ...game, unlimitedInventory: true } : game,
    rules,
    ...(rules >= 15 && { gaze: entryGaze(game, true) }),
    frozen: [],
    publicEvents: publicExperimentalEvents(game, game, game.eventLog),
    timeMs: 0,
    paused: false,
    playerReadyAt: 0,
    resourceTickAt: PLAYER_TICK_MS,
    respawnTickAt: getCurrentFloorState(game).respawnEnabled ? PLAYER_TICK_MS : undefined,
    statusTicks: [...new Set(game.player.statuses.map((status) => status.statusId))]
      .map((id) => ({ id, at: PLAYER_TICK_MS })),
    cooldownTicks: Object.entries(game.player.cooldowns)
      .filter(([, value]) => value > 0)
      .map(([id]) => ({ id, at: PLAYER_TICK_MS })),
    enemyTimers: [],
    queued: undefined,
    pendingAction: undefined,
    lastRangedOutcome: undefined,
    lastMeleeOutcome: undefined,
    enemies: getCurrentFloorState(game).enemies
      .filter((enemy) => enemy.hp > 0)
      .map((enemy) => ({ id: enemy.id, phase: 'ready', at: ENEMY_READY_MS })),
  };
  return syncEnemyTimers(initial, initial);
}

/** 새 런과 입력 재생의 공통 진입점. 저장 복원과 전장 진단에는 배치를 다시 적용하지 않는다. */
export function startAdventure(game: GameState, pack: ContentPack, rules: ClockRules = currentClockRules, gripEnabled = true) {
  if (!supportsMode(pack.scenarios.get(game.scenarioId), 'adventure')) throw new Error('지원하지 않는 모험 시나리오입니다.');
  const course = pack.scenarios.get(game.scenarioId)?.adventureCourse;
  if (isRoute(game.scenarioId)) return { ...createExperimentalClock(startRoute(game, pack, rules), rules), gripEnabled };
  if (course === 'bridge' || course === 'market') {
    return { ...createExperimentalClock(enterStreet(game, pack, course === 'market'), rules), gripEnabled };
  }
  if (course === 'pulse') return { ...createExperimentalClock(enterLedge(game, true), rules),
    pulse: { kind: 'wave' as const, at: 500 } };
  if (course === 'court') return { ...createExperimentalClock(enterCourt(game, pack, rules >= 20, rules >= 22), rules), gripEnabled };
  if (course === 'ledge') return { ...createExperimentalClock(enterLedge(game), rules), gripEnabled };
  return createExperimentalClock(rules >= 13 ? enterExpedition(startVillage(game, pack), pack, rules) : game, rules);
}

type Observation = ReturnType<typeof projectObservation>;

/** 단일 대상만 ID에 묶는다. 광역 지점은 적이 이동해도 따라가면 안 된다. */
function rangedChoices(observation: Observation) {
  const choices: RangedIntent[] = [];
  for (const { action } of observation.legalActions) {
    if (action.type !== 'shoot' && action.type !== 'use_skill') continue;
    const pos = action.target;
    if (!pos) continue;
    const target = observation.visibleEnemies.find(enemy => sameCoord(enemy.pos, pos));
    if (!target) continue;
    if (action.type === 'shoot') choices.push({ kind: 'shoot', targetId: target.id });
    else if (observation.skills.some(sk => sk.id === action.skillId && sk.target !== 'self' && !sk.aoe)) {
      choices.push({ kind: 'skill', skillId: action.skillId, targetId: target.id });
    }
  }
  return choices;
}

function rangedAction(game: GameState, intent: RangedIntent | CastIntent, content: ContentPack) {
  if (intent.kind === 'cast' || intent.kind === 'self') {
    const skill = content.skills.get(intent.skillId);
    if (!skill || !game.player.skills.includes(skill.id)) return undefined;
    if (intent.kind === 'cast') {
      if (!skill.aoe || skill.target === 'self' || !game.visible[intent.target.y]?.[intent.target.x]) return undefined;
    } else if (skill.target !== 'self') return undefined;
    return applyPlayerAction(game, {
      type: 'use_skill', skillId: skill.id, target: intent.kind === 'cast' ? intent.target : undefined,
    }, content, 'normal', 'external');
  }
  const observation = projectObservation(game, content);
  const target = observation.visibleEnemies.find(enemy => enemy.id === intent.targetId);
  if (!target) return undefined;
  if (intent.kind === 'skill' && !observation.skills.some(sk =>
    sk.id === intent.skillId && sk.target !== 'self' && !sk.aoe)) return undefined;
  return applyPlayerAction(game, intent.kind === 'shoot'
    ? { type: 'shoot', target: target.pos }
    : { type: 'use_skill', skillId: intent.skillId, target: target.pos }, content, 'normal', 'external');
}

const bufferMs = 150;

/** 회복 끝에 다음 직접 공격의 공개 후보를 미리 조준할 수 있는 구간이다. */
export function canBufferAttack(state: ExperimentalClockState) {
  const remaining = state.playerReadyAt - state.timeMs;
  return !state.queued && !state.pendingAction && !state.paused && remaining > 0 && remaining <= bufferMs;
}

/** 지도 전체를 투영하지 않고 공개 관찰과 같은 보간 위치만 구한다. */
export function playerCenter(state: ExperimentalClockState) {
  const from = state.position ?? state.game.player.pos;
  const move = state.pendingAction;
  if (state.rules < 6 || move?.kind !== 'move') return from;
  return follow(state.game, from, offsetCoord(state.game.player.pos, move.dir),
    1 - (move.impactAt - state.timeMs) / MOVE_IMPACT_MS);
}

/** 규칙 8은 다음 준비 중에도 직전 추격을 계속하고 효과 시점에 도착한다. */
function enemyProgress(state: ExperimentalClockState, step: EnemySchedule) {
  const elapsed = state.timeMs - step.at;
  if (state.rules < 8) return Math.min(1, (elapsed + ENEMY_RECOVERY_MS) / LEGACY_STRIDE_MS);
  const remaining = step.phase === 'ready' ? ENEMY_WINDUP_MS : 0;
  if (step.windup?.duration) return Math.min(1, 1 + (elapsed + step.windup.duration - ENEMY_WINDUP_MS) / stepMs.enemy);
  return 1 + (elapsed - remaining) / stepMs.enemy;
}

function enemyCenter(state: ExperimentalClockState, actor: GameState['player'], candidate?: EnemySchedule) {
  const step = candidate?.id === actor.id ? candidate : state.enemies.find(e => e.id === actor.id);
  const lift = liftOf(state, actor);
  const pos = step?.from ? follow(state.game, step.from, actor.pos, enemyProgress(state, step), lift) : actor.pos;
  return circle(state, actor, pos, lift);
}

/** 관문 자체가 미탐험이어도 탑 꼭대기까지 열린 경우에만 원경을 공개한다. */
function visibleKeep(state: ExperimentalClockState) {
  const floor = getCurrentFloorState(state.game);
  const { ground, tiles } = floor.map;
  if (!ground) return undefined;
  const gate = floor.portals?.find(portal => portal.landmark === 'keep');
  const from = playerCenter(state);
  if (!gate || !clearPath(tiles, from, gate.pos) || !exposed(ground, from, gate.pos, eyeHeight, 6.5)) return undefined;
  return { ...gate.pos, level: groundHeight(ground, gate.pos) };
}

/** 원경의 순서에 대응하는 내부 식별자는 충돌 적용 시에만 사용한다. */
function distantActors(state: ExperimentalClockState, origin: Coord, known: ReadonlySet<string>) {
  const { gaze } = state;
  const player = state.game.player.pos;
  if (state.rules < 16 || !gaze || !state.game.visible[player.y]?.[player.x]) return [];
  const floor = getCurrentFloorState(state.game);
  return floor.enemies.flatMap(enemy => {
    if (enemy.hp <= 0 || known.has(enemy.id)) return [];
    const pos = enemyCenter(state, enemy);
    const foot = groundHeight(floor.map.ground, pos) + liftOf(state, enemy);
    const outline = { pos, foot, scale: enemyScale(enemy) };
    const samples = visibleSamples(floor.map, origin, gaze, outline, state.air?.foot);
    return samples.length ? [{ id: enemy.id, outline, samples }] : [];
  });
}

function searchDeadline(state: ExperimentalClockState) {
  if (state.rules < 17 || state.distantHitAt === undefined) return undefined;
  const until = state.distantHitAt + searchMs;
  return state.timeMs < until ? until : undefined;
}

/** 현재 공개 관찰만 반환하며 미인지 적과 그 행동 시각을 노출하지 않는다. */
export function observeExperimentalClock(state: ExperimentalClockState, content: ContentPack) {
  const observation = projectObservation(state.game, content);
  const scenario = content.scenarios.get(state.game.scenarioId);
  const course = activeCourse(scenario, state.game.currentFloor);
  const node = scenario?.graph?.nodes.find(entry => entry.id === observation.currentNodeId);
  const routes = scenario?.graph ? routeGraph(state.game) : [];
  const attackKind = primaryAttack(observation.classId).kind;
  const powers = { melee: observation.effectiveMeleePower, ranged: observation.effectiveRangedPower, spell: observation.effectiveSpellPower };
  const conquered = new Set(scenario?.graph?.nodes.flatMap(entry =>
    entry.citadelId && entry.grantsSealId && observation.collectedSeals.includes(entry.grantsSealId) ? [entry.citadelId] : []));
  // 원경이나 지도 기억에만 있는 물건은 이름과 교체 결과, 근접 후보 모두에서 제외한다.
  const visibleLoot = observation.visibleGroundItems.filter(({ pos }) => observation.visible[pos.y]?.[pos.x]);
  const graded = state.rules >= 31 && fieldCompanies(state.game.scenarioId, state.rules);
  const assess = (item: ItemInstance) => graded && state.rules >= 36 && item.rarity === 'rare' &&
    (item.kind === 'weapon' || item.kind === 'armor');
  const previewItems = [
    ...(observation.forgeHere?.offers.flatMap(offer => offer.choices) ?? []),
    ...observation.player.inventory, ...observation.itemsHere,
    ...visibleLoot.flatMap(({ pos, item }) => assess(item) && !sameCoord(pos, observation.player.pos) ? [item] : []),
    ...(observation.shopHere?.stock.map(entry => entry.item) ?? []),
    ...(observation.pendingBossReward?.choices ?? []),
  ];
  const previewIds = new Set(previewItems.map(item => item.id));
  const active = !state.paused && !state.game.pendingBossReward && !state.pendingAction &&
    state.game.status === 'playing' && !isActorStunned(state.game.player, content);
  const canAct = active && state.timeMs >= state.playerReadyAt;
  const canAim = !state.air?.grip && (canAct || active && canBufferAttack(state));
  const origin = playerCenter(state);
  const bolts = visibleBolts(state, origin);
  const keep = visibleKeep(state);
  const eye = eyeHeight + (state.air ? state.air.foot - groundHeight(observation.ground, origin) : 0);
  const seen = observation.visibleEnemies.filter(enemy => {
    const pos = enemyCenter(state, enemy);
    const tile = cell(pos);
    const height = 1.29 * (enemy.stature ? enemyScale(enemy) : 1) + liftOf(state, enemy);
    return observation.visible[tile.y]?.[tile.x] && exposed(observation.ground, origin, pos, eye, height);
  });
  const known = new Set(seen.map(e => e.id));
  const guardian = seen.find(e => e.stature && e.stature !== 'specter');
  const distant = distantActors(state, origin, known);
  const outlines = distant.map(entry => entry.outline);
  const floor = getCurrentFloorState(state.game);
  const sight = outlines.length ? sightLane(floor.map, origin, outlines, state.air?.foot,
    state.rules >= 18 ? distant.flatMap(entry => entry.samples) : []) : [];
  const style = meleeStyle(state.game.player.equippedWeapon, content);
  const meleeTargets = canAim
    ? seen.filter(enemy => {
      if (!observation.ground) return directionBetween(state.game.player.pos, enemy.pos) !== null;
      const pos = enemyCenter(state, enemy);
      const yaw = Math.atan2(pos.x - origin.x, origin.y - pos.y);
      return contacts(observation.tiles, origin, yaw, arcs[style], [{ id: enemy.id, pos, stature: enemy.stature, lift: liftOf(state, enemy) }], observation.ground, state.air?.foot).length;
    }).map(enemy => enemy.id)
    : [];
  const pending = state.pendingAction;
  const weapon = state.game.player.equippedWeapon?.weaponType;
  const directMelee = pending?.kind === 'ranged' && pending.intent.kind === 'aim' && pending.intent.attack === 'melee';
  const attack = pending?.kind === 'melee'
    ? { family: style, targetId: pending.targetId, impactAt: pending.impactAt, start: pending.impactAt - meleeTimes[style].windup }
    : pending?.kind === 'ranged'
      ? { family: pending.intent.kind === 'aim' && pending.intent.attack === 'melee' ? style
          : pending.intent.kind === 'shoot' || weapon === 'bow' ? 'bow' as const : 'spell' as const,
          targetId: 'targetId' in pending.intent ? pending.intent.targetId : undefined,
          aim: pending.intent.kind === 'aim' ? pending.intent : undefined,
          impactAt: pending.impactAt, start: pending.start }
      : undefined;
  return {
    timeMs: state.timeMs,
    paused: state.paused,
    playerReadyAt: state.playerReadyAt,
    queued: state.queued?.intent.kind,
    pendingField: state.pendingAction?.kind === 'field' ? state.pendingAction.action : undefined,
    pendingTravel: state.pendingAction?.kind === 'travel' ? state.pendingAction.action : undefined,
    pendingMove: state.pendingAction?.kind === 'move',
    decisionPending: Boolean(state.game.pendingBossReward || state.lootIds),
    attack,
    ...(state.shot && { shot: state.shot }),
    ...(state.primaryHeld && { primaryHeld: true }),
    ...(state.combat && { combat: state.combat }),
    eventCount: state.publicEvents.length,
    pendingSkill: pending?.kind === 'ranged' && 'skillId' in pending.intent ? pending.intent.skillId : undefined,
    pendingCast: pending?.kind === 'ranged' && (pending.intent.kind === 'cast' || pending.intent.kind === 'self')
      ? pending.intent : undefined,
    pendingRanged: !directMelee && pending?.kind === 'ranged' ? pending.intent.kind === 'aim' ? pending.intent.attack : pending.intent.kind : undefined,
    lastRangedOutcome: state.lastRangedOutcome,
    pendingMelee: directMelee || pending?.kind === 'melee',
    lastMeleeOutcome: state.lastMeleeOutcome,
    meleeTargets,
    observation: {
      version: observation.version,
      rules: state.rules,
      unlimitedInventory: observation.unlimitedInventory,
      lootChoice: observation.itemsHere.find(item => item.id === state.lootIds?.[0]),
      position: origin,
      ...(state.rules >= 29 && { sneaking: sneaking(state), sneakHeld: Boolean(state.sneakHeld) }),
      ...(course === 'mine' || course === 'prison' || course === 'doors' ||
        course === 'shrine' || course === 'gallery' || course === 'fort' || course === 'heart' ? {
        hall: course, switches: floor.encounters.filter(e => e.resolved).length,
      } : {}),
      ...(course === 'bridge' || course === 'market'
        ? { street: course } : {}),
      ...(bolts?.length && { bolts }),
      ...(state.pulse && { pulse: pulseView(state.pulse, origin) }),
      ...(scenario?.adventureCourse && { jumpEnabled: true }),
      ...(course === 'court' && { court: courtLandmarks(floor.map, origin, state.air?.foot) }),
      ...(state.air?.grip && { grip: state.timeMs - state.air.grip.since < holdMs ? 'hanging' as const : 'pulling' as const }),
      ...(state.air && { foot: state.air.foot, verticalSpeed: state.air.speed }),
      ...(keep && { keep }),
      ...(outlines.length && { outlines, sight }),
      ...(state.rules >= 17 && { searchUntil: searchDeadline(state) }),
      ...(state.gaze && { gaze: state.gaze }),
      heading: state.steering?.yaw ?? null,
      bodyRadius,
      scenarioName: observation.scenarioName,
      gateSealed: observation.gateSealed,
      zoneName: observation.zoneName,
      currentNodeId: observation.currentNodeId,
      isHub: observation.isHub,
      isExitNode: Boolean(node?.isExit),
      sealPending: Boolean(node?.grantsSealId && !observation.collectedSeals.includes(node.grantsSealId)),
      visiblePortals: observation.visiblePortals.map(portal => {
        const target = scenario?.graph?.nodes.find(entry => entry.id === portal.targetNodeId);
        const stage = target?.citadelId
          ? state.game.citadelStages?.[target.citadelId] ?? observation.collectedSeals.length + 1 : undefined;
        const landmark = scenario?.graph?.clues?.sites.find(s => s.destination === portal.targetNodeId)?.landmark;
        const bossLocked = portal.requiredBossIds?.some(b => !observation.defeatedBossIds.some(id =>
          id === b || id.endsWith('-boss-' + b)));
        return { ...portal, ...(bossLocked && { bossLocked }), ...(landmark && { landmark }), stage, conquered: Boolean(target?.citadelId && conquered.has(target.citadelId)) };
      }),
      ...(scenario?.graph?.clues && { journal: journal(state.game, scenario.graph.clues), campaign: campaignMap(state.game, scenario.graph, routes) }),
      routes,
      portalHere: observation.portalHere,
      visitedNodeIds: observation.visitedNodeIds,
      collectedSeals: observation.collectedSeals,
      requiredSeals: scenario?.requiredSealsForVictory,
      enhancedFinalChallenge: Boolean(state.game.enhancedFinalChallenge),
      forge: observation.visibleForge?.pos,
      ...(observation.isHub && observation.ground && {
        forgeSpent: getCurrentFloorState(state.game).forge?.remainingUses === 0,
      }),
      forgeHere: observation.forgeHere,
      reforgeShards: observation.reforgeShards,
      relicRequired: observation.relicRequired,
      relicName: observation.relicName,
      classId: observation.classId,
      className: observation.className,
      inventory: observation.player.inventory,
      belt: beltView(state.loadout.belt, state.game.player.inventory, content),
      bindings: state.loadout.bindings,
      basicSpell: basicSpell(state.game.classId),
      combat: { attackKind, power: powers[attackKind], defense: observation.effectiveDefense },
      weapon: observation.player.equippedWeapon,
      armor: observation.player.equippedArmor,
      level: observation.player.level,
      equipmentPreviews: observation.equipmentPreviews.filter(item => previewIds.has(item.itemId)),
      loot: visibleLoot.map(({ item, pos }) => ({
        pos, kind: item.kind, defId: item.defId, weaponType: item.weaponType, armorWeight: item.armorWeight,
        ...(graded && { rarity: item.rarity }), ...(assess(item) && { prize: item }),
      })),
      encounters: observation.visibleEncounters.map(entry => entry.pos),
      shop: observation.visibleShop?.pos,
      gold: observation.gold,
      shopHere: observation.shopHere,
      encounterHere: observation.encounterHere,
      encounterChoicesHere: observation.encounterChoicesHere.map(({ id, label, hpCost, staminaCost, setEnhancedChallenge, grantItemIds }) => ({
        ...(scenario?.graph?.clues && { slots: grantItemIds?.length ?? 0 }),
        id, label, hpCost, staminaCost, unavailable: Boolean(setEnhancedChallenge && node?.gateSealedUntilBossDefeated && !observation.gateSealed),
      })),
      itemsHere: observation.itemsHere,
      relicHere: observation.relicHere,
      skillLock: state.pendingAction || state.queued ? '행동 또는 예약을 먼저 마치세요'
        : searchDeadline(state) ? '원거리 교전 중' : !observation.canSwapSkills ? '적이 보이는 동안 학습·장착 불가' : undefined,
      learnedSkills: observation.learnedSkills.map(skill => ({ ...skill, cooldown: content.skills.get(skill.id)?.cooldown ?? 0 })),
      pendingSkillChoices: observation.pendingSkillChoices.map(tier => ({ ...tier,
        choices: tier.choices.map(skill => ({ ...skill, cooldown: content.skills.get(skill.id)?.cooldown ?? 0 })) })),
      canSwapSkills: observation.canSwapSkills,
      wielded: weapon === 'bow' ? 'bow' as const : weapon === 'staff' ? 'spell' as const : style,
      meleeArc: arcs[style],
      meleeProfiles: state.rules < 3 ? null : {
        current: meleeProfile(style),
        candidates: previewItems.flatMap(item => item.kind === 'weapon'
          ? [{ itemId: item.id, ...meleeProfile(meleeStyle(item, content)) }] : []),
      },
      shootRange: observation.shootRange,
      seed: observation.seed,
      turn: observation.turn,
      status: observation.status,
      currentFloor: observation.currentFloor,
      biome: observation.biome,
      visibleBoss: guardian ? {
        id: guardian.id, name: guardian.name, hp: guardian.hp, maxHp: guardian.maxHp, phase: guardian.bossPhase ?? 1,
        statuses: guardian.statuses.map(s => s.statusId), telegraph: guardian.pendingTelegraph,
      } : observation.visibleBoss && known.has(observation.visibleBoss.id) ? observation.visibleBoss : null,
      totalFloors: observation.totalFloors,
      visibleRelicPos: observation.visibleRelicPos,
      relicCollected: observation.relicCollected,
      onStairs: observation.onStairs,
      tiles: observation.tiles,
      ...(observation.ground && { ground: observation.ground }),
      visible: observation.visible,
      player: {
        id: observation.player.id,
        name: observation.player.name,
        pos: observation.player.pos,
        hp: observation.player.hp,
        maxHp: observation.player.maxHp,
        stamina: observation.player.stamina,
        mana: observation.player.mana,
        cooldowns: observation.player.cooldowns,
        statusTicks: state.statusTicks,
        cooldownTicks: state.cooldownTicks,
        statuses: observation.player.statuses.map(({ statusId, remainingTurns }) => ({ statusId, remainingTurns })),
      },
      visibleEnemies: seen.map(enemy => {
        const center = enemyCenter(state, enemy);
        const { id, name, hp, maxHp, tier, eliteTrait, isBoss, kind } = enemy;
        const definition = content.enemies.get(kind);
        const schedule = state.enemies.find(entry => entry.id === id);
        const windup = schedule?.windup;
        const warning = windup && !windup.mark ? { ...windup, impactAt: schedule.at, danger: enemyConnects(state, enemy, windup) } : undefined;
        return {
          ...(directional(state) && { facing: windup?.yaw ?? schedule?.facing ?? guardYaw(floor.map, enemy) }),
          ...(enemy.stature && { stature: enemy.stature, strike: windup?.strike, impactAt: windup?.strike ? schedule?.at : undefined,
            recovering: schedule?.phase === 'ready' && Boolean(schedule.lastStrike) }),
          ...(state.rules >= 29 && clearPath(floor.map.tiles, origin, center) && { reaction: reaction(schedule, state.timeMs) }),
          ...(enemy.company && { rank: enemy.company.rank, order: schedule?.shaken ? '지휘 상실'
            : orderPhase(schedule, state.timeMs) ?? (schedule?.commander ? '명령 수행' : undefined) }),
          ...(enemy.flight && { flight: enemy.flight, lift: liftOf(state, enemy) }),
          id, name, pos: center, stepProgress: schedule?.from ? enemyProgress(state, schedule) : undefined,
          hp, maxHp, tier, eliteTrait, isBoss, warning,
          role: definition?.role, material: definition?.material ?? 'organic', silhouette: definition?.silhouette,
          phase: enemy.bossPhase ?? 1, regeneration: queenRegeneration(enemy),
          protected: enemy.statuses.some(status => status.statusId === 'shielded'),
        };
      }),
      visibleTelegraphs: observation.visibleTelegraphs.map((telegraph) => {
        const enemy = observation.visibleEnemies.find((entry) => entry.id === telegraph.actorId);
        const nextTick = state.enemyTimers.find((entry) => entry.id === telegraph.actorId)?.telegraphAt;
        const remaining = enemy?.pendingTelegraph?.turnsRemaining;
        return { ...telegraph, ...(enemy?.flight === 'dive' && { label: '급강하 · 옆으로 회피 후 반격' }), earliestImpactAt: nextTick !== undefined && remaining !== undefined
          ? nextTick + Math.max(0, remaining - 1) * PLAYER_TICK_MS : null };
      }).concat(state.enemies.flatMap(entry => {
        const targetPos = entry.windup?.mark;
        if (!targetPos) return [];
        const actor = seen.find(e => e.id === entry.id);
        const tile = cell(targetPos);
        if (!actor && !observation.visible[tile.y]?.[tile.x]) return [];
        const effect = entry.windup?.strike ? strikes[entry.windup.strike] : undefined;
        return [{ actorId: actor?.id ?? 'unknown', actorName: actor?.name ?? '균열',
          targetPos, radius: effect?.radius ?? volley.blast, damage: effect?.power ?? volley.magic,
          label: effect?.label ?? '균열 · 원 밖으로', earliestImpactAt: entry.at }];
      })),
      pendingBossReward: observation.pendingBossReward
        ? { shardAlternative: observation.pendingBossReward.shardAlternative, choices: observation.pendingBossReward.choices.map((item, index) => ({
            index, ...item,
          })) }
        : null,
      recentEvents: state.publicEvents.slice(-14),
      meleeTargets,
      skills: observation.skills.map(sk => {
        const definition = content.skills.get(sk.id);
        const straight = state.rules >= 9 && sk.target === 'ranged_enemy' &&
          (definition?.delivery === 'spell' || definition?.delivery === 'ranged') &&
          (!sk.aoe || sk.aoe.shape === 'line_pierce');
        return { ...sk, straight, requiresLos: definition?.requiresLos ?? true };
      }),
      rangedChoices: canAim ? rangedChoices(observation).filter(choice => known.has(choice.targetId)) : [],
      legalActions: canAct && !state.air
        ? observation.legalActions.filter((entry) => ['move', 'ascend', 'descend', 'pickup', 'use_exit', 'travel_portal'].includes(entry.kind)).map(({ action, kind }) => ({ action, kind }))
        : [],
    },
  };
}

/** 북쪽 0, 시계 방향 라디안. 방향·속도 전환은 다음 이동 기한을 늦추지 않는다. yaw가 null이면 제자리다. */
export function steer(state: ExperimentalClockState, yaw: number | null, sneak = false): ExperimentalClockState {
  // 줍기·층 이동 준비 중에도 제자리 잠행 키는 누르거나 놓을 수 있다.
  const fixed = state.rules >= 6 && state.pendingAction?.kind === 'travel';
  if (state.rules < 3 || sneak && state.rules < 29 || state.paused || state.game.status !== 'playing' || state.game.pendingBossReward ||
    state.pendingAction?.kind === 'move' || fixed && (state.rules < 29 || yaw !== null) || yaw !== null && !Number.isFinite(yaw)) return state;
  return { ...state, sneakHeld: sneak ? true : undefined, steering: yaw === null ? undefined : { yaw, at: state.steering?.at ?? state.timeMs + motionMs } };
}

export function setExperimentalPaused(state: ExperimentalClockState, paused: boolean): ExperimentalClockState {
  if (state.lootIds && !paused) return state;
  if (state.paused && !paused && state.air?.grip) {
    const grip = state.air.grip;
    return { ...state, paused, air: { ...state.air, grip: { ...grip, resumeUntil: grip.resumeUntil ?? state.timeMs + 100 } } };
  }
  return { ...state, paused, sneakHeld: paused ? undefined : state.sneakHeld, primaryHeld: paused ? undefined : state.primaryHeld, jumpHeld: paused ? undefined : state.jumpHeld, steering: paused ? undefined : state.steering };
}

function occupied(state: GameState, dir: Direction): boolean {
  const target = offsetCoord(state.player.pos, dir);
  return getCurrentFloorState(state).enemies.some((enemy) => enemy.hp > 0 && sameCoord(enemy.pos, target));
}

export function submitExperimentalMove(
  state: ExperimentalClockState,
  dir: Direction,
  content: ContentPack,
): { readonly ok: true; readonly state: ExperimentalClockState } | { readonly ok: false; readonly reason: MoveRejection } {
  if (state.paused || state.game.pendingBossReward || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  if (state.queued || state.pendingAction || state.timeMs < state.playerReadyAt) return { ok: false, reason: 'busy' };
  const target = offsetCoord(state.game.player.pos, dir);
  const isVisible = Boolean(state.game.visible[target.y]?.[target.x]);
  if (state.air) return { ok: false, reason: 'unavailable' };
  if (isVisible && occupied(state.game, dir)) return { ok: false, reason: 'blocked' };
  if (state.rules >= 6) {
    if (isActorStunned(state.game.player, content)) return { ok: false, reason: 'cannot_rest_in_danger' };
    if (!waypoint(state.game, state.game.player.pos, target)) return { ok: false, reason: 'blocked_by_wall' };
  } else {
    const preview = applyPlayerAction(state.game, { type: 'move', dir }, content);
    if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
    if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
  }
  return {
    ok: true,
    state: {
      ...state,
      playerReadyAt: state.timeMs + stepMs.player,
      steering: undefined, sneakHeld: undefined,
      pendingAction: { kind: 'move', dir, impactAt: state.timeMs + MOVE_IMPACT_MS },
    },
  };
}

/** 가시 적 ID를 고정하며 준비 중 대상이 이동해도 다른 적으로 대체하지 않는다. */
export function submitExperimentalMelee(
  state: ExperimentalClockState,
  targetId: string,
  content: ContentPack,
): { readonly ok: true; readonly state: ExperimentalClockState } | { readonly ok: false; readonly reason: MoveRejection } {
  if (state.paused || state.game.pendingBossReward || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  if (state.queued || state.pendingAction || state.timeMs < state.playerReadyAt) return { ok: false, reason: 'busy' };
  const target = projectObservation(state.game, content).visibleEnemies.find((enemy) => enemy.id === targetId);
  if (!target) return { ok: false, reason: 'no_target' };
  const dir = directionBetween(state.game.player.pos, target.pos);
  if (!dir) return { ok: false, reason: 'out_of_range' };
  const preview = applyPlayerAction(state.game, { type: 'move', dir }, content);
  if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
  if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
  const timing = meleeTimes[meleeStyle(state.game.player.equippedWeapon, content)];
  return {
    ok: true,
    state: {
      ...state,
      playerReadyAt: state.timeMs + timing.total,
      pendingAction: { kind: 'melee', targetId, impactAt: state.timeMs + timing.windup },
      lastMeleeOutcome: undefined,
    },
  };
}

function directShape(state: ExperimentalClockState, intent: Direct, content: ContentPack) {
  const view = projectObservation(state.game, content);
  if (intent.attack === 'melee') return arcs[meleeStyle(state.game.player.equippedWeapon, content)];
  if (intent.attack === 'shoot') return view.shootRange ? { reach: view.shootRange, halfAngle: 0 } : undefined;
  if (intent.attack !== 'skill') return undefined;
  const skill = view.skills.find(sk => sk.id === intent.skillId && (!sk.aoe || state.rules >= 9 && sk.aoe.shape === 'line_pierce') && sk.target !== 'self');
  return skill?.usableNow ? { reach: skill.range, halfAngle: 0 } : undefined;
}

function directImpact(state: ExperimentalClockState, intent: Direct, content: ContentPack) {
  const shape = directShape(state, intent, content);
  if (!shape || isActorStunned(state.game.player, content)) return undefined;
  // 준비 중 돌아보더라도 이미 발사한 방향에서 충돌을 판정한다.
  const aimed = state.rules >= 16 && intent.attack !== 'melee'
    ? { ...state, gaze: { yaw: intent.yaw, pitch: intent.pitch ?? 0 } } : state;
  const view = observeExperimentalClock(aimed, content).observation;
  const path = projectilePath(view, intent);
  const distant = path?.impacts.some(hit => 'index' in hit)
    ? distantActors(aimed, view.position, new Set(view.visibleEnemies.map(enemy => enemy.id))) : [];
  const targets = path ? path.impacts.flatMap(hit => {
    if ('id' in hit) return [{ id: hit.id, pos: hit.pos }];
    const actor = distant[hit.index];
    return actor ? [{ id: actor.id, pos: actor.outline.pos }] : [];
  }) : contacts(view.tiles, view.position, intent.yaw, shape, view.visibleEnemies, view.ground, view.foot);
  const first = targets[0];
  if (!first) return undefined;
  const sweep = intent.attack === 'melee' && view.classId === 'orc' && fieldCompanies(state.game.scenarioId, state.rules);
  const count = path?.impacts.length ?? (intent.attack === 'shoot' ? 1 + (view.weapon?.shootPierceCount ?? 0) : sweep ? 3 : 1);
  const arm = sweep && view.visibleEnemies.find(e => e.id === first.id &&
    e.stature === 'heart' && e.phase === 3 && e.recovering);
  return applyAttackEffects(state.game, content, intent.attack === 'skill' ? intent : intent.attack,
    targets.slice(0, count).map(target => target.id), cell(first.pos), arm ? arm.id : path?.coreId);
}

function castEffects(state: ExperimentalClockState, intent: RangedIntent | CastIntent, content: ContentPack) {
  if (intent.kind === 'cast' || intent.kind === 'self') {
    if (state.rules >= 5) {
      const view = observeExperimentalClock(state, content).observation;
      const skill = view.skills.find(sk => sk.id === intent.skillId);
      if (skill?.aoe) {
        if ((skill.target === 'self') !== (intent.kind === 'self')) return undefined;
        const area = previewSkill(view, skill, intent.kind === 'cast' ? intent.target : undefined);
        if (area.error || !area.center) return undefined;
        // 공통 사건의 칸 좌표와 시전 중인 소수 조준점을 분리한다.
        return applyAttackEffects(state.game, content, intent, area.targets, cell(area.center));
      }
    } else if (intent.kind === 'cast' && (!Number.isInteger(intent.target.x) || !Number.isInteger(intent.target.y))) {
      return undefined;
    }
  }
  return rangedAction(state.game, intent, content);
}

export function submitClockIntent(
  state: ExperimentalClockState, intent: ClockIntent, content: ContentPack,
): ReturnType<typeof submitExperimentalMove> {
  if (state.air?.grip || state.air && intent.kind !== 'aim' && !(state.rules >= 18 && intent.kind === 'cast')) return { ok: false, reason: 'unavailable' };
  if (intent.kind === 'potion') {
    const itemId = state.loadout.belt[intent.slot]?.itemId;
    return itemId ? submitClockIntent(state, { kind: 'field', action: { type: 'use_item', itemId } }, content)
      : { ok: false, reason: 'item_not_found' };
  }
  if (intent.kind === 'move') return submitExperimentalMove(state, intent.dir, content);
  // 높이가 있는 지도에서는 대상 ID 명령도 준비 시점에 방향을 확정한다.
  if ('targetId' in intent && getCurrentFloorState(state.game).map.ground) {
    const view = observeExperimentalClock(state, content).observation;
    const target = view.visibleEnemies.find(e => e.id === intent.targetId);
    if (!target) return { ok: false, reason: 'no_target' };
    if (intent.kind === 'melee' && !view.meleeTargets.includes(target.id)) return { ok: false, reason: 'out_of_range' };
    const dx = target.pos.x - view.position.x, dy = target.pos.y - view.position.y;
    const rise = (target.lift ?? 0) + groundHeight(view.ground, target.pos) - (view.foot ?? groundHeight(view.ground, view.position));
    const yaw = Math.atan2(dx, -dy), pitch = Math.atan2(rise, Math.hypot(dx, dy));
    return submitClockIntent(state, intent.kind === 'skill'
      ? { kind: 'aim', attack: 'skill', skillId: intent.skillId, yaw, pitch }
      : { kind: 'aim', attack: intent.kind, yaw, pitch }, content);
  }
  if (intent.kind === 'melee') return submitExperimentalMelee(state, intent.targetId, content);
  if (state.paused || state.game.pendingBossReward || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  if (state.queued || state.pendingAction || state.timeMs < state.playerReadyAt) return { ok: false, reason: 'busy' };
  if (intent.kind === 'aim') {
    if (state.rules < 3 || !Number.isFinite(intent.yaw) ||
      (intent.pitch !== undefined && (!Number.isFinite(intent.pitch) || Math.abs(intent.pitch) > 1.25)) ||
      isActorStunned(state.game.player, content) ||
      !directShape(state, intent, content)) return { ok: false, reason: 'unavailable' };
    const timing = intent.attack === 'melee' ? meleeTimes[meleeStyle(state.game.player.equippedWeapon, content)]
      : { windup: 300, total: intent.attack === 'shoot' ? 800 : 700 };
    return { ok: true, state: {
      ...state, playerReadyAt: state.timeMs + timing.total,
      ...(intent.attack === 'melee' ? { lastMeleeOutcome: undefined } : { lastRangedOutcome: undefined }),
      pendingAction: { kind: 'ranged', intent, start: state.timeMs, impactAt: state.timeMs + timing.windup },
    } };
  }
  if (intent.kind === 'shoot' || intent.kind === 'skill' || intent.kind === 'cast' || intent.kind === 'self') {
    const preview = castEffects(state, intent, content);
    if (!preview) return { ok: false, reason: 'no_target' };
    if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
    if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
    const shape = intent.kind === 'cast' && content.skills.get(intent.skillId)?.aoe;
    const large = shape && shape.shape === 'burst' && shape.radius >= 2;
    const impactAt = state.timeMs + (large ? 600 : 300);
    return { ok: true, state: {
      ...state, playerReadyAt: impactAt + (large ? 600 : intent.kind === 'shoot' ? 500 : 400),
      pendingAction: { kind: 'ranged', intent, start: state.timeMs, impactAt }, lastRangedOutcome: undefined,
    } };
  }
  if (intent.kind === 'field') {
    if (intent.action.type === 'rest_turn' && searchDeadline(state)) return { ok: false, reason: 'cannot_rest_in_danger' };
    const preview = applyPlayerAction(state.game, intent.action, content);
    if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
    if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
    const duration = intent.action.type === 'use_item' ? 400 : 600;
    return { ok: true, state: { ...state, playerReadyAt: state.timeMs + duration,
      pendingAction: { kind: 'field', action: intent.action, impactAt: state.timeMs + 100 } } };
  }
  const action = intent.kind === 'portal' ? intent.action : intent.kind;
  const preview = applyPlayerAction(state.game, typeof action === 'string' ? { type: action } : action, content);
  if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
  return { ok: true, state: { ...state, playerReadyAt: state.timeMs + stepMs.player,
    steering: state.rules >= 6 ? undefined : state.steering,
    pendingAction: { kind: 'travel', action, impactAt: state.timeMs + MOVE_IMPACT_MS } } };
}

/** 정지 중에는 시간 제한 없이 다음 행동 한 건을 지정할 수 있다. */
export function queueClockIntent(
  state: ExperimentalClockState, intent: ClockIntent, content: ContentPack,
): ReturnType<typeof submitClockIntent> {
  // 대기 중 추가 획득이나 앞선 소비로 다른 병이 대신 쓰이지 않도록 ID를 고정한다.
  if (intent.kind === 'potion') {
    const itemId = state.loadout.belt[intent.slot]?.itemId;
    return itemId ? queueClockIntent(state, { kind: 'field', action: { type: 'use_item', itemId } }, content)
      : { ok: false, reason: 'item_not_found' };
  }
  if (state.lootIds || state.pendingAction?.kind === 'move' || state.queued || (!state.paused && (state.playerReadyAt <= state.timeMs ||
    state.playerReadyAt - state.timeMs > bufferMs))) return { ok: false, reason: 'busy' };
  const preview = submitClockIntent({ ...state, paused: false, playerReadyAt: state.timeMs,
    pendingAction: undefined }, intent, content);
  if (!preview.ok) return preview;
  return { ok: true, state: { ...state, queued: {
    intent, floor: state.game.currentFloor, origin: state.game.player.pos,
  } } };
}

/** 대기 입력만 지우며 이미 준비 중인 행동과 회복은 유지한다. */
export function cancelClockIntent(state: ExperimentalClockState): ExperimentalClockState {
  return { ...state, queued: undefined };
}

function startQueuedIntent(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const queued = state.queued;
  const cleared = cancelClockIntent(state);
  if (!queued || queued.floor !== state.game.currentFloor || !sameCoord(queued.origin, state.game.player.pos)) return cleared;
  const result = submitClockIntent(cleared, queued.intent, content);
  return result.ok ? result.state : cleared;
}

function applyFreeAction(
  state: ExperimentalClockState, action: FreeAction | Extract<GameAction, { type: 'claim_boss_reward' }>, content: ContentPack,
): ReturnType<typeof submitClockIntent> {
  const result = applyPlayerAction(state.game, action, content);
  if (!('ok' in result)) return { ok: false, reason: 'unsupported' };
  if (!result.ok) return { ok: false, reason: result.reason };
  const reward = state.rules >= 10 && action.type === 'claim_boss_reward'
    ? result.state.player.inventory.find(item => item.id === action.itemId) : undefined;
  const game = reward ? upgrade(result.state, reward, content, state.rules) : result.state;
  return { ok: true, state: syncPlayerTimers(state, {
    ...state, game, loadout: syncLoadout(state.loadout, state.game, game),
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, game, result.events),
      ...game.eventLog.slice(result.state.eventLog.length)],
  }) };
}

/** 진행 중인 행동의 장비·비용을 거래나 기술 변경으로 바꿀 수 없다. */
export function manageClock(
  state: ExperimentalClockState, action: Management, content: ContentPack,
): ReturnType<typeof submitClockIntent> {
  if (action.type === 'claim_boss_reward_shards' && state.game.pendingBossReward && state.game.status === 'playing') {
    return applyFreeAction(state, action, content);
  }
  if (state.lootIds || !state.paused || state.game.pendingBossReward || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  if (state.pendingAction || state.queued) return { ok: false, reason: 'busy' };
  if (searchDeadline(state)) return { ok: false, reason: 'cannot_rest_in_danger' };
  if (action.type === 'bind_skill' || action.type === 'assign_belt' || action.type === 'reset_bindings') {
    const loadout = assign(state.loadout, state.game, action);
    return loadout ? { ok: true, state: { ...state, loadout } } : { ok: false, reason: 'unavailable' };
  }
  if (state.rules >= 28 && action.type === 'learn_skill' && !projectObservation(state.game, content).canSwapSkills) {
    return { ok: false, reason: 'cannot_rest_in_danger' };
  }
  return applyFreeAction(state, action, content);
}

/** 보상 선택은 논리 시간을 소비하지 않으며 사용자 정지는 해제하지 않는다. */
export function claimExperimentalReward(
  state: ExperimentalClockState,
  choiceIndex: number,
  content: ContentPack,
  dropId?: string,
): { readonly ok: true; readonly state: ExperimentalClockState } | { readonly ok: false; readonly reason: MoveRejection } {
  if (!state.game.pendingBossReward || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  const choice = Number.isSafeInteger(choiceIndex) ? state.game.pendingBossReward.choices[choiceIndex] : undefined;
  if (!choice) return { ok: false, reason: 'item_not_found' };
  const action = { type: 'claim_boss_reward', itemId: choice.id } as const;
  if (dropId === undefined) return applyFreeAction(state, action, content);
  // 보상 대기는 시계를 막는다. 만석일 때만 명시적으로 고른 한 개를 바닥에 놓고 원자적으로 교환한다.
  const game = state.game;
  if (game.unlimitedInventory || game.player.inventory.length !== MAX_INVENTORY_SIZE) return { ok: false, reason: 'unavailable' };
  const item = game.player.inventory.find(entry => entry.id === dropId);
  if (!item) return { ok: false, reason: 'item_not_found' };
  const swap: GameState = {
    ...game,
    player: { ...game.player, inventory: game.player.inventory.filter(entry => entry.id !== dropId) },
    floors: game.floors.map((floor, index) => index !== game.currentFloor - 1 ? floor : {
      ...floor, groundItems: [...floor.groundItems, { item, pos: game.player.pos }],
    }),
    eventLog: [...game.eventLog, { type: 'item_dropped', itemId: item.id, itemName: item.name }],
  };
  return applyFreeAction({ ...state, game: swap }, action, content);
}

/** 적용·갱신된 플레이어 효과의 다음 틱을 적용 시각에서 시작한다. */
function syncPlayerTimers(before: ExperimentalClockState, after: ExperimentalClockState): ExperimentalClockState {
  const events = after.game.eventLog.slice(before.game.eventLog.length);
  const refreshed = new Set<string>();
  for (const event of events) {
    if (event.type === 'status_applied' && event.targetId === after.game.player.id) refreshed.add(event.statusId);
  }
  const statusIds = new Set(after.game.player.statuses.map((status) => status.statusId));
  const statusTicks = [...statusIds].map((id) => {
    const existing = before.statusTicks.find((timer) => timer.id === id);
    return existing && !refreshed.has(id) ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
  });
  const cooldownTicks = Object.entries(after.game.player.cooldowns)
    .filter(([, value]) => value > 0)
    .map(([id, value]) => {
      const existing = before.cooldownTicks.find((timer) => timer.id === id);
      const old = before.game.player.cooldowns[id] ?? 0;
      return existing && value <= old ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
    });
  return { ...after, statusTicks, cooldownTicks };
}

/** 상태 피해와 만료를 먼저 처리해 같은 시각의 행동보다 사망이 우선한다. */
function applyPlayerTick(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const dueStatuses = new Set(state.statusTicks.filter((timer) => timer.at === state.timeMs).map((timer) => timer.id));
  const dueCooldowns = new Set(state.cooldownTicks.filter((timer) => timer.at === state.timeMs).map((timer) => timer.id));
  const events: GameEvent[] = [];
  const outcome = tickActorStatusesDetailed(state.game.player, content, events, dueStatuses);
  const died = outcome.actor.hp <= 0;
  let player = outcome.actor;
  if (!died) {
    player = tickSelectedCooldowns(player, dueCooldowns);
    if (state.resourceTickAt === state.timeMs) player = regenerateTurnResources(player);
  }
  if (died) {
    events.push({ type: 'actor_died', actorId: player.id, actorName: player.name, byActorId: 'status' });
    events.push({ type: 'defeat_slain', turn: state.game.turn });
  }
  const game: GameState = {
    ...state.game,
    player,
    status: died ? 'defeat' : state.game.status,
    deathCause: died ? outcome.lethalCause ?? { kind: 'unknown' } : state.game.deathCause,
    eventLog: [...state.game.eventLog, ...events],
  };
  const statusIds = new Set(player.statuses.map((status) => status.statusId));
  return {
    ...state,
    game,
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, game, events)],
    resourceTickAt: state.resourceTickAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : state.resourceTickAt,
    statusTicks: state.statusTicks.filter((timer) => statusIds.has(timer.id))
      .map((timer) => dueStatuses.has(timer.id) ? { ...timer, at: state.timeMs + PLAYER_TICK_MS } : timer),
    cooldownTicks: state.cooldownTicks.filter((timer) => (player.cooldowns[timer.id] ?? 0) > 0)
      .map((timer) => dueCooldowns.has(timer.id) ? { ...timer, at: state.timeMs + PLAYER_TICK_MS } : timer),
    pendingAction: died ? undefined : state.pendingAction,
    lastRangedOutcome: died && state.pendingAction?.kind === 'ranged'
      ? { outcome: 'interrupted', timeMs: state.timeMs } : state.lastRangedOutcome,
    lastMeleeOutcome: died && state.pendingAction?.kind === 'melee'
      ? { outcome: 'interrupted', timeMs: state.timeMs }
      : state.lastMeleeOutcome,
  };
}

/** 각 효과는 적용 시각을 기준으로 독립적으로 갱신한다. */
function syncEnemyTimers(before: ExperimentalClockState, after: ExperimentalClockState): ExperimentalClockState {
  const events = after.game.eventLog.slice(before.game.eventLog.length);
  const oldEnemies = getCurrentFloorState(before.game).enemies;
  const enemyTimers = getCurrentFloorState(after.game).enemies.filter((enemy) => enemy.hp > 0).map((enemy, index) => {
    const previous = oldEnemies[index], schedule = before.enemyTimers[index];
    // 생성 순서가 그대로인 동안에는 변하지 않은 액터의 시계를 공유한다. 처치·소환 뒤에는 ID를 확인한다.
    const old = previous?.id === enemy.id ? previous : oldEnemies.find(entry => entry.id === enemy.id);
    const timer = schedule?.id === enemy.id ? schedule : before.enemyTimers.find(entry => entry.id === enemy.id);
    if (timer && old === enemy && !events.some(e => e.type === 'status_applied' && e.targetId === enemy.id)) return timer;
    const refreshed = new Set(events.filter((event) => event.type === 'status_applied' && event.targetId === enemy.id)
      .map((event) => event.type === 'status_applied' ? event.statusId : ''));
    return {
      id: enemy.id,
      queenRegenAt: enemy.kind === 'fungal_queen' && (enemy.bossPhase ?? 1) >= 2
        ? timer?.queenRegenAt ?? after.timeMs + PLAYER_TICK_MS : undefined,
      stunImmunityAt: (enemy.stunCooldown ?? 0) > 0
        ? timer?.stunImmunityAt ?? after.timeMs + PLAYER_TICK_MS : undefined,
      telegraphAt: enemy.pendingTelegraph ? timer?.telegraphAt ?? after.timeMs + (enemy.stature && enemy.flight ? 1100 : PLAYER_TICK_MS) : undefined,
      regenAt: enemy.eliteTrait === 'regenerating' ? timer?.regenAt ?? after.timeMs + PLAYER_TICK_MS : undefined,
      statusTicks: [...new Set(enemy.statuses.map((status) => status.statusId))].map((id) => {
        const existing = timer?.statusTicks.find((entry) => entry.id === id);
        return existing && !refreshed.has(id) ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
      }),
      cooldownTicks: Object.entries(enemy.cooldowns).filter(([, value]) => value > 0).map(([id, value]) => {
        const existing = timer?.cooldownTicks.find((entry) => entry.id === id);
        return existing && value <= (old?.cooldowns[id] ?? 0) ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
      }),
    };
  });
  return { ...after, enemyTimers };
}

function applyEnemyTick(state: ExperimentalClockState, id: string, content: ContentPack): ExperimentalClockState {
  const timer = state.enemyTimers.find((entry) => entry.id === id);
  const phase = createEnemyTurnState(state.game);
  const index = phase.enemies.findIndex((enemy) => enemy.id === id);
  if (!timer || index < 0) return state;
  const statusIds = new Set(timer.statusTicks.filter((entry) => entry.at === state.timeMs).map((entry) => entry.id));
  const cooldownIds = new Set(timer.cooldownTicks.filter((entry) => entry.at === state.timeMs).map((entry) => entry.id));
  const result = tickSingleEnemy(state.game, phase, index, content, 'normal', {
    kind: 'timed', statusIds, cooldownIds, regenerate: timer.regenAt === state.timeMs,
    queenRegenerate: timer.queenRegenAt === state.timeMs, stunImmunity: timer.stunImmunityAt === state.timeMs,
  });
  const settled = settleEnemyConsequences(state.game, result.state);
  const events = [...result.events, ...settled.events];
  const game = { ...openSanctum(fracture(settled.state, content)), eventLog: [...state.game.eventLog, ...events] };
  const actor = getCurrentFloorState(game).enemies.find((enemy) => enemy.id === id);
  const statusRemaining = new Set(actor?.statuses.map((status) => status.statusId) ?? []);
  const enemyTimers = state.enemyTimers.filter((entry) => entry.id !== id || actor).map((entry) => entry.id !== id ? entry : {
    ...entry,
    queenRegenAt: entry.queenRegenAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : entry.queenRegenAt,
    stunImmunityAt: (actor?.stunCooldown ?? 0) <= 0 ? undefined
      : entry.stunImmunityAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : entry.stunImmunityAt,
    regenAt: entry.regenAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : entry.regenAt,
    statusTicks: entry.statusTicks.filter((tick) => statusRemaining.has(tick.id))
      .map((tick) => statusIds.has(tick.id) ? { ...tick, at: state.timeMs + PLAYER_TICK_MS } : tick),
    cooldownTicks: entry.cooldownTicks.filter((tick) => (actor?.cooldowns[tick.id] ?? 0) > 0)
      .map((tick) => cooldownIds.has(tick.id) ? { ...tick, at: state.timeMs + PLAYER_TICK_MS } : tick),
  });
  const living = getCurrentFloorState(game).enemies;
  const spawned = living.filter(e => !enemyTimers.some(t => t.id === e.id));
  const fresh = spawned.length ? syncEnemyTimers(state, { ...state, game }).enemyTimers.filter(t =>
    spawned.some(e => e.id === t.id)) : [];
  return syncEnemySchedules(syncPlayerTimers(state, {
    ...state, game, enemyTimers: [...enemyTimers.filter(t => living.some(e => e.id === t.id)), ...fresh],
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, game, events)],
  }));
}

function syncEnemySchedules(state: ExperimentalClockState): ExperimentalClockState {
  const alive = getCurrentFloorState(state.game).enemies;
  if (alive.length === state.enemies.length && alive.every((enemy, i) => state.enemies[i]?.id === enemy.id)) {
    return state.rules >= 24 ? { ...state, enemies: releaseOrders(state, state.enemies) } : state;
  }
  const ids = new Set(alive.map(e => e.id));
  const schedules = state.enemies.filter(entry => ids.has(entry.id));
  const scheduled = new Set(schedules.map(entry => entry.id));
  for (const enemy of alive) {
    if (!scheduled.has(enemy.id)) schedules.push({ id: enemy.id, phase: 'ready', at: state.timeMs + ENEMY_READY_MS });
  }
  return { ...state, enemies: state.rules >= 24 ? releaseOrders(state, schedules) : schedules };
}

type FrozenFloor = Pick<ExperimentalClockState, 'enemies' | 'enemyTimers' | 'respawnTickAt'> & {
  readonly depth: number;
  readonly leftAt: number;
};

/** 층 밖에서 보낸 시간을 기한에 더해 출발 순간 남은 지연만 보존한다. */
function enterFloor(state: ExperimentalClockState, game: GameState): ExperimentalClockState {
  const saved = state.frozen.find((floor) => floor.depth === game.currentFloor);
  const frozen = [...state.frozen.filter((floor) => floor.depth !== game.currentFloor), {
    depth: state.game.currentFloor, leftAt: state.timeMs, enemies: state.enemies,
    enemyTimers: state.enemyTimers, respawnTickAt: state.respawnTickAt,
  }];
  const source = saved ?? createExperimentalClock(game, state.rules);
  const elapsed = state.timeMs - (saved?.leftAt ?? 0);
  const shift = (at: number | undefined) => at === undefined ? undefined : at + elapsed;
  const shiftTick = (tick: PlayerTimer) => ({ ...tick, at: tick.at + elapsed });
  return {
    ...state, game, frozen, bolts: undefined, distantHitAt: undefined, queued: undefined, steering: undefined, sneakHeld: undefined, position: undefined,
    ...(state.rules >= 15 && getCurrentFloorState(game).map.ground && { gaze: entryGaze(game, false) }),
    respawnTickAt: shift(source.respawnTickAt),
    enemies: source.enemies.map(entry => ({
      ...entry, at: entry.at + elapsed,
      sighting: entry.sighting && { ...entry.sighting, at: entry.sighting.at + elapsed,
        ...(entry.sighting.lostAt !== undefined && { lostAt: entry.sighting.lostAt + elapsed }) },
      ...(entry.sound && { sound: { ...entry.sound, at: entry.sound.at + elapsed } }),
      ...(entry.notice && { notice: { ...entry.notice, at: entry.notice.at + elapsed } }),
    })),
    enemyTimers: source.enemyTimers.map((timer) => ({
      id: timer.id, regenAt: shift(timer.regenAt), telegraphAt: shift(timer.telegraphAt),
      queenRegenAt: shift(timer.queenRegenAt), stunImmunityAt: shift(timer.stunImmunityAt),
      statusTicks: timer.statusTicks.map(shiftTick), cooldownTicks: timer.cooldownTicks.map(shiftTick),
    })),
  };
}

/** 피격을 본 가까운 동료에게만 공격 당시의 출발 칸을 전한다. 이후 위치는 추적하지 않는다. */
function alertWitnesses(state: ExperimentalClockState, events: readonly GameEvent[]) {
  const floor = getCurrentFloorState(state.game);
  const directed = directional(state);
  const struck = new Set(events.flatMap(e => e.type === 'attacked' && e.attackerId === state.game.player.id ? [e.targetId] : []));
  const hits = events.flatMap(event => {
    if (event.type !== 'attacked' || event.attackerId !== state.game.player.id) return [];
    const target = floor.enemies.find(enemy => enemy.id === event.targetId);
    return target && !state.game.visible[target.pos.y]?.[target.pos.x] ? [enemyCenter(state, target)] : [];
  });
  if (!hits.length && !(directed && struck.size)) return state;
  const sighting: Sighting = { impact: true, at: state.timeMs, pos: cell(playerCenter(state)) };
  const enemies = state.enemies.map(entry => {
    const actor = floor.enemies.find(enemy => enemy.id === entry.id);
    if (!actor) return entry;
    const center = enemyCenter(state, actor);
    if (directed && struck.has(entry.id)) {
      const origin = playerCenter(state);
      const facing = entry.windup?.yaw ?? bearing(center, origin);
      const close = Math.hypot(origin.x - center.x, origin.y - center.y) <= actor.fovRadius * profile(actor).range &&
        clearPath(floor.map.tiles, center, origin) && exposed(floor.map.ground, center, origin,
          eyeHeight + liftOf(state, actor), 1.29 + (state.air ? state.air.foot - groundHeight(floor.map.ground, origin) : 0));
      return { ...entry, facing, sighting: close ? { at: state.timeMs, pos: sighting.pos } : sighting,
        support: undefined, sound: undefined, notice: undefined };
    }
    const saw = hits.some(hit => Math.hypot(hit.x - center.x, hit.y - center.y) <= 3 &&
      clearPath(floor.map.tiles, center, hit) && exposed(floor.map.ground, center, hit));
    return saw ? { ...entry, sighting, sound: undefined, notice: undefined } : entry;
  });
  return { ...state, enemies, ...(hits.length && { distantHitAt: state.timeMs }) };
}

function recordStep(before: ExperimentalClockState, after: ExperimentalClockState, content: ContentPack) {
  const pending = before.pendingAction;
  if (after.pendingAction || !pending || pending.kind !== 'melee' && pending.kind !== 'ranged') {
    return recordCombat(before, after);
  }
  const intent = pending.kind === 'ranged' ? pending.intent : undefined;
  const kind = !intent ? 'melee' : intent.kind === 'aim' ? intent.attack : intent.kind === 'shoot' ? 'shoot' : 'skill';
  const start = pending.kind === 'ranged' ? pending.start
    : pending.impactAt - meleeTimes[meleeStyle(before.game.player.equippedWeapon, content)].windup;
  const result = kind === 'melee' ? after.lastMeleeOutcome : after.lastRangedOutcome;
  const outcome = result?.timeMs === after.timeMs ? result.outcome : 'interrupted';
  const skill = intent && 'skillId' in intent ? content.skills.get(intent.skillId) : undefined;
  const noise = outcome === 'interrupted' ? undefined : attackSound(kind, skill);
  const resolved = noise ? makeSound(after, playerCenter(before), noise, enemyCenter) : after;
  return recordCombat(before, resolved, {
    start, kind, outcome, ...(intent && 'skillId' in intent && { skillId: intent.skillId }),
  });
}

function applyPlayerImpact(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const pending = state.pendingAction;
  if (!pending) return state;
  const cleared: ExperimentalClockState = { ...state, pendingAction: undefined };
  const directMelee = pending.kind === 'ranged' && pending.intent.kind === 'aim' && pending.intent.attack === 'melee';
  let dir: Direction | undefined;
  if (pending.kind === 'move') {
    if (occupied(state.game, pending.dir)) return cleared;
    if (state.rules >= 6) {
      const to = offsetCoord(state.game.player.pos, pending.dir);
      if (!waypoint(state.game, state.game.player.pos, to) || isActorStunned(state.game.player, content)) return cleared;
      const game = crossCell(state.game, to);
      const events = game.eventLog.slice(state.game.eventLog.length);
      return syncPlayerTimers(state, {
        ...cleared, game, position: undefined,
        publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, game, events)],
      });
    }
    dir = pending.dir;
  } else if (pending.kind === 'melee') {
    const target = projectObservation(state.game, content).visibleEnemies.find((enemy) => enemy.id === pending.targetId);
    const targetDir = target ? directionBetween(state.game.player.pos, target.pos) : null;
    const interrupted = isActorStunned(state.game.player, content);
    if (!targetDir || interrupted) {
      return {
        ...cleared,
        game: { ...state.game, turn: state.game.turn + 1 },
        lastMeleeOutcome: { outcome: interrupted ? 'interrupted' : 'miss', timeMs: state.timeMs },
      };
    }
    dir = targetDir;
  }
  const result = pending.kind === 'field'
    ? applyPlayerAction(state.game, pending.action, content)
    : pending.kind === 'travel'
    ? applyPlayerAction(state.game, typeof pending.action === 'string' ? { type: pending.action } : pending.action, content)
    : pending.kind === 'ranged'
      ? pending.intent.kind === 'aim' ? directImpact(state, pending.intent, content)
        : castEffects(state, pending.intent, content)
      : dir && applyPlayerAction(state.game, { type: 'move', dir }, content);
  if (result && !('ok' in result) && (result.kind === 'floor_transition' || result.kind === 'victory')) {
    const turn = state.game.turn + 1;
    const events: readonly GameEvent[] = result.kind === 'victory' ? [{ type: 'victory_escaped', turn }] : result.events;
    const arrived: GameState = { ...state.game, turn, eventLog: [...state.game.eventLog, ...events],
      ...(result.kind === 'victory' ? { status: 'victory' } : result.changes) };
    const growth: GameEvent[] = [];
    const game = isRoute(arrived.scenarioId) && result.kind === 'floor_transition'
      ? arriveRoute(arrived, content, growth)
      : state.rules >= 11 && arrived.floors.length > state.game.floors.length
      ? enterExpedition(arrived, content, state.rules, getCurrentFloorState(state.game).nodeId) : arrived;
    const entered = growth.length ? { ...game, eventLog: [...game.eventLog, ...growth] } : game;
    const next = result.kind === 'victory' ? { ...cleared, game, queued: undefined } : enterFloor(cleared, entered);
    return { ...next, publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, entered, [...events, ...growth])] };
  }
  if (!result || 'ok' in result || result.kind !== 'turn') {
    if (pending.kind === 'ranged' && !directMelee) return {
      ...cleared, game: { ...state.game, turn: state.game.turn + 1 },
      lastRangedOutcome: { outcome: isActorStunned(state.game.player, content) ? 'interrupted' : 'miss', timeMs: state.timeMs },
    };
    return pending.kind === 'melee' || directMelee
      ? { ...cleared, game: { ...state.game, turn: state.game.turn + 1 }, lastMeleeOutcome: { outcome: 'miss', timeMs: state.timeMs } }
      : cleared;
  }
  const stairs = content.scenarios.get(state.game.scenarioId)?.graph?.nodes.find(n => n.id === result.floor.nodeId)?.stairsChoice;
  const course = activeCourse(content.scenarios.get(state.game.scenarioId), state.game.currentFloor);
  const hall = hallTransition(result.floor, course, result.events, state.rules);
  const triggered = (result.relicCollected || Boolean(hall)) && !state.game.relicCollected;
  const ring = triggered && state.rules >= 20 && course === 'court';
  const activated = hall ?? (ring ? ringBell(result.floor, content, state.rules >= 25 && fieldCompanies(state.game.scenarioId, state.rules))
    : triggered && course === 'bridge' ? lowerBridge(result.floor)
    : stairs && result.events.some(e => e.type === 'encounter_resolved' && e.choiceId === stairs)
    ? lowerStairs(result.floor) : result.floor);
  const changed = triggered && isRoute(state.game.scenarioId) && state.game.currentFloor < state.game.totalFloors
    ? onward(activated) : activated;
  const visible = computeFov(changed.map, result.player.pos, result.player.fovRadius);
  const floor = { ...changed, explored: mergeExplored(changed.explored, visible) };
  const died = result.player.hp <= 0;
  const nextTurn = state.game.turn + 1;
  const events = died
    ? [...result.events,
        { type: 'actor_died' as const, actorId: result.player.id, actorName: result.player.name, byActorId: 'terrain' },
        { type: 'defeat_slain' as const, turn: nextTurn }]
    : result.events;
  let game: GameState = {
    ...state.game,
    player: result.player,
    rng: result.rng,
    turn: nextTurn,
    status: died ? 'defeat' : state.game.status,
    deathCause: died ? result.deathCause ?? { kind: 'unknown' } : state.game.deathCause,
    relicCollected: result.relicCollected || Boolean(hall),
    defeatedBossIds: result.defeatedBossIds,
    enhancedFinalChallenge: result.enhancedFinalChallenge,
    pendingBossReward: result.pendingRewards.current,
    pendingMajorRewards: result.pendingRewards.queued.length ? result.pendingRewards.queued : undefined,
    rewardHistory: result.rewardHistory,
    visible,
    floors: state.game.floors.map((entry, index) => index === state.game.currentFloor - 1 ? floor : entry),
    eventLog: [...state.game.eventLog, ...events],
  };
  if (state.rules >= 10 && pending.kind === 'travel' && pending.action === 'pickup') {
    const picked = events.find(event => event.type === 'item_picked_up');
    const item = picked && game.player.inventory.find(entry => entry.id === picked.itemId);
    if (item) game = upgrade(game, item, content, state.rules);
  }
  if (pending.kind === 'melee' || pending.kind === 'ranged') {
    const settled = settleEnemyConsequences(game, createEnemyTurnState(game));
    game = { ...openSanctum(fracture(settled.state, content)), eventLog: [...game.eventLog, ...settled.events] };
  }
  return syncEnemySchedules(syncEnemyTimers(state, syncPlayerTimers(state, {
    ...(state.rules >= 17 && pending.kind === 'ranged' || directional(state) && pending.kind === 'melee' ? alertWitnesses(cleared, result.events) : cleared),
    ...(ring && state.trail && { trail: state.trail.filter(p => p.depth !== game.currentFloor || floor.explored[p.y]?.[p.x]) }),
    loadout: syncLoadout(state.loadout, state.game, game),
    position: pending.kind === 'move' ? undefined : state.position,
    game,
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(
      state.game, game, game.eventLog.slice(state.game.eventLog.length),
    )],
    lastRangedOutcome: pending.kind === 'ranged' && !directMelee ? {
      outcome: pending.intent.kind === 'cast' || pending.intent.kind === 'self' ? 'resolved' : 'hit',
      timeMs: state.timeMs,
    } : state.lastRangedOutcome,
    lastMeleeOutcome: pending.kind === 'melee' || directMelee ? { outcome: 'hit', timeMs: state.timeMs } : state.lastMeleeOutcome,
  })));
}

/** 100ms마다 노출을 한 번만 적립한다. 동시각 이동과 공격 뒤의 재확인은 누적 시간을 늘리지 않는다. */
function sampleWatches(state: ExperimentalClockState): ExperimentalClockState {
  const actors = getCurrentFloorState(state.game).enemies;
  const player = playerCenter(state);
  const enemies = state.enemies.map((entry, index) => {
    const actor = actors[index]?.id === entry.id ? actors[index] : actors.find(e => e.id === entry.id);
    if (!actor || actor.pendingTelegraph) return entry;
    const { facing, notice, sighting, sound } = watch(state, actor, entry, player, enemyCenter(state, actor, entry), sampleMs);
    return { ...entry, facing, notice, sighting, sound };
  });
  return { ...state, enemies };
}

/** 공격 직전의 시야를 다시 확인한다. 규칙 36까지는 준비·효과 시각에만 갱신한다. */
function observePrey(state: ExperimentalClockState, enemy: GameState['player'], memory: EnemySchedule): Awareness {
  if (state.rules < 7) return {};
  const player = playerCenter(state);
  const center = enemyCenter(state, enemy, memory);
  if (directional(state)) return watch(state, enemy, memory, player, center, 0);
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  const lift = state.air ? state.air.foot - groundHeight(ground, player) : 0;
  const visible = Math.hypot(player.x - center.x, player.y - center.y) <= enemy.fovRadius &&
    clearPath(tiles, center, player) && exposed(ground, center, player, eyeHeight + liftOf(state, enemy), 1.29 + lift);
  return perceive(state, memory, player, center, enemy.fovRadius, visible);
}

/** null은 직접 공격을 준비하지 않았음을 뜻한다. 규칙 1~3의 일정에는 이 필드가 없다. */
function prepareEnemy(state: ExperimentalClockState, id: string, content: ContentPack): Windup | null | undefined {
  if (state.rules < 4) return undefined;
  const floor = getCurrentFloorState(state.game);
  const enemy = floor.enemies.find(e => e.id === id);
  if (!enemy || enemy.pendingTelegraph || isActorStunned(enemy, content)) return null;
  if (enemy.stature && enemy.flight && liftOf(state, enemy) > 0) return null;
  const definition = content.enemies.get(enemy.kind);
  const player = playerCenter(state);
  // 공격은 걸음이 끝나는 시점에 발동하므로 도착점에서의 방향을 미리 고정한다.
  const dx = player.x - enemy.pos.x, dy = player.y - enemy.pos.y;
  const distance = Math.hypot(dx, dy);
  if (giant(enemy)) return guardianAim(enemy, player, state.enemies.find(step => step.id === id)?.lastStrike);
  const rank = enemy.company?.rank;
  if (rank === 'hex' && distance <= (enemy.rangedRange ?? 0)) {
    return { yaw: Math.atan2(dx, -dy), ranged: true, mark: player };
  }
  const ranged = rank === 'bow' || distance > arcs.sword.reach + bodyRadius;
  if (distance > enemy.fovRadius + bodyRadius || ranged && !enemy.rangedRange) return null;
  if (definition?.telegraphDamage && !enemy.cooldowns.telegraph && distance <= Math.max(enemy.rangedRange ?? 0, 4)) return null;
  if (definition?.summonEnemyId && (enemy.summonCount ?? 0) < 2 && !enemy.cooldowns.summon &&
    (definition.role === 'summoner' || (enemy.bossPhase ?? 1) >= 2)) return null;
  const ground = floor.map.ground;
  const slope = ranged && ground ? ((state.air?.foot ?? groundHeight(ground, player)) + 1.2 -
    groundHeight(ground, enemy.pos) - eyeHeight) / distance : undefined;
  const aim = { yaw: Math.atan2(dx, -dy), ranged, ...(slope !== undefined && { slope }) };
  return enemyConnects(state, enemy, aim) ? aim : null;
}

function enemyConnects(state: ExperimentalClockState, enemy: GameState['player'], aim: Windup) {
  const floor = getCurrentFloorState(state.game);
  if (aim.strike) return guardianContact(state.game, enemy, playerCenter(state), aim.strike, aim.yaw, aim.mark);
  if (aim.mark) {
    const { tiles, ground } = getCurrentFloorState(state.game).map;
    return inBlast(tiles, aim.mark, volley.blast, playerCenter(state), ground);
  }
  const shape = aim.ranged ? { reach: enemy.rangedRange ?? 0, halfAngle: 0 } : arcs.sword;
  const { tiles, ground } = floor.map;
  const pos = playerCenter(state);
  const lift = state.air ? state.air.foot - groundHeight(ground, pos) : 0;
  const target = { id: state.game.player.id, pos, lift };
  if (ground && aim.ranged && aim.slope !== undefined) {
    const distance = Math.hypot(target.pos.x - enemy.pos.x, target.pos.y - enemy.pos.y);
    const height = groundHeight(ground, enemy.pos) + eyeHeight + distance * aim.slope - groundHeight(ground, target.pos);
    if (height < lift || height > lift + 1.3 || !exposed(ground, enemy.pos, target.pos, eyeHeight, height)) return false;
  }
  return contacts(tiles, enemy.pos, aim.yaw, shape, [target], ground).length !== 0;
}

/** 경로 탐색은 거시 목적지만 정한다. 모서리와 먼저 출발한 몸체의 경로를 재검사한다. */
function pursuit(state: ExperimentalClockState, actor: GameState['player'], goal: GameState['player']['pos'], visible: boolean) {
  const floor = getCurrentFloorState(state.game);
  const lift = liftOf(state, actor);
  const occupied = floor.enemies.filter(e => e.hp > 0 && e.id !== actor.id);
  const path = findPath(actor.pos, goal, floor.map.width, floor.map.height, point => {
    const tile = floor.map.tiles[point.y]?.[point.x];
    return Boolean(tile && tile !== 'wall' && !occupied.some(other => sameCoord(other.pos, point)));
  }, floor.map.ground ? (from, to) => Boolean(waypoint(state.game, from, to, lift)) &&
    flyThrough(state, actor, from, to, lift, lift) : undefined);
  const player = playerCenter(state);
  const bodies = [player, ...occupied.map(other => enemyCenter(state, other))];
  const clear = (to: GameState['player']['pos']) => {
    const middle = waypoint(state.game, actor.pos, to, lift);
    return middle && flyThrough(state, actor, actor.pos, to, lift, lift) && !sameCoord(to, state.game.player.pos) && !occupied.some(e => sameCoord(e.pos, to)) &&
      !bodies.some(point => Math.hypot(middle.x - point.x, middle.y - point.y) < 2 * bodyRadius ||
        Math.hypot(to.x - point.x, to.y - point.y) < 2 * bodyRadius);
  };
  const to = path?.[0];
  if (to && clear(to)) return to;
  // 같은 인접 칸이라도 중심이 벽 쪽에 치우치면 거리가 길다. 실제로 가까워지는 옆 칸을 찾는다.
  if (!visible || (to ? !sameCoord(to, state.game.player.pos) : !actor.stature || !actor.flight)) return undefined;
  const distance = (point: GameState['player']['pos']) => Math.hypot(player.x - point.x, player.y - point.y);
  if (distance(actor.pos) <= arcs.sword.reach + bodyRadius) return undefined;
  return DIRECTIONS.map(dir => offsetCoord(actor.pos, dir))
    .filter(point => clear(point) && distance(point) < distance(actor.pos))
    .sort((a, b) => distance(a) - distance(b))[0];
}

function nextSchedule(state: ExperimentalClockState, schedule: EnemySchedule, actor: GameState['player'] | undefined,
  { sighting, notice, sound, facing }: Awareness, content: ContentPack): EnemySchedule {
  const sees = sighting && !sighting.impact && sighting.lostAt === undefined && sighting.at === state.timeMs;
  const rank = actor?.company?.rank;
  const support = schedule.support;
  const joining = support && actor && !sighting && support.until > state.timeMs && !sameCoord(support.pos, actor.pos) &&
    state.enemies.some(e => e.id === schedule.commander && e.rallyAt !== undefined) &&
    !getCurrentFloorState(state.game).enemies.some(e => sameCoord(e.pos, support.pos));
  const rallyAt = rank === 'captain' && sighting && sighting.lostAt === undefined &&
    (state.rules < 27 || !sighting.impact) ? schedule.rallyAt ?? state.timeMs : undefined;
  const leader = actor && sees ? officer(state, actor) : undefined;
  const common = { id: schedule.id, sighting, ...(facing !== undefined && { facing }), ...(notice && { notice }), ...(sound && !joining && { sound }), ...(rallyAt !== undefined && { rallyAt }),
    ...(leader && { commander: leader.id }), ...(joining && { support, commander: schedule.commander }) };
  if (schedule.phase === 'impact') {
    const lastStrike = schedule.windup?.strike ?? schedule.lastStrike;
    if (lastStrike && actor && giant(actor)) {
      const recovery = actor.bossPhase === 3 ? 1200 : 1450;
      return { ...common, phase: 'ready', at: state.timeMs + recovery, lastStrike };
    }
    const delay = rank && schedule.windup ? schedule.windup.mark ? 1800 : 950 : ENEMY_RECOVERY_MS;
    return { ...common, phase: 'ready', at: state.timeMs + delay };
  }
  let aim = state.rules >= 7 && !sees ? null : prepareEnemy(state, schedule.id, content);
  if (aim?.strike && aim.duration) {
    return { ...common, phase: 'impact', at: state.timeMs + aim.duration, windup: aim };
  }
  const flank = leader?.phase === '포위';
  const duration = !rank || !aim ? ENEMY_WINDUP_MS : aim.mark ? 1200 : aim.ranged ? flank ? 500 : 750
    : rank === 'shield' || rank === 'captain' ? 800 : flank ? 400 : 550;
  const at = state.timeMs + duration;
  if (aim && rank) {
    // 경고 시작과 타격을 함께 분산한다. 다른 부대의 숨은 행동으로 예고가 바뀌지 않는다.
    const busy = state.enemies.filter(entry => entry.windup &&
      getCurrentFloorState(state.game).enemies.some(e => e.id === entry.id && e.company?.band === actor?.company?.band));
    const blocked = busy.length >= 2 || busy.some(e => Math.abs(e.at - at) < 260 ||
      state.timeMs - (e.at - (e.windup?.duration ?? ENEMY_WINDUP_MS)) < 220);
    if (blocked || state.rules < 27 && leader?.phase === '측면 준비' || rank === 'bow' && flank && actor &&
      formationGoal(state, actor, sighting?.pos) !== sighting?.pos) aim = null;
    else aim = { ...aim, duration };
  }
  return { ...common, phase: 'impact', at: aim ? at : state.timeMs + ENEMY_WINDUP_MS,
    ...(state.rules >= 8 && schedule.from ? { from: schedule.from } : {}), windup: aim };
}

function applyEnemy(state: ExperimentalClockState, id: string, content: ContentPack, windup?: Windup | null): ExperimentalClockState {
  const phase = createEnemyTurnState(state.game);
  const index = phase.enemies.findIndex((enemy) => enemy.id === id);
  if (index < 0) return state;
  const actor = phase.enemies[index];
  if (!actor) return state;
  if (giant(actor)) {
    return windup?.strike && !isActorStunned(actor, content) && enemyConnects(state, actor, windup)
      ? applyVolleyHit(state, id, actor.name, strikes[windup.strike].power, content, windup.strike !== 'sweep') : state;
  }
  if (windup && actor.company && !isActorStunned(actor, content)) {
    if (windup.mark) return enemyConnects(state, actor, windup)
      ? applyVolleyHit(state, id, actor.name, volley.magic, content) : state;
    if (windup.ranged) return launchBolt(state, actor, windup.yaw, windup.slope ?? 0);
  }
  const direct = windup === undefined ? undefined : windup === null ? 'approach'
    : !enemyConnects(state, actor, windup) ? 'miss' : windup.ranged ? 'shoot' : 'melee';
  const warning = actor.pendingTelegraph;
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  const areaHit = state.rules >= 5 && warning
    ? inBlast(tiles, warning.targetPos, warning.radius, playerCenter(state), ground)
    : undefined;
  const entry = state.enemies.find(entry => entry.id === id);
  const seen = entry?.sighting;
  const search = entry && directional(state) ? investigate(entry, actor, getCurrentFloorState(state.game).map, state.timeMs) : undefined;
  const goal = entry?.support?.pos ?? entry?.sound?.pos ?? search ?? formationGoal(state, actor, seen?.pos) ??
    (directional(state) && actor.company && !sameCoord(actor.pos, actor.company.home) ? actor.company.home : undefined);
  // 격자 사거리 안에서도 높이나 실거리 때문에 쏠 수 없으면 다음 사선으로 전진한다.
  const reposition = state.rules >= 27 && actor.company?.rank === 'bow' && direct === 'approach' &&
    seen?.at === state.timeMs && !seen.impact && seen.lostAt === undefined && !prepareEnemy(state, id, content);
  const sight = state.rules >= 7 ? {
    visible: !reposition && seen?.at === state.timeMs && !seen.impact && seen.lostAt === undefined && goal === seen.pos, target: goal,
  } : undefined;
  const navigation = state.rules >= 6 ? {
    sight, route: (goal: GameState['player']['pos']) => pursuit(state, actor, goal, sight?.visible ?? true),
  } : undefined;
  const result = runSingleEnemyTurn(state.game, phase, index, content, 'normal', 'external', direct, areaHit, navigation);
  const walked = state.rules >= 6 && result.events.find(event => event.type === 'moved' && event.actorId === id);
  // 예고 지점이 점유되면 고정 순서로 인접한 착지면을 찾는다. 피해 중심은 바꾸지 않는다.
  const intended = actor.flight === 'dive' && warning && result.events.some(e => e.type === 'telegraph_executed')
    ? warning.targetPos : undefined;
  const diving = actor.flight === 'dive' && actor.stature;
  const landing = intended && (diving ? landingSite(state, actor, intended, true) : [intended, ...DIRECTIONS.map(dir => offsetCoord(intended, dir))].find(pos =>
    !sameCoord(pos, phase.player.pos) && !result.state.enemies.some(e => e.hp > 0 && sameCoord(pos, e.pos)) &&
    clearPath(tiles, actor.pos, pos) && exposed(ground, actor.pos, pos, 1.5 + eyeHeight, 0)));
  const settled = settleEnemyConsequences(state.game, landing || diving ? {
    ...result.state, enemies: result.state.enemies.map(e => {
      if (e.id !== id) return e;
      if (intended) return { ...e, pos: landing ?? e.pos,
        ...(diving && { cooldowns: { ...e.cooldowns, telegraph: landing ? 5 : 0 } }) };
      return e;
    }),
  } : result.state);
  const game = {
    ...openSanctum(fracture(settled.state, content)),
    eventLog: [...state.game.eventLog, ...result.events, ...settled.events],
  };
  const interrupted = game.status !== 'playing' || isActorStunned(game.player, content);
  // 직접 공격 뒤에만 반격할 시간을 준다. 추격과 예고·상태 틱은 기존 일정을 지킨다.
  const recovery = state.rules >= 2 && (direct === 'miss' || result.events.some(e => e.type === 'attacked' && e.attackerId === id))
    ? actor.company ? 880 : content.scenarios.get(game.scenarioId)?.adventureAttackRecoveryMs : undefined;
  return syncEnemySchedules(syncEnemyTimers(state, syncPlayerTimers(state, {
    ...state,
    game,
    enemies: walked ? state.enemies.map(e => e.id === id ? { ...e, from: actor.pos } : e)
      : recovery === undefined ? state.enemies
        : state.enemies.map(e => e.id === id ? { ...e, at: state.timeMs + recovery } : e),
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(
      state.game, game, game.eventLog.slice(state.game.eventLog.length),
    )],
    pendingAction: interrupted ? undefined : state.pendingAction,
    lastRangedOutcome: interrupted && state.pendingAction?.kind === 'ranged'
      ? { outcome: 'interrupted', timeMs: state.timeMs } : state.lastRangedOutcome,
    lastMeleeOutcome: interrupted && state.pendingAction?.kind === 'melee'
      ? { outcome: 'interrupted', timeMs: state.timeMs }
      : state.lastMeleeOutcome,
  })));
}

/** 재출현은 행동 처리가 끝난 뒤 현재 가시성으로 판정한다. */
function applyRespawnTick(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const result = maybeRespawnMinions(
    getCurrentFloorState(state.game), state.game.player, state.game.visible,
    state.game.scenarioId, content, state.game.rng, state.game.status,
  );
  const game = {
    ...state.game,
    rng: result.rng,
    floors: state.game.floors.map((floor, index) => index === state.game.currentFloor - 1 ? result.floor : floor),
  };
  return syncEnemySchedules(syncEnemyTimers(state, {
    ...state, game, respawnTickAt: state.timeMs + PLAYER_TICK_MS,
  }));
}

/** 예고의 각 단위는 적의 일반 행동 일정과 독립적으로 진행한다. */
function applyTelegraphTick(state: ExperimentalClockState, id: string, content: ContentPack): ExperimentalClockState {
  const after = applyEnemy(state, id, content);
  const actor = getCurrentFloorState(after.game).enemies.find(enemy => enemy.id === id);
  const pending = actor?.pendingTelegraph;
  const recovery = actor?.flight === 'dive' ? actor.stature ? 2050 : 1200 : ENEMY_RECOVERY_MS;
  return {
    ...after,
    enemyTimers: after.enemyTimers.map((timer) => timer.id === id
      ? { ...timer, telegraphAt: pending ? state.timeMs + PLAYER_TICK_MS : undefined }
      : timer),
    enemies: pending ? after.enemies : after.enemies.map((schedule) => schedule.id === id
      ? { id: schedule.id, phase: 'ready', at: state.timeMs + recovery, sighting: schedule.sighting }
      : schedule),
  };
}

/** 위치 보간이 필요한 것은 직전에 걸었던 적과 비행체뿐이다. 액터와 일정은 처치 후 순서가 다를 수 있다. */
function touchingEnemy(state: ExperimentalClockState, enemies: readonly GameState['player'][], from: Coord, to: Coord) {
  const walking = state.enemies.filter(e => e.from);
  return enemies.some(enemy => {
    if (enemy.hp <= 0) return false;
    const step = walking.find(e => e.id === enemy.id);
    const body = step || enemy.flight ? enemyCenter(state, enemy, step) : enemy.pos;
    const limit = separation(enemy.stature);
    if (Math.abs(body.x - to.x) >= limit || Math.abs(body.y - to.y) >= limit) return false;
    const distance = Math.hypot(body.x - to.x, body.y - to.y);
    // 머리 위를 스치는 강하 중에는 기존 겹침에서 멀어지는 걸음을 허용한다.
    if (enemy.stature && enemy.flight && (liftOf(state, enemy) > 1.3 ||
      distance >= Math.hypot(body.x - from.x, body.y - from.y))) return false;
    return distance < limit;
  });
}

function applyMotion(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const stunned = isActorStunned(state.game.player, content);
  const input = stunned ? undefined : state.steering;
  if (!input && !state.air) return { ...state, steering: undefined };
  const from = state.position ?? state.game.player.pos;
  const floor = getCurrentFloorState(state.game);
  const ground = floor.map.ground;
  const ledge = content.scenarios.get(state.game.scenarioId)?.adventureCourse !== undefined;
  const foot = state.air?.foot ?? groundHeight(ground, from);
  const at = state.timeMs + motionMs;
  const steering = input && { ...input, at };
  const movement = state.air?.launch !== undefined ? drift(state.air.launch, input?.yaw) : input && { yaw: input.yaw, scale: state.sneakHeld && !state.air ? sneakScale : 1 };
  let position = movement ? stride(state.game, from, movement.yaw, ledge ? foot : undefined, movement.scale) : from;
  if (state.rules >= 6 && touchingEnemy(state, floor.enemies, from, position)) position = from;
  const level = groundHeight(ground, position);
  if (ledge && !state.air && foot - level > .5 && input &&
    Math.cos(input.yaw - (state.gaze?.yaw ?? 0)) < -1e-8) return { ...state, steering };
  // 단차를 벗어난 시각부터 고정된 물리 간격으로 중력 14칸/초²을 적분한다.
  let air = state.air;
  const climb = state.gripEnabled && air && mantle(state, from, air, input?.yaw, stunned);
  if (climb) {
    position = climb.position;
    air = climb.air;
  } else if (air) {
    const dt = motionMs / 1000;
    const velocity = air.speed - 14 * dt;
    const speed = Math.abs(velocity) < 1e-9 ? 0 : velocity;
    const height = foot + (speed + air.speed) * dt / 2;
    const ceiling = ground?.[cell(position).y]?.[cell(position).x]?.ceiling;
    const top = ceiling == null ? Infinity : ceiling - 1.3;
    const nextFoot = Math.min(height, top);
    air = nextFoot > level + 1e-9 ? { ...air, foot: nextFoot, speed: height >= top ? 0 : speed, at } : undefined;
  } else if (ledge && foot - level > .25) air = { foot, speed: 0, at, graceUntil: state.timeMs + 100 };
  const next = { ...state, position, steering, ...(ledge && { air }) };
  const to = cell(position);
  if (sameCoord(to, state.game.player.pos) && (!state.air || air)) return next;
  const game = crossCell(state.game, to, Boolean(air));
  const events = game.eventLog.slice(state.game.eventLog.length);
  return syncPlayerTimers(state, {
    ...next, game,
    publicEvents: [...state.publicEvents, ...publicExperimentalEvents(state.game, game, events)],
  });
}

/** 준비 경계마다 최신 시선으로 한 발만 시작한다. 활은 즉발하고 근접·주문은 기존 준비를 유지한다. */
function firePrimary(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const released = { ...state, primaryHeld: undefined };
  if (!state.gaze || state.air?.grip || state.queued || state.pendingAction) return released;
  const { yaw, pitch } = state.gaze;
  const kind = primaryAttack(state.game.classId).kind;
  const intent: Direct = kind === 'ranged' ? { kind: 'aim', attack: 'shoot', yaw, pitch }
    : kind === 'spell' ? { kind: 'aim', attack: 'skill', skillId: basicSpell(state.game.classId) ?? 'firebolt', yaw, pitch }
      : { kind: 'aim', attack: 'melee', yaw };
  const request = submitClockIntent(state, intent, content);
  if (!request.ok) return released;
  if (intent.attack !== 'shoot') return request.state;
  const path = projectilePath(observeExperimentalClock(state, content).observation, intent);
  if (!path) return released;
  const { origin, height, distance } = path;
  const at = state.timeMs;
  const instant: ExperimentalClockState = { ...request.state,
    pendingAction: { kind: 'ranged', intent, start: at, impactAt: at },
    shot: { at, origin, height, distance, yaw, pitch },
  };
  return recordStep(instant, applyPlayerImpact(instant, content), content);
}

/** 누른 상태는 예약과 달리 이동 경계를 넘어 유지한다. 연타와 해제는 이미 시작된 주기를 바꾸지 않는다. */
export function holdPrimary(state: ExperimentalClockState, down: boolean, content: ContentPack) {
  if (state.rules < 19) return state;
  if (!down) return { ...state, primaryHeld: undefined };
  if (state.paused || state.game.status !== 'playing' || state.game.pendingBossReward || state.air?.grip ||
    state.queued || state.primaryHeld || isActorStunned(state.game.player, content)) return state;
  const held = { ...state, primaryHeld: true };
  return state.timeMs < state.playerReadyAt ? held : firePrimary(held, content);
}

/** 10ms 이동마다 전원 일정을 정렬하지 않는다. 동시 사건은 기존의 종류·ID 순서로 비교한다. */
function nextEvent(state: ExperimentalClockState) {
  let next = { at: state.resourceTickAt, priority: 0, id: '' };
  function consider(at: number | undefined, priority: number, id = '') {
    if (at === undefined || at > next.at) return;
    if (at < next.at || priority < next.priority || priority === next.priority && id.localeCompare(next.id) < 0) {
      next = { at, priority, id };
    }
  }
  if (directional(state)) consider(state.timeMs + sampleMs - state.timeMs % sampleMs, -1);
  for (const timer of state.statusTicks) consider(timer.at, 0);
  for (const timer of state.cooldownTicks) consider(timer.at, 0);
  consider(state.air?.at ?? state.steering?.at, 2);
  consider(state.pendingAction?.impactAt, 3);
  if (state.bolts) for (const bolt of state.bolts) consider(bolt.at, 4);
  consider(state.pulse?.at, 4);
  for (const timer of state.enemyTimers) {
    consider(timer.regenAt, 1, timer.id);
    consider(timer.queenRegenAt, 1, timer.id);
    consider(timer.stunImmunityAt, 1, timer.id);
    for (const tick of timer.statusTicks) consider(tick.at, 1, timer.id);
    for (const tick of timer.cooldownTicks) consider(tick.at, 1, timer.id);
    consider(timer.telegraphAt, 4, timer.id);
  }
  for (const enemy of state.enemies) consider(enemy.at, enemy.phase === 'impact' ? 5 : 6, enemy.id);
  consider(state.respawnTickAt, 7);
  if (state.queued) consider(Math.max(state.timeMs, state.playerReadyAt), 8);
  if (state.primaryHeld) consider(Math.max(state.timeMs, state.playerReadyAt), 9);
  return next;
}

/** 논리 시각을 정수 ms로만 전진한다. 같은 시각은 직전 구간의 노출, 플레이어 틱, 적 틱, 이동, 플레이어 효과, 예고, 적 효과, 적 준비, 재출현, 예약 입력, 기본 공격 반복 순이며 각 단계는 ID 순이다. */
export function advanceExperimentalClock(
  initial: ExperimentalClockState,
  targetMs: number,
  content: ContentPack,
): { readonly ok: true; readonly state: ExperimentalClockState } | { readonly ok: false; readonly reason: TimeRejection } {
  if (!Number.isSafeInteger(targetMs) || targetMs < initial.timeMs ||
    targetMs > Number.MAX_SAFE_INTEGER - ENEMY_READY_MS) return { ok: false, reason: 'invalid_time' };
  if (targetMs - initial.timeMs > 60_000) return { ok: false, reason: 'time_budget' };
  if (initial.paused || initial.game.pendingBossReward || initial.game.status !== 'playing') return { ok: true, state: initial };
  let state = initial;
  while (!state.paused && state.game.status === 'playing' && !state.game.pendingBossReward) {
    const next = nextEvent(state);
    if (next.at > targetMs) break;
    const previousGame = state.game;
    const wasAirborne = state.air;
    state = { ...state, timeMs: next.at };
    const before = state;
    if (next.priority === -1) {
      state = sampleWatches(state);
    } else if (next.priority === 0) {
      state = applyPlayerTick(state, content);
    } else if (next.priority === 1) {
      state = applyEnemyTick(state, next.id, content);
    } else if (next.priority === 2) {
      state = applyMotion(state, content);
    } else if (next.priority === 3) {
      state = applyPlayerImpact(state, content);
    } else if (next.priority === 4 && !next.id) {
      state = state.bolts ? advanceBolts(state, playerCenter(state), content) : tickPulse(state, playerCenter(state), content);
    } else if (next.priority === 4) {
      state = applyTelegraphTick(state, next.id, content);
    } else if (next.priority === 9) {
      state = firePrimary(state, content);
    } else if (next.priority === 8) {
      state = startQueuedIntent(state, content);
    } else if (next.priority === 7) {
      state = applyRespawnTick(state, content);
    } else {
      const schedule = state.enemies.find((entry) => entry.id === next.id);
      if (!schedule) continue;
      const actor = getCurrentFloorState(state.game).enemies.find(enemy => enemy.id === next.id);
      // 고정된 광역 예고를 소화하는 동안에는 다음 추격 목표를 갱신하지 않는다.
      const memory = actor && !actor.pendingTelegraph ? observePrey(state, actor, schedule) : schedule;
      const replacement = nextSchedule(state, schedule, actor, memory, content);
      const { sighting } = replacement;
      state = { ...state, enemies: state.enemies.map((entry) => entry.id === next.id ? replacement : entry) };
      if (state.rules >= 27 && actor && replacement.rallyAt !== undefined && schedule.rallyAt === undefined &&
        sighting && !sighting.impact && sighting.lostAt === undefined && sighting.at === state.timeMs) {
        state = rally(state, actor, sighting.pos, (ally, pos) => Boolean(pursuit(state, ally, pos, false)));
      }
      if (schedule.phase === 'impact' && !actor?.pendingTelegraph) state = applyEnemy(state, next.id, content, schedule.windup);
    }
    // 즉발 사격은 입력 시점에도 가능해 firePrimary에서 직접 기록한다.
    if (next.priority !== 9) state = recordStep(before, state, content);
    if (!state.air && (wasAirborne || previousGame.currentFloor !== state.game.currentFloor || !sameCoord(previousGame.player.pos, state.game.player.pos))) {
      if (state.rules >= 29 && previousGame.currentFloor === state.game.currentFloor) {
        state = makeSound(state, playerCenter(state), wasAirborne ? 'landing' : sneaking(state) ? 'quiet' : 'run', enemyCenter);
      }
      if (state.rules >= 10 && state.game.status === 'playing' && !state.game.pendingBossReward) {
        state = collectOnEntry(state, content);
      }
      const trail = state.trail ?? [{ depth: previousGame.currentFloor, ...previousGame.player.pos }];
      const depth = state.game.currentFloor;
      if (!trail.some(p => p.depth === depth && sameCoord(p, state.game.player.pos))) {
        state = { ...state, trail: [...trail, { depth, ...state.game.player.pos }] };
      }
    }
    if (!state.air && wasAirborne?.bufferUntil !== undefined && wasAirborne.bufferUntil >= state.timeMs) {
      const takeoff = jumpInput({ ...state, jumpHeld: undefined }, true, content);
      state = { ...takeoff, jumpHeld: state.jumpHeld };
    }
    if (state.queued && (state.game.status !== 'playing' || state.game.pendingBossReward ||
      isActorStunned(state.game.player, content) || state.game.currentFloor !== state.queued.floor ||
      !sameCoord(state.game.player.pos, state.queued.origin))) state = cancelClockIntent(state);
  }
  return { ok: true, state: !state.paused && state.game.status === 'playing' && !state.game.pendingBossReward ? { ...state, timeMs: targetMs } : { ...state, steering: undefined, primaryHeld: undefined, sneakHeld: undefined } };
}
