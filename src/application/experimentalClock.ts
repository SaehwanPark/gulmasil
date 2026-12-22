import { bowSignal, breakAim, engagedByBow, prepareLongbow } from './longbow.ts';
import { advanceDraw, drawCenter, drawWarning, planDraw, type Draw } from './draw.ts';
import { barrierId, directions, nextPattern, patterns, planBarrage, visibleBarrage, type Barrage, type Pattern } from './barrage.ts';
import { prepareRevenge, provoke, releaseFeud, revengeContact, type Feud } from './retaliation.ts';
import { tickFlames, type Flames } from './breath.ts';
import { advanceWyvern, blocksWyvern, syncGlide, visibleFire, wyvernPose, wyvernView, type Wyvern } from './wyvern.ts';
import { advanceTo, silk, webbed, type Web } from './web.ts';
import { patrolAt } from './mixedFields.ts';
import { introduce } from './encounterForms.ts';
import { forms, wingOf } from '../engine/stature.ts';
import { usesFieldKit } from '../content/heroes.ts';
import { bearing, directional, guardYaw, investigate, sampleMs, struck, watch, witnesses } from './sentry.ts';
import { attackSound, makeSound, perceive, pursuing, reaction, searchMs, sneaking, sneakScale, type Awareness, type Sighting } from './awareness.ts';
import { assign, basicSpell, beltView, initialLoadout, syncLoadout, type Assignment, type Loadout } from './loadout.ts';
import { poiseMs, pressAttack, pushPath, staggerMs } from './pressure.ts';
import { campaignCombat, currentClockRules, usesFalloff, usesPressure, type ClockRules, type CombatTrial } from './clockRules.ts';
import {
  activeGuard,
  activeRiposteUntil,
  adjustEnemyTurnWithGuard,
  applyRiposteBonus,
  createGuardState,
  guardEffectOf,
  guardStyleForSkill,
  guardTiming,
  type GuardAttackKind,
  type GuardState,
} from './guard.ts';
import { dashSpecOf, movePlayerDash, resolvePlayerDash, staggerDashTargets } from './playerDash.ts';
import { applyExtraMeleeHit, applySkillDamageModifiers, executeMultiHitSkill, multiHitSpecOf } from './flurry.ts';
import { applyAdventureClassStats, applyClassActionSynergy } from './rebalance.ts';
import { fracture, giant, guardianAim, guardianContact, strikes, type Strike } from './guardian.ts';
import { circle, flyThrough, landingSite, liftOf } from './soar.ts';
import { formationGoal, officer, orderPhase, rally, releaseOrders } from './orders.ts';
import { attackDelay, shootsArrow, advanceBolts, applyVolleyHit, launchBolt, visibleBolts, volley, type Bolt } from './volley.ts';
import { recordCombat, type CombatEntry } from './combatTimeline.ts';
import { openSanctum } from './heart.ts';
import { activeCourse, arriveRoute, fieldCompanies, hallTransition, isRoute, onward, startRoute } from './stroll.ts';
import { enterStreet, lowerBridge } from './streets.ts';
import { pulseView, tickPulse, type Pulse } from './pulse.ts';
import { courtLandmarks, enterCourt, ringBell } from './court.ts';
import { holdMs, mantle } from './mantle.ts';
import { drift, jumpInput, verticalMovement, type Air } from './jump.ts';
import { enterLedge } from './ledge.ts';
import { lowerStairs } from './rooms.ts';
import { campaignMap, journal, routeGraph } from './journal.ts';
import { supportsMode } from './scenarioAccess.ts';
import { startVillage } from './village.ts';
import { enterExpedition } from './expedition.ts';
import { collectOnEntry, primaryAttack, upgrade } from './clockLoot.ts';
import { previewSkill } from './skillPreview.ts';
import { exposed, eyeHeight, groundHeight, type Ground } from '../engine/elevation.ts';
import { visibleSamples, sightLane } from './distantBodies.ts';
import { contactDistance, enemyScale, projectilePath } from './projectile.ts';
import { arcs, clearPath, contacts, inBlast, type Direct } from './direct.ts';
import { bodyRadius, cell, crossCell, follow, motionMs, pursuitGap, separation, stride, waypoint } from './motion.ts';
import type { ContentPack } from '../content/schema.ts';
import { clockMovement, projectObservation } from './session.ts';
import { publicExperimentalEvents } from './experimentalObservation.ts';
import { queenRegeneration } from '../engine/enemyTurn.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import { directionBetween, findPath } from '../engine/pathfinding.ts';
import { barrierBlock, isActorStunned, regenerateTurnResources, tickActorStatusesDetailed, tickSelectedCooldowns } from '../engine/tactics.ts';
import {
  applyAttackEffects, applyPlayerAction,
  createEnemyTurnState,
  experienceProgress,
  getCurrentFloorState,
  MAX_INVENTORY_SIZE,
  maybeRespawnMinions,
  resolveInfighting,
  runSingleEnemyTurn,
  settleEnemyConsequences,
  tickSingleEnemy,
} from '../engine/step.ts';
import { DIRECTIONS, offsetCoord, sameCoord, type Actor, type Coord, type Direction, type GameAction, type GameState, type ItemInstance, type GameEvent, type RejectionReason } from '../engine/types.ts';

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
  katana: { windup: 165, total: 520 },
  heavy: { windup: 360, total: 900 },
};

/** 무기 정의의 근접 동작을 우선하고 누락 시 단검·카타나와 일반 검으로 구분한다. */
function meleeStyle(weapon: ItemInstance | null, content: ContentPack) {
  return (weapon && content.items.get(weapon.defId)?.meleeStyle) ??
    (weapon?.weaponType === 'dagger' ? 'dagger' : weapon?.weaponType === 'katana' ? 'katana' : 'sword');
}

/** 기본 근접 공격 시작 기준 시간(ms)과 부채꼴 반각(rad). 장착 전후에 같은 판정표를 쓴다. */
function meleeProfile(style: keyof typeof meleeTimes) {
  const { windup, total } = meleeTimes[style];
  return { style, ...arcs[style], impactMs: windup, cycleMs: total };
}

const PLAYER_TICK_MS = 600;

type Windup = { readonly draw?: Draw | undefined; readonly barrage?: Barrage | undefined; readonly reprisal?: true | undefined; readonly second?: true | undefined; readonly rush?: number | undefined; readonly web?: true | undefined; readonly strike?: Strike | undefined; readonly mark?: Coord | undefined; readonly duration?: number | undefined; readonly slope?: number | undefined; readonly yaw: number; readonly ranged: boolean };
type EnemySchedule = Awareness & {
  readonly drawingBow?: true | undefined;
  readonly feud?: Feud | undefined;
  readonly wyvern?: Wyvern | undefined;
  readonly staggerAt?: number | undefined;
  readonly recoveryYaw?: number | undefined;
  readonly barrageRecovery?: true | undefined;
  readonly lastPattern?: Pattern | undefined;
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
  | { readonly kind: 'move'; readonly dir: Direction; readonly slowed?: true | undefined; readonly impactAt: number }
  | { readonly kind: 'melee'; readonly targetId: string; readonly impactAt: number };
type AttackOutcome = { readonly outcome: NonNullable<CombatEntry['attack']>['outcome']; readonly timeMs: number };
type MoveRejection = RejectionReason | 'unavailable' | 'busy' | 'blocked' | 'unsupported';
type PlayerTimer = { readonly id: string; readonly at: number };
type EnemyTimer = { readonly id: string; readonly regenAt: number | undefined; readonly telegraphAt: number | undefined; readonly queenRegenAt: number | undefined; readonly stunImmunityAt: number | undefined; readonly statusTicks: readonly PlayerTimer[]; readonly cooldownTicks: readonly PlayerTimer[] };
type TimeRejection = 'invalid_time' | 'time_budget';

/** 실험 전용 권위 상태. 플레이어 관찰에는 적 일정이 포함되지 않는다. */
export interface ExperimentalClockState {
  readonly trial?: CombatTrial;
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
  readonly webs?: readonly Web[] | undefined;
  readonly bolts?: readonly Bolt[] | undefined;
  readonly flames?: Flames | undefined;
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
  readonly guard?: GuardState | undefined;
  readonly riposteUntil?: number | undefined;
  readonly lastMovedAt?: number | undefined;
  readonly enemies: readonly EnemySchedule[];
  readonly enemyTimers: readonly EnemyTimer[];
}

/** 정지와 보상 선택 중에는 시선으로 새로운 정보를 얻지 못한다. */
export function turnView(state: ExperimentalClockState, yaw: number, pitch: number): ExperimentalClockState {
  if (state.rules < 15 || state.paused || state.game.pendingBossReward || state.game.status !== 'playing' ||
    !Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(pitch) > 1.25) return state;
  return { ...state, gaze: { yaw, pitch } };
}

/** 첫 입장과 층 이동에 맞춘 시선 각도를 라디안으로 구한다. 수호자 정보는 공개하지 않는다. */
function entryGaze(game: GameState, first: boolean, rules: ClockRules) {
  const floor = getCurrentFloorState(game);
  const intro = first && !isRoute(game.scenarioId) && floor.enemies.find(e => e.form && game.visible[e.pos.y]?.[e.pos.x]);
  if (intro) {
    const dx = intro.pos.x - game.player.pos.x, north = game.player.pos.y - intro.pos.y;
    // 열린 현관은 여섯 칸이다. 낮은 몸체보다 앞의 바닥을 겨누지 않도록 첫 화살을 몸통 높이에 맞춘다.
    const aim = rules >= 59 && game.classId === 'ranger' && intro.form === 'hound';
    return { yaw: Math.atan2(dx, north),
      pitch: aim ? Math.atan2(forms.hound.height / 2 - eyeHeight, Math.hypot(dx, north)) : -.17 };
  }
  const ranged = game.classId === 'ranger' || game.classId === 'pyromancer';
  const yaw = first ? (floor.map.ground || ranged ? 0 : -Math.PI / 4) : game.player.pos.y > 6 ? 0 : Math.PI;
  // 첫 시선에는 수호자의 윤곽만 담는다. 이름과 단계는 실제로 관찰할 때 공개한다.
  const keeper = floor.gateBossId && floor.enemies.find(
    /** 처음 올려다볼 높이를 결정하는 문지기 체형만 조회한다. */
    e => e.id === floor.gateBossId)?.stature;
  const pitch = keeper === 'heart' ? .28 : keeper === 'shrine' ? .11 : keeper === 'gallery' ? .41
    : floor.map.ground && floor.isHub ? .09 : -.11;
  return { yaw, pitch };
}

/** 논리 시각 0에서 현재 상태와 기술·적 일정을 초기화한다. 규칙 버전은 이후 저장·재생에도 유지한다. */
export function createExperimentalClock(game: GameState, rules: ClockRules = currentClockRules): ExperimentalClockState {
  const adjustedGame = applyAdventureClassStats(game, rules);
  const initial: ExperimentalClockState = {
    loadout: initialLoadout(adjustedGame),
    game: {
      ...adjustedGame,
      ...(rules >= 10 && { unlimitedInventory: true }),
      replayDepthItems: rules < 38 && adjustedGame.visitedNodeIds ? true : undefined,
    },
    rules,
    ...(rules >= 15 && { gaze: entryGaze(game, true, rules) }),
    frozen: [],
    publicEvents: publicExperimentalEvents(game, game, game.eventLog),
    timeMs: 0,
    paused: false,
    playerReadyAt: 0,
    resourceTickAt: PLAYER_TICK_MS,
    respawnTickAt: getCurrentFloorState(game).respawnEnabled ? PLAYER_TICK_MS : undefined,
    statusTicks: [...new Set(game.player.statuses.map(
      /** 첫 틱을 예약할 플레이어의 활성 상태를 식별한다. */
      (status) => status.statusId))]
      .map(/** 시작 시 보유한 상태를 첫 자원 틱과 같은 시각에 예약한다. */ (id) => ({ id, at: PLAYER_TICK_MS })),
    cooldownTicks: Object.entries(game.player.cooldowns)
      .filter(/** 이미 사용할 수 있는 기술은 대기 시간표에서 뺀다. */ ([, value]) => value > 0)
      .map(/** 남은 대기 시간이 있는 기술의 첫 틱을 예약한다. */ ([id]) => ({ id, at: PLAYER_TICK_MS })),
    enemyTimers: [],
    queued: undefined,
    pendingAction: undefined,
    lastRangedOutcome: undefined,
    lastMeleeOutcome: undefined,
    enemies: getCurrentFloorState(game).enemies
      .filter(/** 층에 살아 있는 적에게만 행동 기회를 부여한다. */ (enemy) => enemy.hp > 0)
      .map(/** 모든 시작 적을 같은 준비 시각에서 출발시킨다. */ (enemy) => ({ id: enemy.id, phase: 'ready', at: ENEMY_READY_MS })),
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
  return createExperimentalClock(rules >= 13 ? introduce(enterExpedition(startVillage(game, pack), pack, rules), pack, rules) : game, rules);
}

type Observation = ReturnType<typeof projectObservation>;

/** 단일 대상만 ID에 묶는다. 광역 지점은 적이 이동해도 따라가면 안 된다. */
function rangedChoices(observation: Observation) {
  const choices: RangedIntent[] = [];
  for (const { action } of observation.legalActions) {
    if (action.type !== 'shoot' && action.type !== 'use_skill') continue;
    const pos = action.target;
    if (!pos) continue;
    const target = observation.visibleEnemies.find(
      /** 행동이 가리킨 칸에서 관찰 가능한 적을 찾는다. */
      enemy => sameCoord(enemy.pos, pos));
    if (!target) continue;
    if (action.type === 'shoot') choices.push({ kind: 'shoot', targetId: target.id });
    else if (observation.skills.some(
      /** 범위나 자신을 조준하는 기술을 단일 표적 선택에서 제외한다. */
      sk => sk.id === action.skillId && sk.target !== 'self' && !sk.aoe)) {
      choices.push({ kind: 'skill', skillId: action.skillId, targetId: target.id });
    }
  }
  return choices;
}

/** 시전 순간의 장착 기술과 시야로 명령을 재검사한다. 대상이 유효하지 않으면 undefined이고 재사용 시간은 외부 시계가 맡는다. */
function rangedAction(state: ExperimentalClockState, intent: RangedIntent | CastIntent, content: ContentPack) {
  const { game } = state;
  if (intent.kind === 'cast' || intent.kind === 'self') {
    const skill = content.skills.get(intent.skillId);
    if (!skill || !game.player.skills.includes(skill.id)) return undefined;
    if (intent.kind === 'cast') {
      if (!skill.aoe || skill.target === 'self' || !game.visible[intent.target.y]?.[intent.target.x]) return undefined;
    } else if (skill.target !== 'self') return undefined;
    return applyPlayerAction(game, {
      type: 'use_skill', skillId: skill.id, target: intent.kind === 'cast' ? intent.target : undefined,
    }, content, 'normal', 'external', { barrierId: barrierId(state) });
  }
  const observation = projectObservation(game, content);
  const target = observation.visibleEnemies.find(
    /** 예약 때의 좌표 대신 현재 보이는 동일 개체를 찾는다. */
    enemy => enemy.id === intent.targetId);
  if (!target) return undefined;
  if (intent.kind === 'skill' && !observation.skills.some(/** 선택한 기술을 적 하나에 직접 사용할 수 있는지 확인한다. */ sk =>
    sk.id === intent.skillId && sk.target !== 'self' && !sk.aoe)) return undefined;
  return applyPlayerAction(game, intent.kind === 'shoot'
    ? { type: 'shoot', target: target.pos }
    : { type: 'use_skill', skillId: intent.skillId, target: target.pos }, content, 'normal', 'external', { barrierId: barrierId(state) });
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
    1 - (move.impactAt - state.timeMs) / (move.slowed ? 167 : MOVE_IMPACT_MS));
}

/** 경고에는 비공개 출발·도착 좌표나 타격 기록을 담지 않는다. */
function publicAim({ draw: _draw, ...aim }: Windup) {
  return aim;
}

/** 규칙 8은 다음 준비 중에도 직전 추격을 계속하고 효과 시점에 도착한다. */
function enemyProgress(state: ExperimentalClockState, step: EnemySchedule, actor: GameState['player']) {
  const elapsed = state.timeMs - step.at;
  if (step.staggerAt !== undefined && state.timeMs - step.staggerAt < staggerMs) {
    return Math.min(1, (state.timeMs - step.staggerAt) / 150);
  }
  if (actor.form) {
    if (step.windup?.rush) return Math.min(1, 1 + elapsed / 160);
    if (step.recoveryYaw !== undefined) return Math.min(1, (elapsed + forms[actor.form].recovery) / 170);
    return step.phase === 'ready' ? 1 + elapsed / 260 : 1;
  }
  if (state.rules < 8) return Math.min(1, (elapsed + ENEMY_RECOVERY_MS) / LEGACY_STRIDE_MS);
  const remaining = step.phase === 'ready' ? ENEMY_WINDUP_MS : 0;
  if (step.windup?.duration) return Math.min(1, 1 + (elapsed + step.windup.duration - ENEMY_WINDUP_MS) / stepMs.enemy);
  return 1 + (elapsed - remaining) / stepMs.enemy;
}

/** 이동 진행률과 비행 높이에 맞춰 지금 판정할 몸체 중심을 구한다. */
function enemyCenter(state: ExperimentalClockState, actor: GameState['player'], candidate?: EnemySchedule) {
  if (actor.form === 'wyvern') return wyvernPose(state, actor).pos;
  const step = candidate?.id === actor.id ? candidate : state.enemies.find(
    /** 넘겨받은 일정이 다른 개체의 것이면 해당 적의 일정을 조회한다. */
    e => e.id === actor.id);
  if (step?.windup?.draw) return drawCenter(step.windup.draw);
  const lift = liftOf(state, actor);
  const travelLift = wingOf(actor)?.motion === 'step' ? wingOf(actor)?.lift : lift;
  const pos = step?.from ? follow(state.game, step.from, actor.pos, enemyProgress(state, step, actor), travelLift) : actor.pos;
  return circle(state, actor, pos, lift);
}

/** 관문 자체가 미탐험이어도 탑 꼭대기까지 열린 경우에만 원경을 공개한다. */
function visibleKeep(state: ExperimentalClockState) {
  const floor = getCurrentFloorState(state.game);
  const { ground, tiles } = floor.map;
  if (!ground) return undefined;
  const gate = floor.portals?.find(/** 먼 곳에서도 탑 윤곽을 보여 줄 관문을 찾는다. */ portal => portal.landmark === 'keep');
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
  return floor.enemies.flatMap(/** 근거리에서 식별한 적은 제외하고 시선이 닿은 생존 개체만 원경 표본을 만든다. */ enemy => {
    if (enemy.hp <= 0 || known.has(enemy.id)) return [];
    const pos = enemyCenter(state, enemy);
    const foot = groundHeight(floor.map.ground, pos) + liftOf(state, enemy);
    const outline = { pos, foot, ...(enemy.form && { form: enemy.form }), scale: enemyScale(enemy),
      ...(enemy.form === 'wyvern' && { facing: wyvernPose(state, enemy).yaw }) };
    const samples = visibleSamples(floor.map, origin, gaze, outline, state.air?.foot);
    if (!samples.length) return [];
    const schedule = enemy.form === 'longbow' ? state.enemies.find(e => e.id === enemy.id) : undefined;
    return [{ id: enemy.id, outline: { ...outline, ...(schedule && {
      facing: schedule.recoveryYaw ?? guardYaw(floor.map, enemy, schedule),
    }) }, samples }];
  });
}

/** 원거리 피격 이후 아직 끝나지 않은 수색의 종료 시각을 밀리초로 반환한다. */
function searchDeadline(state: ExperimentalClockState) {
  if (state.rules < 17 || state.distantHitAt === undefined) return undefined;
  const until = state.distantHitAt + searchMs;
  return state.timeMs < until ? until : undefined;
}

/** 명령 경계에서도 화면과 같은 목격·사격 단서로 원거리 교전을 판정한다. */
function rangedThreat(state: ExperimentalClockState) {
  if (searchDeadline(state)) return true;
  if (state.rules < 55) return false;
  const player = playerCenter(state);
  const bolts = visibleBolts(state, player);
  return Boolean(campaignCombat(state.game.scenarioId, state.rules) && bolts?.length) || engagedByBow({ bow: bowSignal(state, player), bolts });
}

/** 칸 시야와 현재 눈높이에서 보간한 몸체까지의 차폐를 함께 검사한다. */
function visibleBody(state: ExperimentalClockState, enemy: GameState['player'], ground: Ground | undefined) {
  const pos = enemyCenter(state, enemy);
  const tile = cell(pos);
  const origin = playerCenter(state);
  const eye = eyeHeight + (state.air ? state.air.foot - groundHeight(ground, origin) : 0);
  const height = (enemy.form ? forms[enemy.form].height : 1.29 * (enemy.stature ? enemyScale(enemy) : 1)) + liftOf(state, enemy);
  if (!state.game.visible[tile.y]?.[tile.x] || !exposed(ground, origin, pos, eye, height)) return false;
  // 보행면이 없는 평면에서는 모서리로 본 적을 자동 조준 후보에서만 제외하는 기존 계약을 따른다.
  if ((!ground || state.rules < 71) && enemy.form !== 'longbow') return true;
  const map = getCurrentFloorState(state.game).map;
  if (clearPath(map.tiles, origin, pos)) return true;
  // 격자는 두 방향 중 하나만 열려도 보인다. 실제 몸체까지 전부 가린 기둥 너머의 이름은 공개하지 않는다.
  if (enemy.form === 'longbow') return false;
  return visibleSamples(map, origin, null, {
    pos, form: enemy.form, foot: groundHeight(ground, pos) + liftOf(state, enemy), scale: enemyScale(enemy),
  }, state.air?.foot).length > 0;
}

/** 전투 직전 몸체가 시야에 있었던 대상만 처치나 이동 직후에도 식별할 수 있다. */
function identifiedBodies(state: ExperimentalClockState) {
  const { enemies, map } = getCurrentFloorState(state.game);
  return new Set([state.game.player.id, ...enemies.filter(enemy =>
    state.game.visible[enemy.pos.y]?.[enemy.pos.x] && visibleBody(state, enemy, map.ground)).map(enemy => enemy.id)]);
}

/** 입체 지형은 칸이 보여도 몸체가 가려질 수 있다. 기존 기록은 원래의 칸 기준을 유지한다. */
function visibleEvents(state: ExperimentalClockState, game: GameState, events: readonly GameEvent[]) {
  const check = state.rules >= 59 && getCurrentFloorState(state.game).map.ground &&
    events.some(e => 'actorId' in e || 'targetId' in e || 'bossId' in e);
  return publicExperimentalEvents(state.game, game, events, check ? identifiedBodies(state) : undefined);
}

/** 모험의 정비는 현재 몸체와 같은 시야를 따른다. 효과 시점에도 다시 계산한다. */
function upkeepAction(state: ExperimentalClockState, action: GameAction, content: ContentPack) {
  if (state.rules < 75) return applyPlayerAction(state.game, action, content);
  const { map, enemies } = getCurrentFloorState(state.game);
  const enemyInSight = enemies.some(enemy => enemy.hp > 0 &&
    (enemy.form === 'wyvern' || state.game.visible[enemy.pos.y]?.[enemy.pos.x]) && visibleBody(state, enemy, map.ground));
  return applyPlayerAction(state.game, action, content, 'normal', 'classic', { enemyInSight });
}

/** 현재 공개 관찰만 반환하며 미인지 적과 그 행동 시각을 노출하지 않는다. */
export function observeExperimentalClock(state: ExperimentalClockState, content: ContentPack) {
  const observation = projectObservation(state.game, content, undefined, clockMovement(state.rules));
  const scenario = content.scenarios.get(state.game.scenarioId);
  const course = activeCourse(scenario, state.game.currentFloor);
  const node = scenario?.graph?.nodes.find(/** 관찰 중인 노드의 설정만 가져온다. */ entry => entry.id === observation.currentNodeId);
  const routes = scenario?.graph ? routeGraph(state.game) : [];
  const attackKind = primaryAttack(observation.classId).kind;
  const powers = { melee: observation.effectiveMeleePower, ranged: observation.effectiveRangedPower, spell: observation.effectiveSpellPower };
  const conquered = new Set(scenario?.graph?.nodes.flatMap(/** 실제 획득한 봉인에서 공략한 성채만 추린다. */ entry =>
    entry.citadelId && entry.grantsSealId && observation.collectedSeals.includes(entry.grantsSealId) ? [entry.citadelId] : []));
  // 원경이나 지도 기억에만 있는 물건은 이름과 교체 결과, 근접 후보 모두에서 제외한다.
  const visibleLoot = observation.visibleGroundItems.filter(
    /** 바닥 물품은 탐색 기억에 있어도 현재 보일 때만 표시한다. */
    ({ pos }) => observation.visible[pos.y]?.[pos.x]);
  const graded = state.rules >= 31 && fieldCompanies(state.game.scenarioId, state.rules);
  /** 지원 규칙에서 원거리 비교가 가능한 희귀 무기·방어구를 가린다. */
  const assess = (item: ItemInstance) => graded && state.rules >= 36 && item.rarity === 'rare' &&
    (item.kind === 'weapon' || item.kind === 'armor');
  const previewItems = [
    ...(observation.forgeHere?.offers.flatMap(/** 발밑 대장간의 비교 가능한 제작 후보를 모은다. */ offer => offer.choices) ?? []),
    ...observation.player.inventory, ...observation.itemsHere,
    ...visibleLoot.flatMap(
      /** 현재 칸을 제외한 시야 내 물품은 감정 가능한 것만 비교한다. */
      ({ pos, item }) => assess(item) && !sameCoord(pos, observation.player.pos) ? [item] : []),
    ...(observation.shopHere?.stock.map(/** 현재 이용하는 상점의 상품을 비교 후보로 가져온다. */ entry => entry.item) ?? []),
    ...(observation.pendingBossReward?.choices ?? []),
  ];
  const previewIds = new Set(previewItems.map(/** 허용된 개체 ID로 장비 비교 노출을 제한한다. */ item => item.id));
  const active = !state.paused && !state.game.pendingBossReward && !state.pendingAction &&
    state.game.status === 'playing' && !isActorStunned(state.game.player, content);
  const canAct = active && state.timeMs >= state.playerReadyAt;
  const canAim = !state.air?.grip && (canAct || active && canBufferAttack(state));
  const origin = playerCenter(state);
  const bolts = visibleBolts(state, origin);
  const barrage = visibleBarrage(state, origin);
  const keep = visibleKeep(state);
  const floor = getCurrentFloorState(state.game);
  const fire = visibleFire(state, origin);
  // 활공 중에는 출발 칸 대신 현재 보이는 몸체로 식별한다.
  const candidates = node?.adventureRoost ? floor.enemies.filter(enemy => enemy.hp > 0 &&
    (enemy.form === 'wyvern' || observation.visibleEnemies.some(e => e.id === enemy.id))) : observation.visibleEnemies;
  // 규칙 43까지는 미탐색 높이가 끼면 멀리 보이는 윤곽만 남겼다. 44부터는 시야 안의 실제 차폐를 판정한다.
  const terrain = state.rules < 44 ? observation.ground : floor.map.ground;
  const seen = candidates.filter(enemy => visibleBody(state, enemy, terrain));
  const known = new Set(seen.map(/** 이미 식별한 적이 익명 윤곽으로도 보이지 않게 한다. */ e => e.id));

  /**
   * 식별된 적의 자세와 예고를 같은 일정으로 계산한다. 보복 상대도 식별된 경우에만 공개한다.
   * 기본 방향에 체형·체격, 전용 동작, 보복 순으로 덮어쓴다. 회복 방향 0도 유효하다.
   */
  function observedPosture(enemy: Actor, center: Coord, schedule: EnemySchedule | undefined) {
    const windup = schedule?.windup;
    const rival = schedule?.feud && seen.find(e => e.id === schedule.feud?.target);
    const cut = windup?.draw && drawWarning(state, enemy, windup.draw, origin, enemyCenter, known);
    const warning = windup && enemy.form !== 'longbow' && !windup.mark && !windup.reprisal && !windup.barrage ? {
      ...publicAim(windup), impactAt: schedule.at, danger: cut?.danger ?? enemyConnects(state, enemy, windup, true),
    } : undefined;
    const recoveryUntil = schedule?.recoveryYaw === undefined ? undefined : schedule.at;
    const wing = wingOf(enemy);
    const posture = {
      ...(directional(state) && { facing: guardYaw(floor.map, enemy, schedule) }),
      ...(schedule?.staggerAt !== undefined && state.timeMs - schedule.staggerAt < poiseMs && {
        poise: state.timeMs - schedule.staggerAt < staggerMs ? 'staggered' as const : 'braced' as const,
      }),
      ...(enemy.form && { form: enemy.form, recovering: schedule?.recoveryYaw !== undefined,
        facing: windup?.yaw ?? schedule?.recoveryYaw ?? (schedule?.from
          ? Math.atan2(enemy.pos.x - schedule.from.x, schedule.from.y - enemy.pos.y)
          : Math.atan2(origin.x - center.x, center.y - origin.y)) }),
      ...(enemy.stature && { stature: enemy.stature, strike: windup?.strike, impactAt: windup?.strike ? schedule?.at : undefined,
        recovering: schedule?.phase === 'ready' && Boolean(schedule.lastStrike || schedule.barrageRecovery) }),
      ...(!schedule?.feud && state.rules >= 29 && clearPath(floor.map.tiles, origin, center) && { reaction: reaction(schedule, state.timeMs) }),
      ...(enemy.company && { rank: enemy.company.rank, order: schedule?.shaken ? '지휘 상실'
        : orderPhase(schedule, state.timeMs) ?? (schedule?.commander ? '명령 수행' : undefined) }),
      ...(enemy.form === 'longbow' && {
        facing: schedule?.recoveryYaw ?? guardYaw(floor.map, enemy, schedule),
        openingUntil: recoveryUntil,
      }),
      ...(enemy.form === 'mage' && {
        facing: guardYaw(floor.map, enemy, schedule),
        barrier: windup?.barrage ? { remaining: patterns.salvo.shots + 1 - windup.barrage.shot,
          locked: windup.barrage.stage === 'lock' } : undefined,
        recovering: Boolean(schedule?.barrageRecovery),
        openingUntil: schedule?.barrageRecovery ? schedule.at : undefined,
      }),
      ...(enemy.form === 'duelist' && {
        cut, openingUntil: recoveryUntil,
        facing: windup?.yaw ?? schedule?.recoveryYaw ?? guardYaw(floor.map, enemy, schedule),
      }),
      ...(enemy.form === 'wyvern' && wyvernView(state, enemy, schedule, origin)),
      ...(wing && { lift: liftOf(state, enemy),
        flight: wing.attack === 'dive' ? 'dive' as const : 'hover' as const }),
      ...(enemy.flight && { flight: enemy.flight, lift: liftOf(state, enemy) }),
      ...(schedule?.feud && {
        retaliation: { until: schedule.feud.until, committed: Boolean(windup && !windup.reprisal),
          ...(rival && { target: { id: rival.id, name: rival.name } }) },
        facing: windup?.yaw ?? schedule.facing,
      }),
    };
    return { posture, warning };
  }

  const guardian = seen.find(/** 관찰한 특수 체형 중 망령을 제외한 수호자를 찾는다. */ e => e.stature && e.stature !== 'specter');
  const distant = distantActors(state, origin, known);
  const outlines = distant.map(/** 원경은 내부 ID를 빼고 윤곽만 남긴다. */ entry => entry.outline);
  const bow = bowSignal(state, origin, seen.some(e => e.form === 'longbow') || outlines.some(e => e.form === 'longbow'));
  const underFire = Boolean(campaignCombat(state.game.scenarioId, state.rules) && bolts?.length) || engagedByBow({ bow, bolts });
  const canSwap = state.rules >= 75 ? state.game.status === 'playing' && !seen.length : observation.canSwapSkills;
  const sight = outlines.length ? sightLane(floor.map, origin, outlines, state.air?.foot,
    state.rules >= 18 ? distant.flatMap(/** 실제로 보이는 몸체 표본을 사선 계산에 제공한다. */ entry => entry.samples) : []) : [];
  const style = meleeStyle(state.game.player.equippedWeapon, content);
  const meleeTargets = canAim
    ? seen.filter(/** 평면은 인접 여부, 높이가 있으면 실제 무기와 몸체의 접촉으로 근접 대상을 선별한다. */ enemy => {
      if (!observation.ground) return directionBetween(state.game.player.pos, enemy.pos) !== null;
      const pos = enemyCenter(state, enemy);
      const yaw = Math.atan2(pos.x - origin.x, origin.y - pos.y);
      return contacts(observation.tiles, origin, yaw, arcs[style], [{ id: enemy.id, pos, form: enemy.form,
        ...(enemy.form === 'wyvern' && { facing: wyvernPose(state, enemy).yaw }), stature: enemy.stature, lift: liftOf(state, enemy) }], observation.ground, state.air?.foot).length;
    }).map(/** 공개하고 조준 가능한 적만 근접 선택지에 넣는다. */ enemy => enemy.id)
    : [];
  const pending = state.pendingAction;
  const weapon = state.game.player.equippedWeapon?.weaponType;
  const directMelee = pending?.kind === 'ranged' && pending.intent.kind === 'aim' && pending.intent.attack === 'melee';
  const liveGuard = activeGuard(state);
  const attack = pending?.kind === 'melee'
    ? { family: style, targetId: pending.targetId, impactAt: pending.impactAt, start: pending.impactAt - meleeTimes[style].windup }
    : pending?.kind === 'ranged'
      ? { family: pending.intent.kind === 'aim' && pending.intent.attack === 'melee' ? style
          : pending.intent.kind === 'shoot' || weapon === 'bow' ? 'bow' as const : 'spell' as const,
          targetId: 'targetId' in pending.intent ? pending.intent.targetId : undefined,
          aim: pending.intent.kind === 'aim' ? pending.intent : undefined,
          impactAt: pending.impactAt, start: pending.start }
      : liveGuard
        ? { family: liveGuard.style === 'deflect' ? 'katana' as const : 'sword' as const,
            targetId: undefined, aim: undefined, impactAt: liveGuard.startedAt, start: liveGuard.startedAt }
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
    pendingSkill: pending?.kind === 'ranged' && 'skillId' in pending.intent ? pending.intent.skillId : liveGuard?.skillId,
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
      lootChoice: observation.itemsHere.find(
        /** 교환 대기열 맨 앞의 물품을 발밑에서 확인한다. */
        item => item.id === state.lootIds?.[0]),
      position: origin,
      ...(state.rules >= 29 && { sneaking: sneaking(state), sneakHeld: Boolean(state.sneakHeld) }),
      ...(course === 'mine' || course === 'prison' || course === 'doors' ||
        course === 'shrine' || course === 'gallery' || course === 'fort' || course === 'heart' ? {
        hall: course, switches: floor.encounters.filter(/** 전장의 장치 진척도는 해결된 조우만 센다. */ e => e.resolved).length,
      } : {}),
      ...(course === 'bridge' || course === 'market'
        ? { street: course } : {}),
      ...(state.webs && { webbed: webbed(state, origin), webs: state.webs.filter(w =>
        observation.visible[Math.round(w.pos.y)]?.[Math.round(w.pos.x)]) }),
      ...(fire && { fire }),
      ...(bolts?.length && { bolts }),
      ...(barrage && { barrage }),
      ...(state.pulse && { pulse: pulseView(state.pulse, origin) }),
      ...(verticalMovement(scenario, state.rules) && { jumpEnabled: true }),
      ...(campaignCombat(state.game.scenarioId, state.rules) && { campaignCombat: true }),
      ...(course === 'court' && { court: courtLandmarks(floor.map, origin, state.rules, state.air?.foot) }),
      ...(state.air?.grip && { grip: state.timeMs - state.air.grip.since < holdMs ? 'hanging' as const : 'pulling' as const }),
      ...(state.air && { foot: state.air.foot, verticalSpeed: state.air.speed }),
      ...(keep && { keep }),
      ...(outlines.length && { outlines, sight }),
      ...(bow && { bow }),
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
      visiblePortals: observation.visiblePortals.map(/** 공개된 관문에 추정 단계와 봉인·문지기 조건을 붙인다. */ portal => {
        const target = scenario?.graph?.nodes.find(
          /** 관문 목적지의 성채와 단계 정보를 조회한다. */
          entry => entry.id === portal.targetNodeId);
        const stage = target?.citadelId
          ? state.game.citadelStages?.[target.citadelId] ?? observation.collectedSeals.length + 1 : undefined;
        const landmark = scenario?.graph?.clues?.sites.find(
          /** 단서에 등록된 목적지의 명소 표식을 찾는다. */
          s => s.destination === portal.targetNodeId)?.landmark;
        const bossLocked = portal.requiredBossIds?.some(
          /** 처치 조건을 하나라도 충족하지 못하면 관문 잠금을 알린다. */
          b => !observation.defeatedBossIds.some(
            /** 종류 ID나 층별 보스 ID로 남은 처치 기록을 모두 인정한다. */
            id =>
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
      basicSpell: basicSpell(state.game),
      combat: { attackKind, power: powers[attackKind], defense: observation.effectiveDefense },
      weapon: observation.player.equippedWeapon,
      armor: observation.player.equippedArmor,
      level: observation.player.level,
      equipmentPreviews: observation.equipmentPreviews.filter(
        /** 허용한 물품의 교체 결과만 남겨 보이지 않는 장비의 수치를 숨긴다. */
        item => previewIds.has(item.itemId)),
      loot: visibleLoot.map(
        /** 발견한 물품의 종류와 위치를 표시하고 규칙이 허용한 경우에만 등급과 감정 결과를 더한다. */
        ({ item, pos }) => ({
          pos, kind: item.kind, defId: item.defId, weaponType: item.weaponType, armorWeight: item.armorWeight,
          ...(graded && { rarity: item.rarity }), ...(assess(item) && { prize: item }),
        })),
      encounters: observation.visibleEncounters.map(
        /** 조우 목록에는 위치만 포함해 선택지를 미리 노출하지 않는다. */
        entry => entry.pos),
      shop: observation.visibleShop?.pos,
      gold: observation.gold,
      shopHere: observation.shopHere,
      encounterHere: observation.encounterHere,
      encounterChoicesHere: observation.encounterChoicesHere.map(
        /** 발밑 조우의 비용과 선택 가능 여부, 필요한 경우 보상에 쓸 가방 칸 수를 안내한다. */
        ({ id, label, hpCost, staminaCost, setEnhancedChallenge, grantItemIds }) => ({
        ...(scenario?.graph?.clues && { slots: grantItemIds?.length ?? 0 }),
        id, label, hpCost, staminaCost, unavailable: Boolean(setEnhancedChallenge && node?.gateSealedUntilBossDefeated && !observation.gateSealed),
      })),
      itemsHere: observation.itemsHere,
      relicHere: observation.relicHere,
      skillLock: state.pendingAction || state.queued ? '행동 또는 예약을 먼저 마치세요'
        : searchDeadline(state) || underFire ? '원거리 교전 중' : !canSwap ? '적이 보이는 동안 학습·장착 불가' : undefined,
      learnedSkills: observation.learnedSkills.map(
        /** 장착 기술의 기본 재사용 시간을 콘텐츠에서 보완한다. */
        skill => ({ ...skill, cooldown: content.skills.get(skill.id)?.cooldown ?? 0 })),
      pendingSkillChoices: observation.pendingSkillChoices.map(
        /** 습득 단계마다 기술 선택지의 시간 정보도 함께 제공한다. */
        tier => ({ ...tier,
          choices: tier.choices.map(
            /** 기술 정의가 없으면 비교할 기본 대기 시간을 0으로 둔다. */
            skill => ({ ...skill, cooldown: content.skills.get(skill.id)?.cooldown ?? 0 })) })),
      canSwapSkills: canSwap && !underFire && (state.rules < 75 || !searchDeadline(state)),
      wielded: weapon === 'bow' ? 'bow' as const : weapon === 'staff' ? 'spell' as const : style,
      meleeArc: arcs[style],
      ...(activeGuard(state) && { guard: activeGuard(state) }),
      ...(activeRiposteUntil(state) !== undefined && { riposteUntil: activeRiposteUntil(state) }),
      meleeProfiles: state.rules < 3 ? null : {
        current: meleeProfile(style),
        candidates: previewItems.flatMap(
          /** 장비 비교에서 무기에만 근접 동작별 시간과 공격 범위를 붙인다. */
          item => item.kind === 'weapon'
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
        statuses: guardian.statuses.map(
          /** 수호자 상태 효과는 판정 출처를 제외하고 ID로만 공개한다. */
          s => s.statusId), telegraph: guardian.pendingTelegraph,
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
        experience: experienceProgress(observation.player),
        hp: observation.player.hp,
        maxHp: observation.player.maxHp,
        stamina: observation.player.stamina,
        mana: observation.player.mana,
        cooldowns: observation.player.cooldowns,
        statusTicks: state.statusTicks,
        cooldownTicks: state.cooldownTicks,
        statuses: observation.player.statuses.map(
          /** 플레이어의 상태 종류와 남은 틱만 표시한다. */
          ({ statusId, remainingTurns }) => ({ statusId, remainingTurns })),
      },
      visibleEnemies: seen.map(/** 식별된 적의 자세와 공개 전투 수치만 결합한다. */ enemy => {
        const center = enemyCenter(state, enemy);
        const { id, name, hp, maxHp, tier, eliteTrait, isBoss, kind } = enemy;
        const definition = content.enemies.get(kind);
        const schedule = state.enemies.find(/** 보이는 개체의 행동 준비와 이동을 같은 일정에서 읽는다. */ entry => entry.id === id);
        const { posture, warning } = observedPosture(enemy, center, schedule);
        return {
          ...posture,
          id, name, pos: center, stepProgress: schedule?.from ? enemyProgress(state, schedule, enemy) : undefined,
          hp, maxHp, tier, eliteTrait, isBoss, warning,
          role: definition?.role, material: definition?.material ?? 'organic', silhouette: definition?.silhouette,
          phase: enemy.bossPhase ?? 1, regeneration: queenRegeneration(enemy),
          protected: enemy.statuses.some(
            /** 방패 효과 유무만 표시하고 내부 상태 목록은 넘기지 않는다. */
            status => status.statusId === 'shielded'),
        };
      }),
      visibleTelegraphs: observation.visibleTelegraphs.filter(telegraph => state.rules < 59 || known.has(telegraph.actorId) ||
        observation.visible[telegraph.targetPos.y]?.[telegraph.targetPos.x]).map(
        /** 공개된 예고에 다음 틱을 반영해 가장 이른 타격 시각을 밀리초로 알린다. */
        (telegraph) => {
          const enemy = observation.visibleEnemies.find(
            /** 예고한 적의 비행 방식과 남은 턴을 찾는다. */
            (entry) => entry.id === telegraph.actorId);
          const nextTick = state.enemyTimers.find(
            /** 예고한 적의 다음 효과 시각을 조회한다. */
            (entry) => entry.id === telegraph.actorId)?.telegraphAt;
          const remaining = enemy?.pendingTelegraph?.turnsRemaining;
          return { ...telegraph, ...(enemy?.flight === 'dive' && { label: '급강하 · 옆으로 회피 후 반격' }),
            ...(state.rules >= 59 && !known.has(telegraph.actorId) &&
              { actorId: 'unknown', actorName: '알 수 없는 적', label: '범위 공격' }),
            earliestImpactAt: nextTick !== undefined && remaining !== undefined
            ? nextTick + Math.max(0, remaining - 1) * PLAYER_TICK_MS : null };
        }).concat(state.enemies.flatMap(/** 공격자 또는 표식이 보이는 지면 공격만 예고하고 숨은 주체는 익명으로 둔다. */ entry => {
        const targetPos = entry.windup?.mark;
        if (!targetPos) return [];
        const actor = seen.find(/** 표식의 주인이 관찰 가능한 경우에만 이름을 공개한다. */ e => e.id === entry.id);
        const tile = cell(targetPos);
        if (!actor && !observation.visible[tile.y]?.[tile.x]) return [];
        const flyer = floor.enemies.find(e => e.id === entry.id);
        const effect = flyer && wingOf(flyer) ? { radius: 1, power: flyer.attack, label: '강하 · 옆으로 피하고 반격' }
          : entry.windup?.web ? { radius: silk.radius, power: 0, label: '거미줄 · 원 밖으로' }
          : entry.windup?.strike ? strikes[entry.windup.strike] : undefined;
        return [{ actorId: actor?.id ?? 'unknown', actorName: actor?.name ?? '균열',
          targetPos, radius: effect?.radius ?? volley.blast, damage: effect?.power ?? volley.magic,
          label: effect?.label ?? '균열 · 원 밖으로', earliestImpactAt: entry.at }];
      })),
      pendingBossReward: observation.pendingBossReward
        ? { shardAlternative: observation.pendingBossReward.shardAlternative, choices: observation.pendingBossReward.choices.map(
          /** 선택 보상에 현재 순서의 0부터 시작하는 선택 번호를 붙인다. */
          (item, index) => ({
            index, ...item,
          })) }
        : null,
      recentEvents: state.publicEvents.slice(-14),
      meleeTargets,
      skills: observation.skills.map(/** 기술 정의와 규칙에 맞춰 직선 공격과 시선 필요 여부를 제공한다. */ sk => {
        const definition = content.skills.get(sk.id);
        const straight = state.rules >= 9 && sk.target === 'ranged_enemy' &&
          (definition?.delivery === 'spell' || definition?.delivery === 'ranged' ||
            state.rules >= 86 && definition?.delivery === 'melee' && sk.aoe?.shape === 'line_pierce') &&
          (!sk.aoe || sk.aoe.shape === 'line_pierce');
        return { ...sk, straight, requiresLos: definition?.requiresLos ?? true,
          ...(state.rules >= 86 && definition?.delivery && { delivery: definition.delivery }) };
      }),
      rangedChoices: canAim ? rangedChoices(observation).filter(
        /** 높이 차폐까지 통과한 적만 원거리 명령 후보로 둔다. */
        choice => known.has(choice.targetId)) : [],
      legalActions: canAct && !state.air
        ? observation.legalActions.filter(
          /** 지상에서 직접 실행할 수 있는 이동·습득·전환 명령을 추린다. */
          (entry) => ['move', 'ascend', 'descend', 'pickup', 'use_exit', 'travel_portal'].includes(entry.kind)).map(
          /** 실시간 조작에 필요한 행동 본문과 종류만 남긴다. */
          ({ action, kind }) => ({ action, kind }))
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
  return {
    ...state,
    sneakHeld: sneak ? true : undefined,
    steering: yaw === null ? undefined : { yaw, at: state.steering?.at ?? state.timeMs + motionMs },
  };
}

/** 시각을 진행하지 않고 정지 시 유지 입력을 지운다. 교환 중에는 재개를 막고 매달림 재개 시 최초 100ms의 여유를 둔다. */
export function setExperimentalPaused(state: ExperimentalClockState, paused: boolean): ExperimentalClockState {
  if (state.lootIds && !paused) return state;
  if (state.paused && !paused && state.air?.grip) {
    const grip = state.air.grip;
    return { ...state, paused, air: { ...state.air, grip: { ...grip, resumeUntil: grip.resumeUntil ?? state.timeMs + 100 } } };
  }
  return { ...state, paused, sneakHeld: paused ? undefined : state.sneakHeld, primaryHeld: paused ? undefined : state.primaryHeld, jumpHeld: paused ? undefined : state.jumpHeld, steering: paused ? undefined : state.steering };
}

/** 이동 방향의 다음 칸에 생존 적이 있는지 본다. 거절에 사용할 때는 시야를 먼저 확인한다. */
function occupied(state: ExperimentalClockState, dir: Direction): boolean {
  const target = offsetCoord(state.game.player.pos, dir);
  return getCurrentFloorState(state.game).enemies.some(
    /** 사망한 적은 이동을 차단하지 않는다. */
    enemy => enemy.hp > 0 && (enemy.form === 'wyvern'
      ? blocksWyvern(state, enemy, state.position ?? state.game.player.pos, target) : sameCoord(enemy.pos, target)));
}

/** 한 칸 이동의 적용 시각과 다음 준비 시각만 예약한다. 가시 적·장애물 또는 행동 불가 상태면 사유를 반환한다. */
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
  if (isVisible && occupied(state, dir)) return { ok: false, reason: 'blocked' };
  if (state.rules >= 6) {
    if (isActorStunned(state.game.player, content)) return { ok: false, reason: 'cannot_rest_in_danger' };
    if (!waypoint(state.game, state.game.player.pos, target)) return { ok: false, reason: 'blocked_by_wall' };
  } else {
    const preview = applyPlayerAction(state.game, { type: 'move', dir }, content);
    if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
    if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
  }
  const slowed = webbed(state, playerCenter(state));
  return {
    ok: true,
    state: {
      ...state,
      playerReadyAt: state.timeMs + (slowed ? Math.round(stepMs.player / silk.speed) : stepMs.player),
      steering: undefined, sneakHeld: undefined,
      pendingAction: { kind: 'move', dir, ...(slowed && { slowed: true as const }), impactAt: state.timeMs + (slowed ? 167 : MOVE_IMPACT_MS) },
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
  const target = projectObservation(state.game, content).visibleEnemies.find(
    /** 기본 근접 공격 준비에 필요한 지정 적을 찾는다. */
    (enemy) => enemy.id === targetId);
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

/** 현재 무기와 기술에서 사거리·반각을 고르고 사용할 수 없는 직접 공격은 제외한다. */
function directShape(state: ExperimentalClockState, intent: Direct, content: ContentPack) {
  const view = projectObservation(state.game, content);
  if (intent.attack === 'melee') return arcs[meleeStyle(state.game.player.equippedWeapon, content)];
  if (intent.attack === 'shoot') return view.shootRange ? { reach: view.shootRange, halfAngle: 0 } : undefined;
  if (intent.attack !== 'skill') return undefined;
  const skill = view.skills.find(
    /** 자기 대상과 직선 관통 이외의 범위 기술을 직접 조준에서 제외한다. */
    sk => sk.id === intent.skillId && (!sk.aoe || state.rules >= 9 && sk.aoe.shape === 'line_pierce') && sk.target !== 'self');
  return skill?.usableNow ? { reach: skill.range, halfAngle: 0 } : undefined;
}

/** 준비 때의 조준 방향으로 현재 충돌을 구해 피해를 한 번 적용한다. 기절 또는 빗나감은 결과가 없다. */
function directImpact(state: ExperimentalClockState, intent: Direct, content: ContentPack) {
  const shape = directShape(state, intent, content);
  if (!shape || isActorStunned(state.game.player, content)) return undefined;
  // 준비 중 돌아보더라도 이미 발사한 방향에서 충돌을 판정한다.
  const aimed = state.rules >= 16 && intent.attack !== 'melee'
    ? { ...state, gaze: { yaw: intent.yaw, pitch: intent.pitch ?? 0 } } : state;
  const view = observeExperimentalClock(aimed, content).observation;
  const path = projectilePath(view, intent);
  const distant = path?.impacts.some(/** 익명 윤곽에 부딪힌 경우만 원거리 적을 다시 계산한다. */ hit => 'index' in hit.enemy)
    ? distantActors(aimed, view.position, new Set(view.visibleEnemies.map(
      /** 이미 가까이서 식별한 개체를 원경 후보에서 제외한다. */
      enemy => enemy.id))) : [];
  const distances = usesFalloff(state) && path &&
    (intent.attack === 'shoot' || intent.attack === 'skill' && content.skills.get(intent.skillId)?.target === 'ranged_enemy')
    ? new Map<string, number>() : undefined;
  const targets = path ? path.impacts.flatMap(/** 실행 시점에만 윤곽을 적 ID와 내부 위치로 연결한다. */ ({ enemy, distance }) => {
    const id = 'id' in enemy ? enemy.id : distant[enemy.index]?.id;
    if (!id) return [];
    distances?.set(id, distance);
    return [{ id, pos: enemy.pos }];
  }) : contacts(view.tiles, view.position, intent.yaw, shape, view.visibleEnemies, view.ground, view.foot);
  const first = targets[0];
  if (!first) return undefined;
  const vanguard = view.classId === 'orc' || view.classId === 'warrior' && usesFieldKit(content, state.game.scenarioId);
  const sweep = intent.attack === 'melee' && vanguard && fieldCompanies(state.game.scenarioId, state.rules);
  const count = path?.impacts.length ?? (intent.attack === 'shoot' ? 1 + (view.weapon?.shootPierceCount ?? 0) : sweep ? 3 : 1);
  const arm = sweep && view.visibleEnemies.find(
    /** 전장 전사의 첫 근접 대상이 반격 가능한 마지막 단계 수호자인지 확인한다. */
    e => e.id === first.id &&
      e.stature === 'heart' && e.phase === 3 && e.recovering);
  // 노출된 등에 쏜 공격은 감면하지 않는다. 투사체의 진행 방향은 충돌 직전까지 고정이다.
  const guarded = targets.flatMap(target => {
    const beetle = view.visibleEnemies.find(e => e.id === target.id && e.form === 'beetle');
    if (!beetle || beetle.facing === undefined) return [];
    const incoming = intent.attack === 'melee'
      ? Math.atan2(view.position.x - beetle.pos.x, beetle.pos.y - view.position.y) : intent.yaw + Math.PI;
    return Math.cos(incoming - beetle.facing) >= .5 ? [target.id] : [];
  });
  return applyAttackEffects(state.game, content, intent.attack === 'skill' ? intent : intent.attack,
    targets.slice(0, count).map(
      /** 공격별 명중 한도 안에서 충돌 순서를 유지한 ID를 넘긴다. */
      target => target.id), cell(first.pos), { barrierId: barrierId(state), weakPointId: arm ? arm.id : path?.coreId, guarded, distances,
        canPush: usesPressure(state) ? pushPath(state, enemyCenter) : undefined });
}

/** 폭발은 표적 수와 무관하게 중심까지 한 번, 다중 사격은 각 몸체까지 잰다. */
function areaDistances(view: ReturnType<typeof observeExperimentalClock>['observation'], area: ReturnType<typeof previewSkill>) {
  const shape = area.skill.aoe?.shape;
  if (!area.center || !shape || shape === 'cleave' || shape === 'around_self') return;
  const distances = new Map<string, number>();
  const center = Math.hypot(area.center.x - view.position.x, area.center.y - view.position.y);
  for (const id of area.targets) {
    const enemy = view.visibleEnemies.find(e => e.id === id);
    if (!enemy) continue;
    const target = shape === 'line_pierce' ? area.center : enemy.pos;
    const yaw = Math.atan2(target.x - view.position.x, view.position.y - target.y);
    const radius = enemy.form ? forms[enemy.form].radius : bodyRadius * enemyScale(enemy);
    distances.set(id, shape === 'burst' ? center : contactDistance(view.position, enemy.pos, yaw, radius));
  }
  return distances;
}

/** 시전 시점의 공개 범위로 명중과 비용을 처리하며 구 규칙은 격자 표적 계약을 유지한다. */
function castEffects(state: ExperimentalClockState, intent: RangedIntent | CastIntent, content: ContentPack) {
  if (intent.kind === 'cast' || intent.kind === 'self') {
    if (state.rules >= 5) {
      const view = observeExperimentalClock(state, content).observation;
      const skill = view.skills.find(
        /** 조준한 기술의 최신 장착 정보로 범위와 사용 가능 여부를 읽는다. */
        sk => sk.id === intent.skillId);
      if (skill?.aoe) {
        if ((skill.target === 'self') !== (intent.kind === 'self')) return undefined;
        const area = previewSkill(view, skill, intent.kind === 'cast' ? intent.target : undefined);
        if (area.error || !area.center) return undefined;
        // 공통 사건의 칸 좌표와 시전 중인 소수 조준점을 분리한다.
        return applyAttackEffects(state.game, content, intent, area.targets, cell(area.center), {
          barrierId: barrierId(state), distances: usesFalloff(state) ? areaDistances(view, area) : undefined,
          canPush: usesPressure(state) ? pushPath(state, enemyCenter) : undefined,
        });
      }
    } else if (intent.kind === 'cast' && (!Number.isInteger(intent.target.x) || !Number.isInteger(intent.target.y))) {
      return undefined;
    }
  }
  return rangedAction(state, intent, content);
}

/** 입력을 검증해 즉시 처리하거나 효과와 회복 시각을 예약한다. 행동 불가·진행 중·대상 오류는 사유와 함께 거절한다. */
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
  // 원거리 ID 명령도 같은 발사 광선으로 관통과 각 접촉 거리를 계산한다.
  const rangedId = usesFalloff(state) && (intent.kind === 'shoot' ||
    intent.kind === 'skill' && content.skills.get(intent.skillId)?.target === 'ranged_enemy');
  if (rangedId && (state.queued || state.pendingAction || state.timeMs < state.playerReadyAt)) return { ok: false, reason: 'busy' };
  if ('targetId' in intent && (rangedId || getCurrentFloorState(state.game).map.ground ||
    getCurrentFloorState(state.game).enemies.some(e => e.id === intent.targetId && e.form))) {
    const view = observeExperimentalClock(state, content).observation;
    const target = view.visibleEnemies.find(
      /** 높이 지도에서 ID로 지정한 적이 실제로 보일 때만 조준각을 고정한다. */
      e => e.id === intent.targetId);
    if (!target) return { ok: false, reason: 'no_target' };
    if (intent.kind === 'melee' && !view.meleeTargets.includes(target.id)) return { ok: false, reason: 'out_of_range' };
    const dx = target.pos.x - view.position.x, dy = target.pos.y - view.position.y;
    const rise = (target.lift ?? 0) + groundHeight(view.ground, target.pos) - (view.foot ?? groundHeight(view.ground, view.position));
    const yaw = Math.atan2(dx, -dy), pitch = Math.atan2(rise + (target.form ? forms[target.form].height / 2 - eyeHeight : 0), Math.hypot(dx, dy));
    return submitClockIntent(state, intent.kind === 'skill'
      ? { kind: 'aim', attack: 'skill', skillId: intent.skillId, yaw, pitch }
      : { kind: 'aim', attack: intent.kind, yaw, pitch }, content);
  }
  if (intent.kind === 'melee') return submitExperimentalMelee(state, intent.targetId, content);
  if (state.paused || state.game.pendingBossReward || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  // 검사/전사 방어 자세는 후딜(recovery) 중 즉시 캔슬을 허용하되 선딜(windup) 취소는 막는다.
  const guardSkill = state.rules >= 85 && intent.kind === 'self' ? content.skills.get(intent.skillId) : undefined;
  const guardStyle = guardStyleForSkill(guardSkill);
  if (guardStyle && guardSkill && intent.kind === 'self') {
    if (state.queued || state.pendingAction) return { ok: false, reason: 'busy' };
    if (isActorStunned(state.game.player, content)) return { ok: false, reason: 'unavailable' };
    const preview = castEffects(state, intent, content);
    if (!preview) return { ok: false, reason: 'no_target' };
    if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
    if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
    const game: GameState = {
      ...state.game,
      player: preview.player,
      turn: state.game.turn + 1,
      eventLog: [...state.game.eventLog, ...preview.events],
    };
    const guard = createGuardState(state, guardSkill.id, guardStyle, guardEffectOf(guardSkill)?.bonusPerfectMs ?? 0);
    const recoveryMs = guardStyle === 'deflect' ? guardTiming.deflect.recoveryMs : guardTiming.shield.recoveryMs;
    const revealed = visibleEvents(state, game, preview.events);
    const next = syncPlayerTimers(state, {
      ...state,
      game,
      guard,
      playerReadyAt: state.timeMs + recoveryMs,
      publicEvents: [...state.publicEvents, ...revealed],
    });
    return {
      ok: true,
      state: recordCombat(state, next, { start: state.timeMs, kind: 'skill', skillId: guardSkill.id, outcome: 'resolved' }),
    };
  }
  if (state.queued || state.pendingAction || state.timeMs < state.playerReadyAt) return { ok: false, reason: 'busy' };
  if (intent.kind === 'aim') {
    if (state.rules < 3 || !Number.isFinite(intent.yaw) ||
      (intent.pitch !== undefined && (!Number.isFinite(intent.pitch) || Math.abs(intent.pitch) > 1.25)) ||
      isActorStunned(state.game.player, content) ||
      !directShape(state, intent, content)) return { ok: false, reason: 'unavailable' };
    const dashSkill = state.rules >= 86 && intent.attack === 'skill' ? content.skills.get(intent.skillId) : undefined;
    const dashSpec = dashSpecOf(dashSkill);
    const timing = intent.attack === 'melee' ? meleeTimes[meleeStyle(state.game.player.equippedWeapon, content)]
      : dashSpec ? { windup: dashSpec.windupMs, total: dashSpec.windupMs + 320 }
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
    if (intent.action.type === 'rest_turn' && rangedThreat(state)) return { ok: false, reason: 'cannot_rest_in_danger' };
    const preview = upkeepAction(state, intent.action, content);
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

/** 예약을 먼저 지우고 같은 층과 위치에서만 재검증한다. 실패한 예약은 다시 시도하지 않는다. */
function startQueuedIntent(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const queued = state.queued;
  const cleared = cancelClockIntent(state);
  if (!queued || queued.floor !== state.game.currentFloor || !sameCoord(queued.origin, state.game.player.pos)) return cleared;
  const result = submitClockIntent(cleared, queued.intent, content);
  return result.ok ? result.state : cleared;
}

/** 논리 시각을 소비하지 않는 관리 명령의 장비·입력·효과 시간표와 공개 사건을 동기화한다. */
function applyFreeAction(
  state: ExperimentalClockState, action: FreeAction | Extract<GameAction, { type: 'claim_boss_reward' }>, content: ContentPack,
): ReturnType<typeof submitClockIntent> {
  const result = upkeepAction(state, action, content);
  if (!('ok' in result)) return { ok: false, reason: 'unsupported' };
  if (!result.ok) return { ok: false, reason: result.reason };
  const reward = state.rules >= 10 && action.type === 'claim_boss_reward'
    ? result.state.player.inventory.find(
      /** 보상으로 실제 획득한 개체만 자동 장착 대상으로 찾는다. */
      item => item.id === action.itemId) : undefined;
  const game = reward ? upgrade(result.state, reward, content, state.rules) : result.state;
  return { ok: true, state: syncPlayerTimers(state, {
    ...state, game, loadout: syncLoadout(state.loadout, state.game, game),
    publicEvents: [...state.publicEvents, ...visibleEvents(state, game, result.events),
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
  if (rangedThreat(state)) return { ok: false, reason: 'cannot_rest_in_danger' };
  if (action.type === 'bind_skill' || action.type === 'assign_belt' || action.type === 'reset_bindings') {
    const loadout = assign(state.loadout, state.game, action);
    return loadout ? { ok: true, state: { ...state, loadout } } : { ok: false, reason: 'unavailable' };
  }
  if (state.rules >= 28 && action.type === 'learn_skill' && !(state.rules >= 75
    ? observeExperimentalClock(state, content).observation.canSwapSkills : projectObservation(state.game, content).canSwapSkills)) {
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
  const item = game.player.inventory.find(
    /** 가방이 가득 찬 상태에서 명시한 교환 물품이 존재하는지 확인한다. */
    entry => entry.id === dropId);
  if (!item) return { ok: false, reason: 'item_not_found' };
  const swap: GameState = {
    ...game,
    player: { ...game.player, inventory: game.player.inventory.filter(
      /** 보상과 교환하기로 한 개체만 임시 가방에서 제거한다. */
      entry => entry.id !== dropId) },
    floors: game.floors.map(
      /** 성공 시 내려놓은 물품을 현재 층의 플레이어 위치에만 추가한다. */
      (floor, index) => index !== game.currentFloor - 1 ? floor : {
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
  const statusIds = new Set(after.game.player.statuses.map(
    /** 플레이어에게 현재 남아 있는 상태 ID를 중복 없이 예약한다. */
    (status) => status.statusId));
  const statusTicks = [...statusIds].map(/** 상태가 새로 생기거나 다시 적용된 경우에만 다음 틱을 늦춘다. */ (id) => {
    const existing = before.statusTicks.find(/** 동일 상태에 이미 정해진 틱이 있는지 확인한다. */ (timer) => timer.id === id);
    return existing && !refreshed.has(id) ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
  });
  const cooldownTicks = Object.entries(after.game.player.cooldowns)
    .filter(/** 대기 시간이 남은 기술만 일정에 포함한다. */ ([, value]) => value > 0)
    .map(/** 재사용 대기 값이 증가한 경우 새 틱을 예약하고 나머지는 이전 시각을 이어 쓴다. */ ([id, value]) => {
      const existing = before.cooldownTicks.find(/** 기술 ID에 대응하는 기존 대기 시각을 찾는다. */ (timer) => timer.id === id);
      const old = before.game.player.cooldowns[id] ?? 0;
      return existing && value <= old ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
    });
  return { ...after, statusTicks, cooldownTicks };
}

/** 상태 피해와 만료를 먼저 처리해 같은 시각의 행동보다 사망이 우선한다. */
function applyPlayerTick(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const dueStatuses = new Set(state.statusTicks.filter(
    /** 지금 처리할 플레이어 상태 틱만 모은다. */
    (timer) => timer.at === state.timeMs).map(
    /** 효과 적용 대상은 상태 ID로 참조한다. */
    (timer) => timer.id));
  const dueCooldowns = new Set(state.cooldownTicks.filter(
    /** 현재 시각과 같은 기술 대기 틱만 진행한다. */
    (timer) => timer.at === state.timeMs).map(
    /** 한 번씩 차감할 기술 ID를 추린다. */
    (timer) => timer.id));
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
  const statusIds = new Set(player.statuses.map(/** 틱 이후 사라지지 않은 상태의 ID를 갱신한다. */ (status) => status.statusId));
  return {
    ...state,
    game,
    publicEvents: [...state.publicEvents, ...visibleEvents(state, game, events)],
    resourceTickAt: state.resourceTickAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : state.resourceTickAt,
    statusTicks: state.statusTicks.filter(/** 만료된 상태의 다음 예약을 제거한다. */ (timer) => statusIds.has(timer.id))
      .map(
        /** 이번에 처리한 플레이어 상태만 한 주기 뒤로 옮긴다. */
        (timer) => dueStatuses.has(timer.id) ? { ...timer, at: state.timeMs + PLAYER_TICK_MS } : timer),
    cooldownTicks: state.cooldownTicks.filter(
      /** 대기가 끝난 기술의 반복 일정을 지운다. */
      (timer) => (player.cooldowns[timer.id] ?? 0) > 0)
      .map(
        /** 이번 시각에 감소시킨 기술만 다음 틱을 예약한다. */
        (timer) => dueCooldowns.has(timer.id) ? { ...timer, at: state.timeMs + PLAYER_TICK_MS } : timer),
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
  const current = getCurrentFloorState(after.game).enemies;
  // 정렬과 재적용까지 변화가 없다면 기존 시계 순서를 그대로 쓸 수 있다.
  if (!events.length && current.length === before.enemyTimers.length &&
    current.every((e, i) => e.hp > 0 && oldEnemies[i] === e && before.enemyTimers[i]?.id === e.id)) return after;
  const enemyTimers = current.filter(
    /** 살아 있는 적에 한해 효과 시계를 유지한다. */
    (enemy) => enemy.hp > 0).map(
    /** 개체가 유지되면 기존 일정을 공유하고 새 효과·재적용만 현재 시각을 기준으로 시작한다. */
    (enemy, index) => {
    const previous = oldEnemies[index], schedule = before.enemyTimers[index];
    // 생성 순서가 그대로인 동안에는 변하지 않은 액터의 시계를 공유한다. 처치·소환 뒤에는 ID를 확인한다.
    const old = previous?.id === enemy.id ? previous : oldEnemies.find(
      /** 적 배열이 재정렬되면 ID로 직전 개체를 다시 찾는다. */
      entry => entry.id === enemy.id);
    const timer = schedule?.id === enemy.id ? schedule : before.enemyTimers.find(
      /** 소환이나 처치로 인덱스가 바뀐 적의 시계를 복구한다. */
      entry => entry.id === enemy.id);
    if (timer && old === enemy && !events.some(
      /** 같은 개체라도 상태가 다시 걸렸으면 일정을 재계산한다. */
      e => e.type === 'status_applied' && e.targetId === enemy.id)) return timer;
    const refreshed = new Set(events.filter(
      /** 이번 전이에서 해당 적에게 적용된 상태만 고른다. */
      (event) => event.type === 'status_applied' && event.targetId === enemy.id)
      .map(/** 재적용한 효과를 식별할 상태 ID를 꺼낸다. */ (event) => event.type === 'status_applied' ? event.statusId : ''));
    return {
      id: enemy.id,
      queenRegenAt: enemy.kind === 'fungal_queen' && (enemy.bossPhase ?? 1) >= 2
        ? timer?.queenRegenAt ?? after.timeMs + PLAYER_TICK_MS : undefined,
      stunImmunityAt: (enemy.stunCooldown ?? 0) > 0
        ? timer?.stunImmunityAt ?? after.timeMs + PLAYER_TICK_MS : undefined,
      telegraphAt: enemy.pendingTelegraph ? timer?.telegraphAt ?? after.timeMs + (enemy.stature && enemy.flight ? 1100 : PLAYER_TICK_MS) : undefined,
      regenAt: enemy.eliteTrait === 'regenerating' ? timer?.regenAt ?? after.timeMs + PLAYER_TICK_MS : undefined,
      statusTicks: [...new Set(enemy.statuses.map(
        /** 한 적의 동일 상태에 두 개의 시각을 배정하지 않는다. */
        (status) => status.statusId))].map(
        /** 갱신한 상태는 한 주기 뒤부터 틱을 다시 시작한다. */
        (id) => {
          const existing = timer?.statusTicks.find(/** 갱신하지 않은 효과의 기존 처리 시각을 조회한다. */ (entry) => entry.id === id);
          return existing && !refreshed.has(id) ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
        }),
      cooldownTicks: Object.entries(enemy.cooldowns).filter(
        /** 적이 사용할 수 있게 된 기술은 더 이상 예약하지 않는다. */
        ([, value]) => value > 0).map(
        /** 적의 기술 대기가 새로 시작되거나 늘어났을 때만 다음 시각을 바꾼다. */
        ([id, value]) => {
        const existing = timer?.cooldownTicks.find(
          /** 개체별 시간표에서 해당 기술의 기존 틱을 찾는다. */
          (entry) => entry.id === id);
        return existing && value <= (old?.cooldowns[id] ?? 0) ? existing : { id, at: after.timeMs + PLAYER_TICK_MS };
      }),
    };
  });
  return { ...after, enemyTimers };
}

/** 적 한 명의 만기 효과를 처리하고 사망·증원·보상과 공개 사건을 확정한다. 개체나 시계가 사라졌으면 원본을 유지한다. */
function applyEnemyTick(state: ExperimentalClockState, id: string, content: ContentPack): ExperimentalClockState {
  const timer = state.enemyTimers.find(/** 효과가 만기된 개체의 시간표를 조회한다. */ (entry) => entry.id === id);
  const phase = createEnemyTurnState(state.game);
  const index = phase.enemies.findIndex(/** 공통 적 전이에서 사용할 현재 개체 위치를 ID로 구한다. */ (enemy) => enemy.id === id);
  if (!timer || index < 0) return state;
  const statusIds = new Set(timer.statusTicks.filter(
    /** 지금이 기한인 상태만 이번 적 틱에 넣는다. */
    (entry) => entry.at === state.timeMs).map(
    /** 해당 상태의 ID를 중복 없는 처리 집합에 넣는다. */
    (entry) => entry.id));
  const cooldownIds = new Set(timer.cooldownTicks.filter(
    /** 같은 시각에 만료될 적의 기술 대기 틱을 찾는다. */
    (entry) => entry.at === state.timeMs).map(
    /** 차감할 적 기술을 ID로 구분한다. */
    (entry) => entry.id));
  const result = tickSingleEnemy(state.game, phase, index, content, 'normal', {
    kind: 'timed', statusIds, cooldownIds, barrier: barrierId(state) === id, regenerate: timer.regenAt === state.timeMs,
    queenRegenerate: timer.queenRegenAt === state.timeMs, stunImmunity: timer.stunImmunityAt === state.timeMs,
  });
  const settled = settleEnemyConsequences(state.game, result.state);
  const events = [...result.events, ...settled.events];
  const game = { ...openSanctum(fracture(settled.state, content, state.rules)), eventLog: [...state.game.eventLog, ...events] };
  const actor = getCurrentFloorState(game).enemies.find(
    /** 상태 피해와 전장 변화를 반영한 뒤 대상이 남았는지 다시 찾는다. */
    (enemy) => enemy.id === id);
  const statusRemaining = new Set(actor?.statuses.map(
    /** 남은 활성 효과를 기준으로 다음 상태 틱을 정리한다. */
    (status) => status.statusId) ?? []);
  const enemyTimers = state.enemyTimers.filter(
    /** 대상이 사라지면 그 적의 시간표만 삭제한다. */
    (entry) => entry.id !== id || actor).map(
    /** 처리한 적의 재생·면역·상태와 대기 시간을 다시 예약한다. */
    (entry) => entry.id !== id ? entry : {
    ...entry,
    queenRegenAt: entry.queenRegenAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : entry.queenRegenAt,
    stunImmunityAt: (actor?.stunCooldown ?? 0) <= 0 ? undefined
      : entry.stunImmunityAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : entry.stunImmunityAt,
    regenAt: entry.regenAt === state.timeMs ? state.timeMs + PLAYER_TICK_MS : entry.regenAt,
    statusTicks: entry.statusTicks.filter(/** 만료된 상태의 주기적 피해 예약을 지운다. */ (tick) => statusRemaining.has(tick.id))
      .map(
        /** 기한에 닿은 상태만 다음 주기로 진행한다. */
        (tick) => statusIds.has(tick.id) ? { ...tick, at: state.timeMs + PLAYER_TICK_MS } : tick),
    cooldownTicks: entry.cooldownTicks.filter(
      /** 여전히 대기 중인 기술의 일정만 유지한다. */
      (tick) => (actor?.cooldowns[tick.id] ?? 0) > 0)
      .map(
        /** 이번에 차감한 적 기술만 한 주기 뒤로 옮긴다. */
        (tick) => cooldownIds.has(tick.id) ? { ...tick, at: state.timeMs + PLAYER_TICK_MS } : tick),
  });
  const living = getCurrentFloorState(game).enemies;
  const spawned = living.filter(
    /** 틱 결과 합류한 개체 중 아직 시계가 없는 적을 찾는다. */
    e => !enemyTimers.some(
      /** 기존 시간표에 같은 ID가 있으면 증원으로 세지 않는다. */
      t => t.id === e.id));
  const fresh = spawned.length ? syncEnemyTimers(state, { ...state, game }).enemyTimers.filter(
    /** 재계산한 일정에서 신규 등장분만 가져온다. */
    t =>
      spawned.some(/** 신규 개체 집합에 속하는 시계인지 대조한다. */ e => e.id === t.id)) : [];
  return syncEnemySchedules(state, syncPlayerTimers(state, {
    ...state, game, enemyTimers: [...enemyTimers.filter(
      /** 남아 있는 적의 예약만 새 시계와 합친다. */
      t => living.some(
        /** 층 변동 뒤에도 해당 적이 활동 중인지 확인한다. */
        e => e.id === t.id)), ...fresh],
    publicEvents: [...state.publicEvents, ...visibleEvents(state, game, events)],
  }));
}

/** 층의 적에 맞춰 행동 일정을 동기화한다. 증원에는 종소리 위치만 전달하며 사라진 대장의 명령을 해제한다. */
function syncEnemySchedules(before: ExperimentalClockState, state: ExperimentalClockState, bell?: Coord): ExperimentalClockState {
  const alive = getCurrentFloorState(state.game).enemies;
  const previous = getCurrentFloorState(before.game).enemies;
  // 층의 개체는 ID 순으로 정렬되지만 시계는 합류 순서를 유지한다. 같은 목록의 전후를 비교한다.
  if (alive.length === state.enemies.length && alive.length === previous.length &&
    alive.every((enemy, i) => previous[i]?.id === enemy.id)) {
    return state.rules >= 24 ? { ...state, enemies: releaseOrders(state, state.enemies) } : state;
  }
  const ids = new Set(alive.map(/** 층에 남은 적 ID로 폐기할 일정을 구분한다. */ e => e.id));
  const schedules = state.enemies.filter(/** 사라진 적의 예약을 제거하고 원래 행동 순서는 유지한다. */ entry => ids.has(entry.id))
    .map(entry => entry.feud && !ids.has(entry.feud.target) ? releaseFeud(entry) : entry);
  const scheduled = new Set(schedules.map(/** 이미 일정이 있는 적은 첫 행동을 다시 예약하지 않는다. */ entry => entry.id));
  for (const enemy of alive) {
    if (scheduled.has(enemy.id)) continue;
    // 종소리로 합류한 증원은 처음부터 종을 향한다. 플레이어가 이후에 간 곳은 알려 주지 않는다.
    schedules.push({ id: enemy.id, phase: 'ready', at: state.timeMs + ENEMY_READY_MS,
      ...(bell && { sound: { at: state.timeMs, pos: bell }, facing: bearing(enemy.pos, bell) }) });
  }
  return { ...state, enemies: state.rules >= 24 ? releaseOrders(state, schedules) : schedules };
}

type FrozenFloor = Pick<ExperimentalClockState, 'enemies' | 'enemyTimers' | 'respawnTickAt' | 'flames'> & {
  readonly depth: number;
  readonly leftAt: number;
};

/** 오인 피격도 단계·개방·시계에 즉시 반영한다. 처치 직전 식별된 몸체만 사건에 남긴다. */
function hitBody(state: ExperimentalClockState, target: GameState['player'], source: { id: string; name: string },
  power: number, content: ContentPack, distance?: number, guardKind?: GuardAttackKind) {
  const known = identifiedBodies(state);
  if (target.id === state.game.player.id) {
    const visible = known.has(source.id);
    return applyVolleyHit(state, visible ? source.id : 'unknown', visible ? source.name : '알 수 없는 적', power, content, true, distance, guardKind);
  }
  if (target.id === barrierId(state)) {
    const event = barrierBlock(target, 'enemy');
    const game = { ...state.game, eventLog: [...state.game.eventLog, event] };
    return { ...state, game, publicEvents: known.has(target.id) ? [...state.publicEvents, event] : state.publicEvents };
  }
  const result = resolveInfighting(state.game, target, source, power, content, distance);
  const game = openSanctum(fracture(result.game, content, state.rules));
  const events = publicExperimentalEvents(state.game, game, result.events, known);
  const after = syncEnemySchedules(state, syncEnemyTimers(state, syncPlayerTimers(state, {
    ...state, game, publicEvents: [...state.publicEvents, ...events],
  })));
  return provoke(after, target.id, source.id, enemyCenter);
}

/** 층 밖에서 보낸 시간을 기한에 더해 출발 순간 남은 지연만 보존한다. */
function enterFloor(state: ExperimentalClockState, game: GameState): ExperimentalClockState {
  const saved = state.frozen.find(
    /** 재방문한 층에 동결된 적 시계가 있는지 확인한다. */
    (floor) => floor.depth === game.currentFloor);
  const frozen = [...state.frozen.filter(
    /** 이제 활성화할 층을 동결 목록에서 꺼낸다. */
    (floor) => floor.depth !== game.currentFloor), {
    depth: state.game.currentFloor, leftAt: state.timeMs, enemies: state.enemies.map(releaseFeud), flames: state.flames,
    enemyTimers: state.enemyTimers, respawnTickAt: state.respawnTickAt,
  }];
  const source = saved ?? createExperimentalClock(game, state.rules);
  const elapsed = state.timeMs - (saved?.leftAt ?? 0);
  // 계단 이동 회복 중에 첫 화살이나 저공 공격이 확정되지 않게 한다. 재방문은 기존 일정을 재개한다.
  const floor = getCurrentFloorState(game);
  const opening = !saved && state.rules >= 44 && !floor.map.ground && floor.depth === 2 && floor.enemies.some(e => e.form);
  const grace = opening ? Math.max(0, state.playerReadyAt - state.timeMs) : 0;
  /** 시각이 설정된 효과만 비활성 경과 밀리초만큼 뒤로 옮긴다. */
  const shift = (at: number | undefined) => at === undefined ? undefined : at + elapsed;
  /** 상태·기술의 남은 대기가 휴면 중 줄어들지 않게 한다. */
  const shiftTick = (tick: PlayerTimer) => ({ ...tick, at: tick.at + elapsed });
  return {
    ...state, game, frozen, webs: undefined, bolts: undefined, distantHitAt: undefined, queued: undefined, steering: undefined, sneakHeld: undefined, position: undefined, guard: undefined, riposteUntil: undefined,
    ...(state.rules >= 15 && (floor.map.ground || opening) && { gaze: entryGaze(game, opening, state.rules) }),
    flames: source.flames && { ...source.flames, at: source.flames.at + elapsed },
    respawnTickAt: shift(source.respawnTickAt),
    enemies: source.enemies.map(/** 적 행동과 시야 상실·소리·경계 기억의 시각을 함께 옮긴다. */ entry => ({
      ...entry, at: entry.at + elapsed + grace,
      ...(entry.staggerAt !== undefined && { staggerAt: entry.staggerAt + elapsed }),
      sighting: entry.sighting && { ...entry.sighting, at: entry.sighting.at + elapsed,
        ...(entry.sighting.lostAt !== undefined && { lostAt: entry.sighting.lostAt + elapsed }) },
      ...(entry.sound && { sound: { ...entry.sound, at: entry.sound.at + elapsed } }),
      ...(entry.notice && { notice: { ...entry.notice, at: entry.notice.at + elapsed } }),
    })),
    enemyTimers: source.enemyTimers.map(/** 적마다 재생과 예고·면역·주기 효과의 시점을 복원한다. */ (timer) => ({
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
  const ids = events.flatMap(
    /** 플레이어 공격이 실제 적중한 개체 ID만 뽑는다. */
    e => e.type === 'attacked' && e.attackerId === state.game.player.id ? [e.targetId] : []);
  if (!ids.length) return state;
  const hits = ids.flatMap(/** 맞은 적이 있는 위치를 목격 검사에 제공한다. */ id => {
    const target = floor.enemies.find(/** 피격 전장 안에서 공격 사건의 표적을 식별한다. */ enemy => enemy.id === id);
    return target && !state.game.visible[target.pos.y]?.[target.pos.x] ? [enemyCenter(state, target)] : [];
  });
  if (!hits.length && !directed) return state;
  const origin = playerCenter(state);
  const sighting: Sighting = { impact: true, at: state.timeMs, pos: cell(origin) };
  const enemies = state.enemies.map(/** 직접 맞은 적과 주변 목격자를 구분해 추적 기억을 갱신한다. */ entry => {
    const actor = floor.enemies.find(/** 감지 판정에 필요한 개체를 행동 일정에서 찾는다. */ enemy => enemy.id === entry.id);
    if (!actor) return entry;
    const center = enemyCenter(state, actor);
    if (directed && ids.includes(entry.id)) {
      const released = releaseFeud(entry);
      return { ...released, ...struck(state, actor, released, center, origin, sighting), support: undefined };
    }
    if (directed && pursuing(entry.sighting)) return entry;
    const saw = hits.some(
      /** 방향 감지 규칙이나 이전 거리·차폐 조건으로 목격한 타격이 있는지 검사한다. */
      hit => directed ? witnesses(state, actor, entry, center, hit)
        : Math.hypot(hit.x - center.x, hit.y - center.y) <= 3 &&
        clearPath(floor.map.tiles, center, hit) && exposed(floor.map.ground, center, hit));
    return saw ? { ...entry, sighting, sound: undefined, notice: undefined } : entry;
  });
  return { ...state, enemies, ...(hits.length && { distantHitAt: state.timeMs }) };
}

/** 한 단계의 전투 사건에 준비 시각과 판정 결과를 덧붙인다. 중단된 공격은 소리를 내지 않는다. */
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
  const contact = kind === 'melee' && outcome === 'hit' && usesPressure(before)
    ? pressAttack(before, after, meleeStyle(before.game.player.equippedWeapon, content), enemyCenter) : after;
  const extraHit = kind === 'melee' && outcome === 'hit' ? applyExtraMeleeHit(before, contact, content) : contact;
  const modified = skill ? applySkillDamageModifiers(before, extraHit, skill, content) : extraHit;
  const riposted = applyRiposteBonus(before, modified);
  const synergized = applyClassActionSynergy(before, riposted, skill, kind, pushPath(before, enemyCenter));
  const resolved = noise ? makeSound(synergized, playerCenter(before), noise, enemyCenter) : synergized;
  return recordCombat(before, resolved, {
    start, kind, outcome, ...(intent && 'skillId' in intent && { skillId: intent.skillId }),
  });
}

/** 예약된 행동을 현재 위치·생존·시야로 다시 판정하고 효과와 후속 시계를 확정한다. 무효화된 예약도 소진한다. */
function applyPlayerImpact(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const pending = state.pendingAction;
  if (!pending) return state;
  const cleared: ExperimentalClockState = { ...state, pendingAction: undefined };
  if (state.rules >= 57 && state.air && pending.kind === 'field') return cleared;
  if (state.rules >= 87 && pending.kind === 'ranged' &&
    (pending.intent.kind === 'skill' || (pending.intent.kind === 'aim' && pending.intent.attack === 'skill'))) {
    const multiSkill = content.skills.get(pending.intent.skillId);
    if (multiSkill && multiHitSpecOf(multiSkill)) {
      const aimYaw = pending.intent.kind === 'aim' ? pending.intent.yaw : undefined;
      const dashSpec = state.rules >= 89 && aimYaw !== undefined ? dashSpecOf(multiSkill) : undefined;
      const moved = dashSpec && aimYaw !== undefined && !isActorStunned(cleared.game.player, content)
        && cleared.game.player.stamina >= multiSkill.cost.stamina
        && cleared.game.player.mana >= multiSkill.cost.mana
        && !(cleared.game.player.cooldowns[multiSkill.id] ?? 0)
        ? movePlayerDash(cleared, dashSpec, aimYaw, enemyCenter)
        : undefined;
      const baseState = moved ? moved.state : cleared;
      const movedPrefix = moved?.movedEvent ? [moved.movedEvent] : [];
      const targetId = pending.intent.kind === 'skill'
        ? pending.intent.targetId
        : moved?.struck?.id ?? contacts(getCurrentFloorState(baseState.game).map.tiles, playerCenter(baseState), pending.intent.yaw,
            { reach: multiSkill.range, halfAngle: Math.PI / 4 },
            getCurrentFloorState(baseState.game).enemies.filter(/** 살아 있는 근접 적만 후보로 삼는다. */ e => e.hp > 0),
            getCurrentFloorState(baseState.game).map.ground, baseState.air?.foot)[0]?.id;
      const resultMulti = targetId
        ? executeMultiHitSkill(baseState, multiSkill, targetId, content)
        : (() => {
            if (!dashSpec) return { state: baseState, outcome: 'miss' as const };
            const player = baseState.game.player;
            if (isActorStunned(player, content)) return { state: baseState, outcome: 'interrupted' as const };
            if (player.stamina < multiSkill.cost.stamina || player.mana < multiSkill.cost.mana || (player.cooldowns[multiSkill.id] ?? 0) > 0) {
              return { state: baseState, outcome: 'miss' as const };
            }
            const usedEvent: GameEvent = {
              type: 'skill_used', actorId: player.id, skillId: multiSkill.id, skillName: multiSkill.name, targetPos: player.pos,
            };
            const cooldowns = { ...player.cooldowns, ...(multiSkill.cooldown > 0 ? { [multiSkill.id]: multiSkill.cooldown } : {}) };
            const nextPlayer: Actor = {
              ...player,
              stamina: Math.max(0, player.stamina - multiSkill.cost.stamina),
              mana: Math.max(0, player.mana - multiSkill.cost.mana),
              cooldowns,
            };
            return {
              state: {
                ...baseState,
                game: { ...baseState.game, player: nextPlayer, turn: baseState.game.turn + 1, eventLog: [...baseState.game.eventLog, usedEvent] },
                lastRangedOutcome: { outcome: 'miss' as const, timeMs: baseState.timeMs },
                publicEvents: [...baseState.publicEvents, usedEvent],
              },
              outcome: 'miss' as const,
            };
          })();
      const withMoveEvents = movedPrefix.length
        ? {
            ...resultMulti.state,
            game: { ...resultMulti.state.game, eventLog: [...resultMulti.state.game.eventLog, ...movedPrefix] },
            publicEvents: [...resultMulti.state.publicEvents, ...movedPrefix],
          }
        : resultMulti.state;
      const staggered = dashSpec && targetId && resultMulti.outcome === 'hit'
        ? staggerDashTargets(withMoveEvents, [targetId], dashSpec.staggerMs)
        : withMoveEvents;
      const settled = settleEnemyConsequences(staggered.game, createEnemyTurnState(staggered.game));
      const game = { ...openSanctum(fracture(settled.state, content, state.rules)), eventLog: [...staggered.game.eventLog, ...settled.events] };
      const revealed = visibleEvents(state, game, settled.events);
      const next = syncEnemySchedules(state, syncEnemyTimers(state, syncPlayerTimers(state, {
        ...staggered, game, publicEvents: [...staggered.publicEvents, ...revealed],
      })));
      return recordCombat(state, next, {
        start: pending.start, kind: 'skill', skillId: multiSkill.id, outcome: resultMulti.outcome,
      });
    }
  }
  if (state.rules >= 86 && pending.kind === 'ranged' && pending.intent.kind === 'aim' && pending.intent.attack === 'skill') {
    const dashSkill = content.skills.get(pending.intent.skillId);
    const dashSpec = dashSpecOf(dashSkill);
    if (dashSkill && dashSpec && state.rules >= 89 && dashSkill.aoe?.shape === 'line_pierce') {
      const player = cleared.game.player;
      let outcome: 'hit' | 'miss' | 'interrupted' = 'miss';
      let afterSkill: ExperimentalClockState = cleared;
      if (isActorStunned(player, content)) {
        outcome = 'interrupted';
      } else if (player.stamina >= dashSkill.cost.stamina && player.mana >= dashSkill.cost.mana && !(player.cooldowns[dashSkill.id] ?? 0)) {
        const moved = movePlayerDash(cleared, dashSpec, pending.intent.yaw, enemyCenter);
        const pierced = directImpact(moved.state, pending.intent, content);
        const moveEvents = moved.movedEvent ? [moved.movedEvent] : [];
        if (pierced && !('ok' in pierced) && pierced.kind === 'turn') {
          outcome = 'hit';
          const hitIds = [...new Set(pierced.events.flatMap(
            /** 관통 검기에 명중한 생존 대상 ID를 중복 없이 모은다. */
            e => e.type === 'attacked' && e.attackerId === player.id && e.targetHpAfter > 0 ? [e.targetId] : []))];
          const allEvents = [...moveEvents, ...pierced.events];
          const game: GameState = {
            ...moved.state.game,
            player: pierced.player,
            turn: moved.state.game.turn + 1,
            floors: moved.state.game.floors.map(
              /** 현재 층의 적 상태를 관통 결과로 갱신한다. */
              (f, idx) => idx === moved.state.game.currentFloor - 1 ? pierced.floor : f),
            eventLog: [...moved.state.game.eventLog, ...allEvents],
          };
          const piercedState: ExperimentalClockState = {
            ...moved.state,
            game,
            lastRangedOutcome: { outcome, timeMs: state.timeMs },
            publicEvents: [...moved.state.publicEvents, ...visibleEvents(state, game, allEvents)],
          };
          afterSkill = staggerDashTargets(applySkillDamageModifiers(cleared, piercedState, dashSkill, content), hitIds, dashSpec.staggerMs);
        } else {
          const usedEvent: GameEvent = {
            type: 'skill_used', actorId: player.id, skillId: dashSkill.id, skillName: dashSkill.name, targetPos: moved.endCell,
          };
          const allEvents = [usedEvent, ...moveEvents];
          const cooldowns = { ...player.cooldowns, ...(dashSkill.cooldown > 0 ? { [dashSkill.id]: dashSkill.cooldown } : {}) };
          const nextPlayer: Actor = {
            ...moved.state.game.player,
            stamina: Math.max(0, player.stamina - dashSkill.cost.stamina),
            mana: Math.max(0, player.mana - dashSkill.cost.mana),
            cooldowns,
          };
          const game: GameState = {
            ...moved.state.game,
            player: nextPlayer,
            turn: moved.state.game.turn + 1,
            eventLog: [...moved.state.game.eventLog, ...allEvents],
          };
          afterSkill = {
            ...moved.state,
            game,
            lastRangedOutcome: { outcome: 'miss', timeMs: state.timeMs },
            publicEvents: [...moved.state.publicEvents, ...allEvents],
          };
        }
      }
      const settled = settleEnemyConsequences(afterSkill.game, createEnemyTurnState(afterSkill.game));
      const game = { ...openSanctum(fracture(settled.state, content, state.rules)), eventLog: [...afterSkill.game.eventLog, ...settled.events] };
      const revealed = visibleEvents(state, game, settled.events);
      const next = syncEnemySchedules(state, syncEnemyTimers(state, syncPlayerTimers(state, {
        ...afterSkill, game, publicEvents: [...afterSkill.publicEvents, ...revealed],
      })));
      return recordCombat(state, next, {
        start: pending.start, kind: 'skill', skillId: dashSkill.id, outcome,
      });
    }
    if (dashSkill && dashSpec) {
      const dashed = resolvePlayerDash(cleared, dashSkill, pending.intent.yaw, content, enemyCenter);
      const modified = applySkillDamageModifiers(cleared, dashed.state, dashSkill, content);
      const settled = settleEnemyConsequences(modified.game, createEnemyTurnState(modified.game));
      const game = { ...openSanctum(fracture(settled.state, content, state.rules)), eventLog: [...modified.game.eventLog, ...settled.events] };
      const revealed = visibleEvents(state, game, settled.events);
      const next = syncEnemySchedules(state, syncEnemyTimers(state, syncPlayerTimers(state, {
        ...modified,
        game,
        publicEvents: [...modified.publicEvents, ...revealed],
      })));
      return recordCombat(state, next, {
        start: pending.start, kind: 'skill', skillId: dashSkill.id, outcome: dashed.outcome,
      });
    }
  }
  const directMelee = pending.kind === 'ranged' && pending.intent.kind === 'aim' && pending.intent.attack === 'melee';
  let dir: Direction | undefined;
  if (pending.kind === 'move') {
    if (occupied(state, pending.dir)) return cleared;
    if (state.rules >= 6) {
      const to = offsetCoord(state.game.player.pos, pending.dir);
      if (!waypoint(state.game, state.game.player.pos, to) || isActorStunned(state.game.player, content)) return cleared;
      const game = crossCell(state.game, to);
      const events = game.eventLog.slice(state.game.eventLog.length);
      return syncPlayerTimers(state, {
        ...cleared, game, position: undefined,
        publicEvents: [...state.publicEvents, ...visibleEvents(state, game, events)],
      });
    }
    dir = pending.dir;
  } else if (pending.kind === 'melee') {
    const target = projectObservation(state.game, content).visibleEnemies.find(
      /** 준비 때의 근접 대상이 여전히 보이는지 확인한다. */
      (enemy) => enemy.id === pending.targetId);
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
    ? upkeepAction(state, pending.action, content)
    : pending.kind === 'travel'
    ? applyPlayerAction(state.game, typeof pending.action === 'string' ? { type: pending.action } : pending.action, content)
    : pending.kind === 'ranged'
      ? pending.intent.kind === 'aim' ? directImpact(state, pending.intent, content)
        : castEffects(state, pending.intent, content)
      : dir && applyPlayerAction(state.game, { type: 'move', dir }, content, 'normal', 'external', { barrierId: barrierId(state) });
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
  const stairs = content.scenarios.get(state.game.scenarioId)?.graph?.nodes.find(
    /** 도착 노드의 설정을 읽어 전장 전환 조건을 결정한다. */
    n => n.id === result.floor.nodeId)?.stairsChoice;
  const course = activeCourse(content.scenarios.get(state.game.scenarioId), state.game.currentFloor);
  const hall = hallTransition(result.floor, course, result.events, state.rules);
  const triggered = (result.relicCollected || Boolean(hall)) && !state.game.relicCollected;
  const ring = triggered && state.rules >= 20 && course === 'court';
  const activated = hall ?? (ring ? ringBell(result.floor, content, state.rules >= 25 && fieldCompanies(state.game.scenarioId, state.rules))
    : triggered && course === 'bridge' ? lowerBridge(result.floor)
    : stairs && result.events.some(
      /** 이번 조우 선택으로 계단이 내려오는지 검사한다. */
      e => e.type === 'encounter_resolved' && e.choiceId === stairs)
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
    floors: state.game.floors.map(
      /** 변경된 지형과 시야를 플레이어가 있는 층에만 반영한다. */
      (entry, index) => index === state.game.currentFloor - 1 ? floor : entry),
    eventLog: [...state.game.eventLog, ...events],
  };
  if (state.rules >= 10 && pending.kind === 'travel' && pending.action === 'pickup') {
    const picked = events.find(
      /** 자동 장착 검토의 근거가 되는 실제 습득 사건을 찾는다. */
      event => event.type === 'item_picked_up');
    const item = picked && game.player.inventory.find(
      /** 이번에 얻어 가방에 남은 장비 개체를 조회한다. */
      entry => entry.id === picked.itemId);
    if (item) game = upgrade(game, item, content, state.rules);
  }
  if (pending.kind === 'melee' || pending.kind === 'ranged') {
    const settled = settleEnemyConsequences(game, createEnemyTurnState(game));
    game = { ...openSanctum(fracture(settled.state, content, state.rules)), eventLog: [...game.eventLog, ...settled.events] };
  }
  const revealed = visibleEvents(state, game, game.eventLog.slice(state.game.eventLog.length));
  const blocked = revealed.some(e => e.type === 'barrier_blocked' && e.source === 'player') &&
    !revealed.some(e => e.type === 'attacked' && e.attackerId === game.player.id);
  return syncEnemySchedules(state, syncEnemyTimers(state, syncPlayerTimers(state, {
    ...(state.rules >= 17 && pending.kind === 'ranged' || directional(state) && pending.kind === 'melee' ? alertWitnesses(cleared, result.events) : cleared),
    ...(ring && state.trail && { trail: state.trail.filter(
      /** 종이 울리며 탐색 기록이 무효화된 칸의 흔적을 현재 층에서만 제거한다. */
      p => p.depth !== game.currentFloor || floor.explored[p.y]?.[p.x]) }),
    loadout: syncLoadout(state.loadout, state.game, game),
    position: pending.kind === 'move' ? undefined : state.position,
    game,
    publicEvents: [...state.publicEvents, ...revealed],
    lastRangedOutcome: pending.kind === 'ranged' && !directMelee ? {
      outcome: blocked ? 'blocked' : pending.intent.kind === 'cast' || pending.intent.kind === 'self' ? 'resolved' : 'hit',
      timeMs: state.timeMs,
    } : state.lastRangedOutcome,
    lastMeleeOutcome: pending.kind === 'melee' || directMelee ? { outcome: blocked ? 'blocked' : 'hit', timeMs: state.timeMs } : state.lastMeleeOutcome,
  })), ring && directional(state) ? result.player.pos : undefined);
}

/** 100ms마다 노출을 한 번만 적립한다. 동시각 이동과 공격 뒤의 재확인은 누적 시간을 늘리지 않는다. */
function sampleWatches(state: ExperimentalClockState): ExperimentalClockState {
  const actors = getCurrentFloorState(state.game).enemies;
  const player = playerCenter(state);
  const enemies = state.enemies.map(/** 감시 시점마다 행동 일정에 맞춰 적의 노출·목격 기억을 갱신한다. */ (entry, index) => {
    const actor = actors[index]?.id === entry.id ? actors[index] : actors.find(
      /** 층의 적 순서가 다르면 ID로 감시 개체를 찾는다. */
      e => e.id === entry.id);
    if (!actor || actor.pendingTelegraph) return entry;
    const { facing, notice, sighting, sound } = watch(state, actor, entry, player, enemyCenter(state, actor, entry), sampleMs);
    const rival = entry.feud && actors.find(e => e.id === entry.feud?.target);
    const heading = rival ? entry.windup?.yaw ?? bearing(enemyCenter(state, actor, entry), enemyCenter(state, rival)) : facing;
    return { ...entry, facing: heading, notice, sighting, sound };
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
    clearPath(tiles, center, player) && exposed(ground, center, player, (enemy.form ? forms[enemy.form].height * .75 : eyeHeight) + liftOf(state, enemy), 1.29 + lift);
  return perceive(state, memory, player, center, enemy.fovRadius, visible);
}

/** null은 직접 공격을 준비하지 않았음을 뜻한다. 규칙 1~3의 일정에는 이 필드가 없다. */
function prepareEnemy(state: ExperimentalClockState, id: string, content: ContentPack): Windup | null | undefined {
  if (state.rules < 4) return undefined;
  const floor = getCurrentFloorState(state.game);
  const enemy = floor.enemies.find(/** 다음 준비를 시작할 적의 상태와 보유 기술을 조회한다. */ e => e.id === id);
  if (!enemy || enemy.pendingTelegraph || isActorStunned(enemy, content)) return null;
  if (enemy.stature && enemy.flight && liftOf(state, enemy) > 0) return null;
  const definition = content.enemies.get(enemy.kind);
  const player = playerCenter(state);
  // 공격은 걸음이 끝나는 시점에 발동하므로 도착점에서의 방향을 미리 고정한다.
  const dx = player.x - enemy.pos.x, dy = player.y - enemy.pos.y;
  const distance = Math.hypot(dx, dy);
  const wing = wingOf(enemy);
  if (wing && enemy.form) {
    if (distance > wing.range || !clearPath(floor.map.tiles, enemy.pos, player)) return null;
    const yaw = Math.atan2(dx, -dy);
    const duration = forms[enemy.form].windup;
    if (wing.attack === 'dive' || wing.attack === 'pair') {
      if (landingSite(state, enemy, cell(player), false)) return { yaw, duration, ranged: false, mark: player };
      if (distance > 1.7) return null;
    }
    return { yaw, duration, ranged: false };
  }
  if (enemy.form === 'duelist') return planDraw(floor.map, enemy.pos, player);
  if (enemy.form === 'beetle' && distance <= 3.6 && clearPath(floor.map.tiles, enemy.pos, player)) {
    const yaw = Math.round(Math.atan2(dx, -dy) * 4 / Math.PI) * Math.PI / 4;
    return { yaw, ranged: false, rush: 3, duration: forms.beetle.windup };
  }
  if (enemy.form === 'weaver' && distance <= 5 && !state.webs && clearPath(floor.map.tiles, enemy.pos, player)) {
    return { yaw: Math.atan2(dx, -dy), mark: player, ranged: false, web: true, duration: forms.weaver.windup };
  }
  if (enemy.form) {
    if (distance > 2.18 || !clearPath(floor.map.tiles, enemy.pos, player)) return null;
    return { yaw: Math.atan2(dx, -dy), ranged: false, duration: forms[enemy.form].windup };
  }
  if (giant(enemy)) return guardianAim(enemy, player, state.enemies.find(
    /** 같은 수호자 공격이 이어지지 않도록 직전 공격을 찾는다. */
    step => step.id === id)?.lastStrike);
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

/** 준비한 방향·높이 또는 지면 표식이 현재 플레이어 몸체에 닿는지 지형까지 반영해 판정한다. */
function enemyConnects(state: ExperimentalClockState, enemy: GameState['player'], aim: Windup, preview = false) {
  const floor = getCurrentFloorState(state.game);
  if (aim.strike) return guardianContact(state.game, enemy, playerCenter(state), aim.strike, aim.yaw, aim.mark);
  if (aim.mark) {
    const { tiles, ground } = getCurrentFloorState(state.game).map;
    return inBlast(tiles, aim.mark, volley.blast, playerCenter(state), ground);
  }
  const strideLength = Math.hypot(Math.round(Math.sin(aim.yaw)), Math.round(Math.cos(aim.yaw)));
  const shape = aim.rush ? { reach: 1.4 + (preview ? (aim.rush - 1) * strideLength : 0), halfAngle: .1 } : enemy.form ? { reach: 1.95, halfAngle: .18 } : aim.ranged ? { reach: enemy.rangedRange ?? 0, halfAngle: 0 } : arcs.sword;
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
function pursuit(state: ExperimentalClockState, actor: GameState['player'], goal: GameState['player']['pos'], visible: boolean, rival?: string) {
  const floor = getCurrentFloorState(state.game);
  const wing = wingOf(actor);
  const lift = wing?.motion === 'step' ? wing.lift : liftOf(state, actor);
  const occupied = floor.enemies.filter(/** 추격자 자신을 제외한 생존 적을 장애물로 본다. */ e => e.hp > 0 && e.id !== actor.id);
  const path = findPath(actor.pos, goal, floor.map.width, floor.map.height,
    /** 벽과 다른 적이 차지한 칸을 피하는 추격 경로만 허용한다. */
    point => {
      const tile = floor.map.tiles[point.y]?.[point.x];
      return Boolean(tile && tile !== 'wall' && !occupied.some(
        /** 경로 후보가 다른 적의 목적 칸과 겹치는지 검사한다. */
        other => other.id !== rival && sameCoord(other.pos, point)));
    },
    floor.map.ground
      ? /** 지면 경유점과 현재 비행 높이에서의 통과 여부를 함께 확인한다. */
        (from, to) => Boolean(waypoint(state.game, from, to, lift)) &&
          flyThrough(state, actor, from, to, lift, lift)
      : undefined);
  const player = playerCenter(state);
  const bodies = [player, ...occupied.map(
    /** 점유 칸과 별개로 이동 중인 개체의 실제 중심을 수집한다. */
    other => enemyCenter(state, other))];
  const gap = pursuitGap(actor, state.rules);
  /** 추격할 첫 보폭의 경유점과 종점에서 플레이어·다른 적과의 간격을 검사한다. */
  const clear = (to: GameState['player']['pos']) => {
    const middle = waypoint(state.game, actor.pos, to, lift);
    return middle && flyThrough(state, actor, actor.pos, to, lift, lift) && !sameCoord(to, state.game.player.pos) && !occupied.some(
      /** 다른 적이 차지할 도착점으로 걸음을 시작하지 않는다. */
      e => sameCoord(e.pos, to)) &&
      !bodies.some(
        /** 몸체 중심이 경유점이나 도착점에 두 반경보다 가까우면 진입을 막는다. */
        point => Math.hypot(middle.x - point.x, middle.y - point.y) < gap ||
          Math.hypot(to.x - point.x, to.y - point.y) < gap);
  };
  // 열린 방에서만 측면 한 걸음. 거리가 줄어드는 후보가 없으면 정면 경로를 쓴다.
  if (actor.form && actor.form !== 'beetle' && visible) {
    const dx = goal.x - actor.pos.x, dy = goal.y - actor.pos.y;
    const d = Math.hypot(dx, dy);
    const flank = DIRECTIONS.map(dir => offsetCoord(actor.pos, dir)).filter(p =>
      Math.hypot(goal.x - p.x, goal.y - p.y) < d - .4 &&
      Math.abs((p.x - actor.pos.x) * dy - (p.y - actor.pos.y) * dx) > d * .55 &&
      clearPath(floor.map.tiles, actor.pos, p) && clearPath(floor.map.tiles, p, goal) && clear(p));
    if (d > 2.18 && flank[0]) return flank[0];
  }
  const to = path?.[0];
  if (to && clear(to)) return to;
  // 대각선 경사면에서 상대의 칸은 비어 있지 않다. 한 칸 옆의 열린 공격 위치를 먼저 찾는다.
  if (rival && to && sameCoord(to, goal)) {
    return DIRECTIONS.map(dir => offsetCoord(actor.pos, dir)).find(p =>
      Math.hypot(goal.x - p.x, goal.y - p.y) === 1 && clear(p) && clearPath(floor.map.tiles, p, goal));
  }
  // 같은 인접 칸이라도 중심이 벽 쪽에 치우치면 거리가 길다. 실제로 가까워지는 옆 칸을 찾는다.
  if (!visible || (to ? !sameCoord(to, state.game.player.pos) : !actor.stature || !actor.flight)) return undefined;
  /** 플레이어의 보간된 중심까지 남은 직선거리를 칸 단위로 구한다. */
  const distance = (point: GameState['player']['pos']) => Math.hypot(player.x - point.x, player.y - point.y);
  if (distance(actor.pos) <= arcs.sword.reach + bodyRadius) return undefined;
  return DIRECTIONS.map(/** 정면에서 공격이 닿지 않을 때 옆으로 이동할 인접 칸을 만든다. */ dir => offsetCoord(actor.pos, dir))
    .filter(/** 막히지 않고 실제 거리가 줄어드는 칸만 남긴다. */ point => clear(point) && distance(point) < distance(actor.pos))
    .sort(/** 플레이어 중심에 가장 가까워지는 보폭부터 선택한다. */ (a, b) => distance(a) - distance(b))[0];
}

/** 보이는 두 체형의 첫 타격은 최소 450ms 띄운다. 돌진 중인 마지막 보폭도 보호한다. */
function crossingDelay(state: ExperimentalClockState, actor: GameState['player'], at: number, den: boolean) {
  const { enemies, map } = getCurrentFloorState(state.game);
  if (!state.game.visible[actor.pos.y]?.[actor.pos.x] || !visibleBody(state, actor, map.ground)) return 0;
  for (const step of state.enemies) {
    if (!step.windup || step.id === actor.id) continue;
    const end = step.at + ((step.windup.rush ?? 1) - 1) * 160;
    if (at <= step.at - 450 || at >= end + 450) continue;
    const other = enemies.find(e => e.id === step.id);
    if (other && (other.form || den && step.windup.ranged) && state.game.visible[other.pos.y]?.[other.pos.x] && visibleBody(state, other, map.ground)) return end + 450 - at;
  }
  return 0;
}

/** 직접 목격과 지휘 상태로 다음 공격 준비 또는 회복을 정한다. 같은 부대의 경고와 명중 시각은 분산한다. */
function nextSchedule(state: ExperimentalClockState, schedule: EnemySchedule, actor: GameState['player'] | undefined,
  { sighting, notice, sound, facing }: Awareness, content: ContentPack): EnemySchedule {
  const sees = sighting?.at === state.timeMs && pursuing(sighting);
  const rank = actor?.company?.rank;
  const support = schedule.support;
  const joining = support && actor && !sighting && support.until > state.timeMs && !sameCoord(support.pos, actor.pos) &&
    state.enemies.some(
      /** 집결을 시작한 대장이 아직 명령을 유지하는지 확인한다. */
      e => e.id === schedule.commander && e.rallyAt !== undefined) &&
    // 대장이 집결 칸을 가로지르는 동안에는 같은 명령을 유지한다. 점유 중에는 걸어 들어가지 않는다.
    !getCurrentFloorState(state.game).enemies.some(
      /** 지원 칸이 막히면 명령을 풀되 규칙 37부터는 대장이 잠시 지나는 경우를 허용한다. */
      e => sameCoord(e.pos, support.pos) &&
        (state.rules < 37 || e.id !== schedule.commander));
  const rallyAt = rank === 'captain' && sighting && sighting.lostAt === undefined &&
    (state.rules < 27 || !sighting.impact) ? schedule.rallyAt ?? state.timeMs : undefined;
  const leader = actor && sees ? officer(state, actor) : undefined;
  const common = { id: schedule.id, sighting, ...(schedule.lastPattern && { lastPattern: schedule.lastPattern }), ...(schedule.feud && { feud: schedule.feud }),
    ...(schedule.staggerAt !== undefined && state.timeMs - schedule.staggerAt < poiseMs && { staggerAt: schedule.staggerAt }), ...(facing !== undefined && { facing }), ...(notice && { notice }), ...(sound && !joining && { sound }), ...(rallyAt !== undefined && { rallyAt }),
    ...(leader && { commander: leader.id }), ...(joining && { support, commander: schedule.commander }) };
  const burst = schedule.windup?.barrage;
  if (burst && actor) {
    const config = patterns[burst.pattern];
    if (isActorStunned(actor, content) || burst.stage === 'lock' && (schedule.feud || burst.shot === config.shots)) {
      return { ...common, lastPattern: burst.pattern, barrageRecovery: true, phase: 'ready', at: state.timeMs + config.recovery };
    }
    const player = playerCenter(state);
    const open = clearPath(getCurrentFloorState(state.game).map.tiles, actor.pos, player);
    const windup = planBarrage(actor, player, burst.pattern, burst, open ? undefined : schedule.windup?.yaw);
    return { ...common, phase: 'impact', windup, at: state.timeMs + windup.duration };
  }
  if (actor?.form === 'longbow' && schedule.phase === 'ready' && !schedule.feud) {
    return { ...common, ...prepareLongbow(state, actor, playerCenter(state), sees && !isActorStunned(actor, content),
      Boolean(schedule.drawingBow)) };
  }
  if (actor?.form === 'mage' && !schedule.feud) {
    const player = playerCenter(state);
    // 법구는 제자리에 남는다. 시야를 잃으면 새 장벽을 펴지 않고 100ms 간격으로 확인한다.
    if (!sees || isActorStunned(actor, content) ||
      Math.hypot(player.x - actor.pos.x, player.y - actor.pos.y) > (actor.rangedRange ?? 0) ||
      !clearPath(getCurrentFloorState(state.game).map.tiles, actor.pos, player)) {
      return { ...common, phase: 'ready', at: state.timeMs + sampleMs };
    }
    const windup = planBarrage(actor, player, 'salvo');
    return { ...common, phase: 'impact', windup, at: state.timeMs + windup.duration };
  }
  if (schedule.phase === 'impact') {
    if (actor?.form) {
      const recovery = forms[actor.form].recovery;
      return { ...common, phase: 'ready', at: state.timeMs + (schedule.windup ? recovery : 260),
        ...(schedule.windup && { recoveryYaw: schedule.windup.yaw }) };
    }
    const lastStrike = schedule.windup?.strike ?? schedule.lastStrike;
    if (lastStrike && actor && giant(actor)) {
      const recovery = actor.bossPhase === 3 ? 1200 : 1450;
      return { ...common, phase: 'ready', at: state.timeMs + recovery, lastStrike };
    }
    if (schedule.windup?.ranged && actor &&
      campaignCombat(state.game.scenarioId, state.rules) && shootsArrow(actor, content)) {
      const recovery = content.scenarios.get(state.game.scenarioId)?.adventureAttackRecoveryMs ?? 950;
      return { ...common, phase: 'ready', at: state.timeMs + recovery };
    }
    const delay = rank && schedule.windup ? schedule.windup.mark ? 1800 : 950 : ENEMY_RECOVERY_MS;
    return { ...common, phase: 'ready', at: state.timeMs + delay };
  }
  if (schedule.feud && actor && !actor.pendingTelegraph) {
    const aim = isActorStunned(actor, content) ? null : prepareRevenge(state, schedule, actor, enemyCenter);
    if (aim && state.timeMs + aim.duration >= schedule.feud.until) {
      return { ...common, phase: 'ready', at: schedule.feud.until };
    }
    return { ...common, phase: 'impact', at: state.timeMs + (aim ? aim.duration : ENEMY_WINDUP_MS),
      from: schedule.from, windup: aim ?? null };
  }
  if (state.rules >= 49 && actor?.stature === 'heart' && sees && !isActorStunned(actor, content) &&
    fieldCompanies(state.game.scenarioId, state.rules)) {
    const player = playerCenter(state);
    if (Math.hypot(player.x - actor.pos.x, player.y - actor.pos.y) >= 4) {
      const windup = planBarrage(actor, player, nextPattern(schedule.lastPattern));
      return { ...common, phase: 'impact', windup, at: state.timeMs + windup.duration };
    }
  }
  let aim = state.rules >= 7 && !sees ? null : prepareEnemy(state, schedule.id, content);
  const den = state.rules >= 44 && aim && !rank &&
    patrolAt(content.scenarios.get(state.game.scenarioId), getCurrentFloorState(state.game)) === 'den';
  const archer = den && aim?.ranged;
  const ordinary = actor && aim && !actor.form && !actor.stature && !rank &&
    campaignCombat(state.game.scenarioId, state.rules) ? attackDelay(actor, aim.ranged, content) : undefined;
  if (state.rules >= 44 && actor && aim && (actor.form || archer)) {
    const wait = crossingDelay(state, actor, state.timeMs + (aim.duration ?? 750), Boolean(den));
    if (wait) return { ...common, phase: 'ready', at: state.timeMs + wait };
  }
  if ((aim?.strike || actor?.form) && aim?.duration) {
    return { ...common, phase: 'impact', at: state.timeMs + aim.duration, windup: aim };
  }
  if (ordinary && aim) return { ...common, phase: 'impact', at: state.timeMs + ordinary,
    from: schedule.from, windup: { ...aim, duration: ordinary } };
  const flank = leader?.phase === '포위';
  const duration = archer ? 750 : !rank || !aim ? ENEMY_WINDUP_MS : aim.mark ? 1200 : aim.ranged ? flank ? 500 : 750
    : rank === 'shield' || rank === 'captain' ? 800 : flank ? 400 : 550;
  const at = state.timeMs + duration;
  if (aim && rank) {
    // 경고 시작과 타격을 함께 분산한다. 다른 부대의 숨은 행동으로 예고가 바뀌지 않는다.
    const busy = state.enemies.filter(/** 현재 공격을 준비하는 같은 부대원만 간격 계산에 넣는다. */ entry => entry.windup &&
      getCurrentFloorState(state.game).enemies.some(
        /** 다른 부대의 숨은 일정이 내 부대의 예고를 바꾸지 않도록 소속을 비교한다. */
        e => e.id === entry.id && e.company?.band === actor?.company?.band));
    const blocked = busy.length >= 2 || busy.some(
      /** 명중 간격 260ms 또는 예고 시작 간격 220ms가 확보되지 않으면 공격을 미룬다. */
      e => Math.abs(e.at - at) < 260 ||
        state.timeMs - (e.at - (e.windup?.duration ?? ENEMY_WINDUP_MS)) < 220);
    if (blocked || state.rules < 27 && leader?.phase === '측면 준비' || rank === 'bow' && flank && actor &&
      formationGoal(state, actor, sighting?.pos) !== sighting?.pos) aim = null;
    else aim = { ...aim, duration };
  }
  return { ...common, phase: 'impact', at: aim ? at : state.timeMs + ENEMY_WINDUP_MS,
    ...(state.rules >= 8 && schedule.from && schedule.staggerAt !== state.timeMs - staggerMs ? { from: schedule.from } : {}), windup: aim };
}

/** 고정 방위 한 칸을 훑는다. 출발 뒤 남이 들어온 경우 제자리에서 물고 회복한다. */
function lunge(state: ExperimentalClockState, actor: GameState['player'], yaw: number) {
  const from = actor.pos;
  const to = { x: from.x + Math.round(Math.sin(yaw)), y: from.y - Math.round(Math.cos(yaw)) };
  const floor = getCurrentFloorState(state.game);
  if (!waypoint(state.game, from, to, 0) || !clearPath(floor.map.tiles, from, to) ||
    sameCoord(state.game.player.pos, to)) return undefined;
  const dx = to.x - from.x, dy = to.y - from.y;
  const blocked = (p: Coord, radius: number) => {
    const t = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p.x - from.x - t * dx, p.y - from.y - t * dy) < radius;
  };
  const gap = separation(actor.stature, actor.form);
  if (blocked(playerCenter(state), gap) || floor.enemies.some(e => e.id !== actor.id &&
    (blocked(e.pos, gap) || blocked(enemyCenter(state, e), gap)))) return undefined;
  return to;
}

/** 즉발 사격은 고정 광선과 현재 몸체의 첫 수평 접점을 쓴다. 돌진·강하는 접촉 공격이다. */
function incomingDistance(state: ExperimentalClockState, actor: GameState['player'], pack: ContentPack, windup?: Windup | null) {
  const mark = actor.pendingTelegraph?.targetPos;
  if (mark && actor.flight !== 'dive' && pack.enemies.get(actor.kind)?.role === 'area_control') {
    return Math.hypot(mark.x - actor.pos.x, mark.y - actor.pos.y);
  }
  if (!windup?.ranged) return;
  return contactDistance(actor.pos, playerCenter(state), windup.yaw, bodyRadius);
}

/** 보복 추격은 상대의 칸을 목표로만 허용한다. 첫 보폭이 막히면 다음 준비부터 원래 감지를 쓴다. */
function retaliate(state: ExperimentalClockState, actor: GameState['player'], rival: GameState['player'],
  content: ContentPack, aim?: Windup | null): ExperimentalClockState {
  if (isActorStunned(actor, content)) return state;
  if (aim) {
    return revengeContact(state, actor, rival, enemyCenter, aim.yaw)
      ? hitBody(state, rival, actor, actor.attack, content) : state;
  }
  const to = pursuit(state, actor, rival.pos, false, rival.id);
  const floor = getCurrentFloorState(state.game);
  if (!to) return { ...state, enemies: state.enemies.map(e => e.id === actor.id ? releaseFeud(e) : e) };
  const enemies = floor.enemies.map(e => e.id === actor.id ? { ...e, pos: to } : e);
  const floors = state.game.floors.map(f => f === floor ? { ...floor, enemies } : f);
  return { ...state, game: { ...state.game, floors },
    enemies: state.enemies.map(e => e.id === actor.id ? { ...e, from: actor.pos } : e) };
}

/** 한 적의 행동을 공간 판정과 함께 확정하고 착지·회복·공개 사건과 효과 일정을 반영한다. 사라진 적은 건너뛴다. */
function applyEnemy(state: ExperimentalClockState, id: string, content: ContentPack, windup?: Windup | null): ExperimentalClockState {
  const phase = createEnemyTurnState(state.game);
  const index = phase.enemies.findIndex(/** 전이 직전의 적 배열에서 실행할 개체를 ID로 찾는다. */ (enemy) => enemy.id === id);
  if (index < 0) return state;
  const actor = phase.enemies[index];
  if (!actor) return state;
  if (windup?.draw) {
    return isActorStunned(actor, content) ? state : advanceDraw(state, actor, windup.draw, playerCenter(state), enemyCenter, content);
  }
  if (windup?.barrage) {
    if (windup.barrage.stage === 'aim' || isActorStunned(actor, content)) return state;
    const kind = windup.barrage.pattern;
    let fired = state;
    for (const yaw of directions(kind, windup.yaw)) fired = launchBolt(fired, actor, yaw, 0, kind);
    return fired;
  }
  const feud = state.enemies.find(e => e.id === id)?.feud;
  if (feud && (!windup || windup.reprisal) && !actor.pendingTelegraph) {
    const rival = phase.enemies.find(e => e.id === feud.target);
    if (rival) return retaliate(state, actor, rival, content, windup);
  }
  if (windup?.reprisal) return state;
  const wing = wingOf(actor);
  if (wing && windup?.mark && !isActorStunned(actor, content)) {
    const floor = getCurrentFloorState(state.game);
    const target = cell(windup.mark);
    const to = landingSite(state, actor, target, true) ?? actor.pos;
    const enemies = floor.enemies.map(e => e.id === id ? { ...e, pos: to } : e);
    const floors = state.game.floors.map(f => f === floor ? { ...f, enemies } : f);
    const timers = state.enemies.map((e): EnemySchedule => {
      if (e.id !== id || wing.attack !== 'pair') return e;
      return { ...e, phase: 'impact', at: state.timeMs + 680, recoveryYaw: undefined,
        windup: { yaw: windup.yaw, duration: 680, second: true, ranged: false } };
    });
    const landed = { ...state, game: { ...state.game, floors }, enemies: timers };
    // 벽이나 점유 때문에 출발지로 물러나면 목표에 닿지 않은 강하로 피해를 주지 않는다.
    const hit = Math.max(Math.abs(to.x - target.x), Math.abs(to.y - target.y)) <= 1 &&
      inBlast(floor.map.tiles, windup.mark, 1, playerCenter(state), floor.map.ground);
    return hit && (!state.air || state.air.foot - groundHeight(floor.map.ground, playerCenter(state)) < 1)
      ? applyVolleyHit(landed, id, actor.name, actor.attack, content, false) : landed;
  }
  if (windup?.rush && windup.rush > 0 && !isActorStunned(actor, content) && !enemyConnects(state, actor, windup)) {
    const pos = lunge(state, actor, windup.yaw);
    if (pos) {
      const current = getCurrentFloorState(state.game);
      const enemies = current.enemies.map(e => e.id === actor.id ? { ...e, pos } : e);
      const floors = state.game.floors.map(f => f === current ? { ...f, enemies } : f);
      const remaining = windup.rush - 1;
      const timers = state.enemies.map((e): EnemySchedule => {
        if (e.id !== actor.id) return e;
        if (!remaining) return { ...e, from: actor.pos };
        return { ...e, phase: 'impact', from: actor.pos, recoveryYaw: undefined,
          at: state.timeMs + 160, windup: { ...windup, rush: remaining } };
      });
      return { ...state, game: { ...state.game, floors }, enemies: timers };
    }
  }
  if (windup?.web && windup.mark) {
    if (isActorStunned(actor, content)) return state;
    return { ...state, webs: [...(state.webs ?? []), { pos: windup.mark, until: state.timeMs + silk.duration }] };
  }
  const mark = windup?.mark;
  const reach = mark ? Math.hypot(mark.x - actor.pos.x, mark.y - actor.pos.y) : undefined;
  if (giant(actor)) {
    return windup?.strike && !isActorStunned(actor, content) && enemyConnects(state, actor, windup)
      ? applyVolleyHit(state, id, actor.name, strikes[windup.strike].power, content, windup.strike !== 'sweep', reach,
        windup.strike === 'fissure' ? 'unblockable' : 'melee') : state;
  }
  if (windup?.ranged && (actor.form === 'longbow' ||
    campaignCombat(state.game.scenarioId, state.rules) && shootsArrow(actor, content))) {
    return isActorStunned(actor, content) ? state : launchBolt(state, actor, windup.yaw, windup.slope ?? 0);
  }
  if (windup && actor.company && !isActorStunned(actor, content)) {
    if (windup.mark) return enemyConnects(state, actor, windup)
      ? applyVolleyHit(state, id, actor.name, volley.magic, content, true, reach, 'unblockable') : state;
    if (windup.ranged) return launchBolt(state, actor, windup.yaw, windup.slope ?? 0);
  }
  const direct = windup === undefined ? undefined : windup === null ? 'approach'
    : !enemyConnects(state, actor, windup) ? 'miss' : windup.ranged ? 'shoot' : 'melee';
  const warning = actor.pendingTelegraph;
  const { tiles, ground } = getCurrentFloorState(state.game).map;
  const areaHit = state.rules >= 5 && warning
    ? inBlast(tiles, warning.targetPos, warning.radius, playerCenter(state), ground)
    : undefined;
  const entry = state.enemies.find(/** 이 적에게 남은 목격·지원·소리 기억을 가져온다. */ entry => entry.id === id);
  const seen = entry?.sighting;
  const search = entry && directional(state) ? investigate(entry, actor, getCurrentFloorState(state.game).map,
    state.timeMs, campaignCombat(state.game.scenarioId, state.rules)) : undefined;
  const identified = seen?.at === state.timeMs && pursuing(seen);
  const goal = entry?.support?.pos ?? entry?.sound?.pos ?? search ?? formationGoal(state, actor, seen?.pos) ??
    (directional(state) && actor.company && !sameCoord(actor.pos, actor.company.home) ? actor.company.home : undefined);
  // 격자 사거리 안에서도 높이나 실거리 때문에 쏠 수 없으면 다음 사선으로 전진한다.
  const reposition = state.rules >= 27 && actor.company?.rank === 'bow' && direct === 'approach' &&
    identified && !prepareEnemy(state, id, content);
  const sight = state.rules >= 7 ? {
    visible: !reposition && identified && goal === seen.pos, target: goal,
  } : undefined;
  const distance = usesFalloff(state) ? incomingDistance(state, actor, content, windup) : undefined;
  const navigation = state.rules >= 6 ? {
    sight, distance,
    ...(state.rules >= 77 && actor.kind === 'sc_lord_viper' && { telegraphLabel: '여왕의 충격파' }),
    ...(state.rules >= 77 && actor.kind === 'poison_mushroom' && { telegraphLabel: '포자 폭발' }),
    /** 현재 시야와 실제 지형을 반영한 추격 한 걸음을 공통 적 행동에 제공한다. */
    route: (goal: GameState['player']['pos']) => pursuit(state, actor, goal, sight?.visible ?? true),
  } : undefined;
  const result = runSingleEnemyTurn(state.game, phase, index, content, 'normal', 'external', direct, areaHit, navigation);
  const walked = state.rules >= 6 && result.events.find(
    /** 행동한 적 자신의 이동 사건만 위치 보간의 근거로 쓴다. */
    event => event.type === 'moved' && event.actorId === id);
  // 예고 지점이 점유되면 고정 순서로 인접한 착지면을 찾는다. 피해 중심은 바꾸지 않는다.
  const intended = actor.flight === 'dive' && warning && result.events.some(
    /** 예고가 실제 실행된 순간에만 급강하 착지점을 정한다. */
    e => e.type === 'telegraph_executed')
    ? warning.targetPos : undefined;
  const diving = actor.flight === 'dive' && actor.stature;
  const landing = intended && (diving ? landingSite(state, actor, intended, true) : [intended, ...DIRECTIONS.map(
    /** 예고 지점 주변 칸을 고정한 방향 순서로 시도한다. */
    dir => offsetCoord(intended, dir))].find(
    /** 플레이어나 적과 겹치지 않고 사선이 열린 첫 착지점을 고른다. */
    pos =>
    !sameCoord(pos, phase.player.pos) && !result.state.enemies.some(
      /** 발을 디딜 칸을 차지한 생존 적이 있는지 확인한다. */
      e => e.hp > 0 && sameCoord(pos, e.pos)) &&
    clearPath(tiles, actor.pos, pos) && exposed(ground, actor.pos, pos, 1.5 + eyeHeight, 0)));
  const leap = actor.form === 'hound' && windup && !isActorStunned(actor, content)
    ? lunge(state, actor, windup.yaw) : undefined;
  const settled = settleEnemyConsequences(state.game, landing || diving || leap ? {
    ...result.state, enemies: result.state.enemies.map(/** 급강하한 개체만 착지 결과에 따라 위치와 재사용 대기를 바꾼다. */ e => {
      if (e.id !== id) return e;
      if (leap) return { ...e, pos: leap };
      if (intended) return { ...e, pos: landing ?? e.pos,
        ...(diving && { cooldowns: { ...e.cooldowns, telegraph: landing ? 5 : 0 } }) };
      return e;
    }),
  } : result.state);
  const settledGame = openSanctum(fracture(settled.state, content, state.rules));
  const events = [...result.events, ...settled.events];
  const game = events.length ? { ...settledGame, eventLog: [...state.game.eventLog, ...events] } : settledGame;
  const interrupted = game.status !== 'playing' || isActorStunned(game.player, content);
  // 직접 공격 뒤에만 반격할 시간을 준다. 추격과 예고·상태 틱은 기존 일정을 지킨다.
  const recovery = state.rules >= 2 && (direct === 'miss' || result.events.some(
    /** 이 적이 직접 공격했을 때만 별도 반격 시간을 적용한다. */
    e => e.type === 'attacked' && e.attackerId === id))
    ? actor.form ? forms[actor.form].recovery : actor.company ? 880 : content.scenarios.get(game.scenarioId)?.adventureAttackRecoveryMs : undefined;
  const rawTurn = syncEnemySchedules(state, syncEnemyTimers(state, syncPlayerTimers(state, {
    ...state,
    game,
    enemies: walked || leap ? state.enemies.map(
      /** 이번에 걸은 적의 이동 시작점을 남겨 몸체 중심을 보간한다. */
      e => e.id === id ? { ...e, from: actor.pos } : e)
      : recovery === undefined ? state.enemies
        : state.enemies.map(
          /** 공격 후 회복 간격이 있는 적의 다음 준비 시각만 늦춘다. */
          e => e.id === id ? { ...e, at: state.timeMs + recovery } : e),
    publicEvents: events.length ? [...state.publicEvents, ...visibleEvents(state, game, events)] : state.publicEvents,
    pendingAction: interrupted ? undefined : state.pendingAction,
    lastRangedOutcome: interrupted && state.pendingAction?.kind === 'ranged'
      ? { outcome: 'interrupted', timeMs: state.timeMs } : state.lastRangedOutcome,
    lastMeleeOutcome: interrupted && state.pendingAction?.kind === 'melee'
      ? { outcome: 'interrupted', timeMs: state.timeMs }
      : state.lastMeleeOutcome,
  })));
  return state.rules >= 85
    ? adjustEnemyTurnWithGuard(state, rawTurn, id, content, pushPath(state, enemyCenter))
    : rawTurn;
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
    floors: state.game.floors.map(
      /** 재등장 처리가 끝난 활성 층만 바꾸고 다른 층은 동결한 채 둔다. */
      (floor, index) => index === state.game.currentFloor - 1 ? result.floor : floor),
  };
  return syncEnemySchedules(state, syncEnemyTimers(state, {
    ...state, game, respawnTickAt: state.timeMs + PLAYER_TICK_MS,
  }));
}

/** 예고의 각 단위는 적의 일반 행동 일정과 독립적으로 진행한다. */
function applyTelegraphTick(state: ExperimentalClockState, id: string, content: ContentPack): ExperimentalClockState {
  const after = applyEnemy(state, id, content);
  const actor = getCurrentFloorState(after.game).enemies.find(
    /** 예고 한 틱을 처리한 뒤 해당 적의 남은 예고를 다시 읽는다. */
    enemy => enemy.id === id);
  const pending = actor?.pendingTelegraph;
  const recovery = actor?.flight === 'dive' ? actor.stature ? 2050 : 1200 : ENEMY_RECOVERY_MS;
  return {
    ...after,
    enemyTimers: after.enemyTimers.map(/** 계속되는 예고만 한 틱 뒤로 예약하고 끝난 시계는 지운다. */ (timer) => timer.id === id
      ? { ...timer, telegraphAt: pending ? state.timeMs + PLAYER_TICK_MS : undefined }
      : timer),
    enemies: pending ? after.enemies : after.enemies.map(
      /** 예고가 끝난 적만 회복 뒤 준비로 돌리고 목격 기억은 유지한다. */
      (schedule) => schedule.id === id
        ? { id: schedule.id, phase: 'ready', at: state.timeMs + recovery, sighting: schedule.sighting }
        : schedule),
  };
}

/** 보행·비행·발도 중에는 점유 칸이 아닌 현재 중심으로 충돌한다. 처치 후에는 액터와 일정 순서가 다를 수 있다. */
function touchingEnemy(state: ExperimentalClockState, enemies: readonly GameState['player'][], from: Coord, to: Coord) {
  const walking = state.enemies.filter(/** 보행 또는 발도 궤적이 있는 일정을 찾는다. */ e => e.from || e.windup?.draw);
  return enemies.some(/** 살아 있는 적의 실제 위치와 높이를 고려해 이번 걸음이 몸체를 침범하는지 본다. */ enemy => {
    if (enemy.hp <= 0) return false;
    if (enemy.form === 'wyvern') return blocksWyvern(state, enemy, from, to);
    const step = walking.find(/** 적 배열 순서가 달라도 해당 개체의 보행 시작점을 찾는다. */ e => e.id === enemy.id);
    const body = step || enemy.flight || wingOf(enemy) ? enemyCenter(state, enemy, step) : enemy.pos;
    const limit = separation(enemy.stature, enemy.form);
    if (Math.abs(body.x - to.x) >= limit || Math.abs(body.y - to.y) >= limit) return false;
    const distance = Math.hypot(body.x - to.x, body.y - to.y);
    // 머리 위를 스치는 강하 중에는 기존 겹침에서 멀어지는 걸음을 허용한다.
    if ((enemy.stature && enemy.flight || wingOf(enemy)) && (liftOf(state, enemy) > 1.3 ||
      distance >= Math.hypot(body.x - from.x, body.y - from.y))) return false;
    return distance < limit;
  });
}

/** 고정된 이동 간격만큼 보행·공중 조향과 중력을 적용한다. 지형·몸체에 닿으면 이동과 착지 상태를 다시 정한다. */
function applyMotion(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const stunned = isActorStunned(state.game.player, content);
  const input = stunned ? undefined : state.steering;
  if (!input && !state.air) return { ...state, steering: undefined };
  const from = state.position ?? state.game.player.pos;
  const floor = getCurrentFloorState(state.game);
  const ground = floor.map.ground;
  const ledge = verticalMovement(content.scenarios.get(state.game.scenarioId), state.rules);
  const foot = state.air?.foot ?? groundHeight(ground, from);
  const at = state.timeMs + motionMs;
  const steering = input && { ...input, at };
  const movement = state.air?.launch !== undefined ? drift(state.air.launch, input?.yaw) : input && { yaw: input.yaw, scale: state.sneakHeld && !state.air ? sneakScale : 1 };
  const scale = movement ? movement.scale * (webbed(state, from) ? silk.speed : 1) : 0;
  // 장화는 지정된 건널목을 양방향으로 걸어 넘는다. 공중에는 지면 보정을 적용하지 않는다.
  const floating = state.rules >= 57 && !state.air && state.game.player.equippedArmor?.buoyant;
  const step = movement && floating && stride(state.game, from, movement.yaw, undefined, scale);
  const crossing = step && (ground?.[cell(step).y]?.[cell(step).x]?.crossing ||
    ground?.[cell(from).y]?.[cell(from).x]?.crossing);
  let position = step && crossing ? step : movement ? stride(state.game, from, movement.yaw, ledge ? foot : undefined, scale) : from;
  if (state.rules >= 6 && touchingEnemy(state, floor.enemies, from, position)) position = from;
  const level = groundHeight(ground, position);
  if (ledge && !crossing && !state.air && foot - level > .5 && input &&
    Math.cos(input.yaw - (state.gaze?.yaw ?? 0)) < -1e-8) return { ...state, steering };
  // 단차를 벗어난 시각부터 고정된 물리 간격으로 중력 14칸/초²을 적분한다.
  let air = state.air;
  const climb = (state.rules >= 57 || state.gripEnabled) && air && mantle(state, from, air, input?.yaw, stunned);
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
  } else if (ledge && !crossing && foot - level > .25) air = { foot, speed: 0, at, graceUntil: state.timeMs + 100 };
  const moved = position !== from;
  const next = { ...state, position, steering, ...(ledge && { air }), ...(moved && state.rules >= 88 && { lastMovedAt: state.timeMs }) };
  const to = cell(position);
  if (sameCoord(to, state.game.player.pos) && (!state.air || air)) return next;
  const game = crossCell(state.game, to, Boolean(air));
  const events = game.eventLog.slice(state.game.eventLog.length);
  return syncPlayerTimers(state, {
    ...next, game,
    publicEvents: [...state.publicEvents, ...visibleEvents(state, game, events)],
  });
}

/** 준비 경계마다 최신 시선으로 한 발만 시작한다. 활은 즉발하고 근접·주문은 기존 준비를 유지한다. */
function firePrimary(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const released = { ...state, primaryHeld: undefined };
  if (!state.gaze || state.air?.grip || state.queued || state.pendingAction) return released;
  const { yaw, pitch } = state.gaze;
  const kind = primaryAttack(state.game.classId).kind;
  const intent: Direct = kind === 'ranged' ? { kind: 'aim', attack: 'shoot', yaw, pitch }
    : kind === 'spell' ? { kind: 'aim', attack: 'skill', skillId: basicSpell(state.game) ?? 'firebolt', yaw, pitch }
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
  /** 가장 이른 논리 시각을 택하고 동점일 때 단계 우선순위와 ID 순으로 다음 사건을 확정한다. */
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
  consider(state.flames?.at, 4);
  for (const timer of state.enemyTimers) {
    consider(timer.regenAt, 1, timer.id);
    consider(timer.queenRegenAt, 1, timer.id);
    consider(timer.stunImmunityAt, 1, timer.id);
    for (const tick of timer.statusTicks) consider(tick.at, 1, timer.id);
    for (const tick of timer.cooldownTicks) consider(tick.at, 1, timer.id);
    consider(timer.telegraphAt, 4, timer.id);
  }
  for (const enemy of state.enemies) {
    consider(enemy.feud?.until, -2, enemy.id);
    consider(enemy.at, enemy.phase === 'impact' ? 5 : 6, enemy.id);
  }
  consider(state.respawnTickAt, 7);
  if (state.queued) consider(Math.max(state.timeMs, state.playerReadyAt), 8);
  if (state.primaryHeld) consider(Math.max(state.timeMs, state.playerReadyAt), 9);
  return next;
}

/**
 * 정지·보상 선택·종료를 만나면 그 시각에 멈춘다. 같은 시각에는 직전 노출, 플레이어 틱, 적 틱, 이동,
 * 플레이어 효과, 투사체·예고, 적 효과, 적 준비, 재출현, 예약 입력, 기본 공격 반복 순으로 처리한다.
 * @param targetMs - 경과량이 아닌 절대 논리 시각이다. 현재부터 한 번에 최대 60,000ms까지 받는다.
 * @returns 안전 범위 밖의 정수나 역행·소수는 invalid_time, 한 번의 진행 한도 초과는 time_budget이다.
 */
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
    state = syncGlide(advanceTo(state, next.at));
    const before = state;
    if (next.priority === -2) {
      // 만료가 같은 시각의 감시보다 앞선다. 다음 탐색은 현재 시각을 건너뛰므로 여기서 한 번 표본을 남긴다.
      state = { ...state, enemies: state.enemies.map(e => e.feud?.until === state.timeMs ? releaseFeud(e) : e) };
      if (state.timeMs % sampleMs === 0) state = sampleWatches(state);
    } else if (next.priority === -1) {
      state = sampleWatches(state);
    } else if (next.priority === 0) {
      state = applyPlayerTick(state, content);
    } else if (next.priority === 1) {
      state = applyEnemyTick(state, next.id, content);
    } else if (next.priority === 2) {
      state = applyMotion(state, content);
    } else if (next.priority === 3) {
      state = applyPlayerImpact(state, content);
    } else if (next.priority === 4 && state.flames?.at === next.at) {
      state = tickFlames(state, state.flames, playerCenter(state), content);
    } else if (next.priority === 4 && !next.id) {
      state = state.bolts ? advanceBolts(state, playerCenter(state), content, enemyCenter, hitBody) : tickPulse(state, playerCenter(state), content);
    } else if (next.priority === 4) {
      state = applyTelegraphTick(state, next.id, content);
    } else if (next.priority === 9) {
      state = firePrimary(state, content);
    } else if (next.priority === 8) {
      state = startQueuedIntent(state, content);
    } else if (next.priority === 7) {
      state = applyRespawnTick(state, content);
    } else {
      const schedule = state.enemies.find(
        /** 이미 취소된 행동은 건너뛰도록 남은 일정에서 다음 적을 조회한다. */
        (entry) => entry.id === next.id);
      if (!schedule) continue;
      const actor = getCurrentFloorState(state.game).enemies.find(
        /** 공격 예고가 고정된 개체인지 확인하기 위해 현재 층을 다시 읽는다. */
        enemy => enemy.id === next.id);
      if (actor?.form === 'wyvern') {
        state = advanceWyvern(state, actor, schedule, playerCenter(state), content);
      } else {
        // 고정된 광역 예고를 소화하는 동안에는 다음 추격 목표를 갱신하지 않는다.
        const memory = actor && !actor.pendingTelegraph ? observePrey(state, actor, schedule) : schedule;
        const replacement = nextSchedule(state, schedule, actor, memory, content);
        const { sighting } = replacement;
        state = { ...state, enemies: state.enemies.map(
          /** 이번 사건의 적만 다음 준비나 명중 일정으로 교체한다. */
          (entry) => entry.id === next.id ? replacement : entry) };
        if (state.rules >= 27 && actor && replacement.rallyAt !== undefined && schedule.rallyAt === undefined &&
          sighting?.at === state.timeMs && pursuing(sighting)) {
          state = rally(state, actor, sighting.pos,
            /** 지원병이 목적지를 향해 실제 첫 걸음을 뗄 수 있어야 부른다. */
            (ally, pos) => Boolean(pursuit(state, ally, pos, false)));
        }
        if (schedule.phase === 'impact' && !actor?.pendingTelegraph) state = applyEnemy(state, next.id, content, schedule.windup);
      }
    }
    if (state.rules >= 55 && (next.priority === 2 || next.priority === 3 || previousGame.player.pos !== state.game.player.pos)) {
      state = breakAim(state, playerCenter(state));
    }
    // 즉발 사격은 입력 시점에도 가능해 firePrimary에서 직접 기록한다.
    if (next.priority !== 9) state = recordStep(before, state, content);
    const moved = previousGame.currentFloor !== state.game.currentFloor || !sameCoord(previousGame.player.pos, state.game.player.pos);
    if (!state.air && (wasAirborne || moved)) {
      if (state.rules >= 29 && previousGame.currentFloor === state.game.currentFloor) {
        state = makeSound(state, playerCenter(state), wasAirborne ? 'landing' : sneaking(state) ? 'quiet' : 'run', enemyCenter);
      }
      if (state.rules >= 10 && state.game.status === 'playing' && !state.game.pendingBossReward) {
        state = collectOnEntry(state, content);
      }
    }
    // 충돌 판정 후 실제로 바뀐 칸만 기억한다. 착지는 같은 칸에서도 지상 효과를 낸다.
    if (moved) {
      const trail = state.trail ?? [{ depth: previousGame.currentFloor, ...previousGame.player.pos }];
      const depth = state.game.currentFloor;
      if (state.rules >= 56 && previousGame.currentFloor !== depth) {
        // 각 층의 첫 흔적은 이번 진입점이다. 재방문해도 나머지 발자취는 누적한다.
        state = { ...state, trail: [{ depth, ...state.game.player.pos }, ...trail.filter(
          /** 다른 관문으로 돌아왔을 때 이미 방문한 칸도 한 번만 남긴다. */
          p => p.depth !== depth || !sameCoord(p, state.game.player.pos))] };
      } else if (!trail.some(
        /** 층 번호와 좌표가 같은 흔적은 공중과 지상을 통틀어 한 번만 기록한다. */
        p => p.depth === depth && sameCoord(p, state.game.player.pos))) {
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
  return { ok: true, state: !state.paused && state.game.status === 'playing' && !state.game.pendingBossReward ? syncGlide(advanceTo(state, targetMs)) : { ...state, steering: undefined, primaryHeld: undefined, sneakHeld: undefined } };
}
