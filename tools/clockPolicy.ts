import { heroFor } from '../src/content/heroes.ts';
import { sneakScale } from '../src/application/awareness.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { forms } from '../src/engine/stature.ts';
import { eyeHeight, groundHeight } from '../src/engine/elevation.ts';
import { z } from 'zod';
import { projectilePath } from '../src/application/projectile.ts';
import { clearPath, contacts, type Direct } from '../src/application/direct.ts';
import { previewSkill } from '../src/application/skillPreview.ts';
import { cell, motionMs } from '../src/application/motion.ts';
import { DIRECTIONS, type Coord } from '../src/engine/types.ts';
import { directionBetween } from '../src/engine/pathfinding.ts';
import { createNewRun, formatDeathCause, offsetCoord, sameCoord, type GameAction } from '../src/engine/index.ts';
import type { ContentPack } from '../src/content/schema.ts';
import { clockMovement, findKnownPath, findNearestExplorationTarget, projectObservation, type Movement, type PlayerObservation } from '../src/application/session.ts';
import { advanceExperimentalClock, startAdventure, observeExperimentalClock, stepMs, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { clockInput, replayClock } from '../src/application/clockReplay.ts';
import { decideAuto, type AutoPlan } from '../src/application/clockAuto.ts';
import { chooseActionForPolicy, forgeLocation, hasUndefeatedCitadelLord, type PlaytestRunOptions, type PolicyName } from './playtest.ts';

type Input = z.infer<typeof clockInput>;
export const pace = z.enum(['run', 'sneak']);
export interface Trial {
  scenario: string;
  hero: string;
  seed: string;
  policy: PolicyName;
  delay: number;
  rules: Exclude<ExperimentalClockState['rules'], 3 | 4 | 5>;
  /** 거점에서 먼저 고를 미방문 성채 입구를 순서대로 지정하는 검증 경로다. */
  citadelOrder?: readonly string[];
  /** 지정한 구역에서 지도에 드러난 미해결 조우에 들른다. 그 밖의 이동과 전투 우선순위는 그대로 둔다. */
  encounterNode?: string;
  /** 옥좌의 제단을 밟고 마왕이 살아 있을 때에만 강화 도전을 선택한다. */
  awakenDemon?: boolean;
  /** 왕국의 분기 순서를 고정한다. 실제로 발견한 관문에서만 확인하고 이동한다. */
  kingdomRoute?: readonly string[];
  /** 선택 장비를 생략하고 동선상 자동 착용을 유지하거나 시작 장비로 되돌린다. */
  gearPolicy?: 'incidental' | 'initial';
  /** 조우·곁길 보상만 생략하고 일반 장비 선택을 유지한다. */
  skipSideRewards?: boolean;
  /** 공개한 대장간만 찾아가며 이미 방문한 곳에는 제작 기회가 없어도 되돌아가지 않는다. */
  forgePolicy?: PlaytestRunOptions['forgePolicy'];
  overlap?: boolean;
  pace?: z.infer<typeof pace>;
}

interface Memory {
  readonly movement: Movement;
  readonly skipOptionalGear: boolean;
  readonly skipSideRewards: boolean;
  readonly forgePolicy: Trial['forgePolicy'];
  readonly visitedForges: Set<string>;
  readonly initialItems: readonly string[];
  readonly citadelOrder: Trial['citadelOrder'];
  readonly encounterNode: Trial['encounterNode'];
  readonly awakenDemon: boolean;
  readonly kingdomRoute: Trial['kingdomRoute'];
  sideReward?: string;
  sweep?: { node: string; seen: Set<number> };
  plan: AutoPlan;
  steering?: { id: string; pos: Coord; attempts: number; frontier?: Coord };
  boss?: { id: string; pos: Coord; floor: number };
  approach?: { floor: number; node: string | null; recent: Coord[]; goal?: Coord };
  corner?: { enemyId: string; from: Coord; via: Coord; remaining: readonly Coord[]; floor: number };
}

/** 적을 놓친 뒤 접근을 취소해 같은 모퉁이를 반복하면 마지막으로 본 적까지의 공개 경로를 한 칸씩 소진한다. */
function roundCorner(obs: PlayerObservation, batch: Input[], memory: Memory, rules: Trial['rules']): Input[] {
  const input = batch[0];
  const corner = memory.corner;
  delete memory.corner;
  if (input?.command !== 'submit' || input.intent.kind !== 'move' || obs.visibleTelegraphs.length) return batch;
  const from = obs.player.pos;
  const via = offsetCoord(from, input.intent.dir);
  let approach: Memory['corner'];
  for (const enemy of obs.visibleEnemies) {
    const path = findKnownPath(obs, enemy.pos, memory.movement);
    if (path?.[0] && sameCoord(path[0], via) && path[1]) {
      approach = { enemyId: enemy.id, from, via, remaining: path.slice(1), floor: obs.currentFloor };
      break;
    }
  }
  // 모퉁이 양쪽에서 서로 다른 적이 보이면 새 접근 경로도 직전 칸을 가리킬 수 있다.
  // 긴 계단으로 돌아가야 할 때는 다른 적이 보이지 않는 동안만 계속 접근한다. 새 위협과 예고가 우선이다.
  if (corner && corner.floor === obs.currentFloor && sameCoord(from, corner.via) &&
    (sameCoord(via, corner.from) || rules >= 60 && !obs.visibleEnemies.length) &&
    (!obs.visibleEnemies.length || approach) && !obs.visibleEnemies.some(
      /** 모퉁이에서 직전에 쫓던 적의 시야 이탈을 판별한다. */
      enemy => enemy.id === corner.enemyId)) {
    const [next, ...remaining] = corner.remaining;
    const dir = next && directionBetween(from, next);
    if (next && dir && !obs.visibleEnemies.some(
      /** 기억한 접근 경로의 다음 칸에 현재 보이는 적이 있는지 확인한다. */
      enemy => sameCoord(enemy.pos, next)) && findKnownPath(obs, next, memory.movement)?.length === 1) {
      if (remaining.length) memory.corner = { ...corner, from, via: next, remaining };
      memory.plan = { mode: 'explore', steps: 0 };
      return [{ ...input, intent: { kind: 'move', dir } }];
    }
  }
  if (approach) memory.corner = approach;
  return batch;
}

/** 긴 계단 양쪽의 적이 번갈아 보이면 두 칸보다 긴 순환도 생긴다. 최근 16보 안의 세 번째 방문에서만
 * 마지막으로 본 적 또는 미탐험 경계까지 공개 경로를 유지한다. 공격·예고·층 전환은 즉시 우선한다. */
function finishApproach(obs: PlayerObservation, batch: Input[], memory: Memory, { rules, pace }: Trial): Input[] {
  const first = batch[0];
  const floor = obs.currentFloor, node = obs.currentNodeId;
  if (memory.approach?.floor !== floor || memory.approach.node !== node || obs.visibleTelegraphs.length ||
      first?.command === 'submit' && first.intent.kind !== 'move' && first.intent.kind !== 'self') {
    memory.approach = { floor, node, recent: [] };
  }
  // 사격 각도가 막힌 뒤의 120ms 조향도 접근이다. 경계를 찾을 때까지 먼 적을 다시 보아도 같은 절벽으로 돌아가지 않는다.
  const steering = first?.command === 'steer' && rules >= 66;
  if (obs.visibleTelegraphs.length || !steering && (first?.command !== 'submit' || first.intent.kind !== 'move')) return batch;
  const route = memory.approach;
  const from = obs.player.pos;
  // 한 칸을 지나려면 조향 입력이 두세 번 필요하다. 같은 칸에 서 있는 시간은 재방문으로 세지 않는다.
  const last = route.recent.at(-1);
  const entering = !steering || !last || !sameCoord(last, from);
  const repeated = entering && route.recent.filter(p => sameCoord(p, from)).length >= 2;
  if (entering) route.recent = [...route.recent.slice(-15), from];
  if (!route.goal && repeated) {
    const target = obs.visibleEnemies.find(e => findKnownPath(obs, e.pos, memory.movement)?.length);
    const goal = target?.pos ?? findNearestExplorationTarget(obs, memory.movement);
    if (goal) route.goal = goal;
  }
  if (!route.goal) return batch;
  const target = findKnownPath(obs, route.goal, memory.movement)?.[0];
  // 격자의 대각선 한 보가 둑을 돌아가는 두 구간일 수 있다. 연속 조향은 첫 모서리까지 이동한 뒤 다시 판단한다.
  const via = pace && repeated && !obs.visibleEnemies.length && target &&
    groundWaypoint(obs.tiles, obs.ground, from, target, 0, obs.player.equippedArmor?.buoyant);
  const next = via && Number.isInteger(via.x) && Number.isInteger(via.y) ? via : target;
  const dir = next && directionBetween(from, next);
  if (!next || !dir || obs.visibleEnemies.some(e => sameCoord(e.pos, next))) {
    delete route.goal;
    return batch;
  }
  delete memory.corner;
  memory.plan = { mode: 'explore', steps: 0 };
  return [{ command: 'submit', at: first.at, intent: { kind: 'move', dir } }];
}

/** 거절된 이동 한 번만 우회한다. 거절 원인이나 점유자의 신원은 알지 못한다. */
function sidestep(input: Input | undefined, obs: PlayerObservation, memory: Memory): Input[] {
  if (input?.command !== 'submit' || input.intent.kind !== 'move') return [];
  const index = DIRECTIONS.indexOf(input.intent.dir);
  for (const turn of [1, -1, 2, -2, 3, -3, 4]) {
    const dir = DIRECTIONS[(index + turn + DIRECTIONS.length) % DIRECTIONS.length];
    if (!dir) continue;
    const to = offsetCoord(obs.player.pos, dir);
    if (obs.visibleEnemies.some(e => sameCoord(e.pos, to)) || findKnownPath(obs, to, memory.movement)?.length !== 1) continue;
    memory.plan = { mode: 'explore', steps: 0 };
    return [{ ...input, intent: { kind: 'move', dir } }];
  }
  return [];
}

/** 같은 정책의 첫 행동만 취한다. 무료 명령 뒤에도 새 관찰로 다시 판단한다. */
function choose(obs: PlayerObservation, policy: PolicyName, memory: Memory) {
  let action: GameAction | undefined;
  if (memory.awakenDemon && obs.currentNodeId === 'sc_demon_throne' && obs.gateSealed &&
    obs.encounterChoicesHere.some(/** 제단에서 공개된 선택만 신청한다. */ choice => choice.id === 'awaken_enhanced_demon')) {
    return { type: 'interact', choiceId: 'awaken_enhanced_demon' } as const;
  }
  if (obs.forgeHere) memory.visitedForges.add(forgeLocation(obs, obs.forgeHere.id));
  const side = memory.kingdomRoute && (obs.currentNodeId === 'fk_sunken_temple' || obs.currentNodeId === 'fk_secret_vault');
  if (side && obs.encounterHere) memory.sideReward = obs.currentNodeId;
  // 3화의 곁길에는 조우가 하나씩 있다. 발견한 조우가 해결되면 탐색 대신 공개된 귀환 관문을 찾는다.
  const prize = side || memory.encounterNode === obs.currentNodeId ? obs.visibleEncounters[0] : undefined;
  const returning = side && memory.sideReward === obs.currentNodeId && !prize
    ? obs.visiblePortals.find(p => p.bidirectional) : undefined;
  const previous = memory.plan;
  memory.plan = { mode: 'explore', steps: 0 };
  chooseActionForPolicy(obs, policy, {
    /** 정책이 제안한 첫 명령만 기록하고 실제 처리는 모험 시계에 맡긴다. */
    act(next) {
      action ??= next;
      return { ok: true };
    },
    /** 기존 탐색 계획에서 한 단계만 골라 다음 판단을 위한 계획과 희망 행동을 저장한다. */
    autoExplore() {
      const step = decideAuto(obs, previous, undefined, memory.movement);
      if ('stop' in step) return { stepsTaken: 0 };
      memory.plan = step.plan;
      const { intent } = step;
      action ??= intent.kind === 'field' ? intent.action : intent.kind === 'move'
        ? { type: 'move', dir: intent.dir } : { type: 'pickup' };
      return { stepsTaken: 1 };
    },
    /** 앞서 선택한 행동이 없을 때만 한 차례의 휴식을 제안한다. */
    rest() { action ??= { type: 'rest_turn' }; },
  }, { movement: memory.movement, skipOptionalGear: memory.skipOptionalGear,
    forgePolicy: memory.forgePolicy, visitedForges: memory.visitedForges,
    skipSideRewards: memory.skipSideRewards, citadelOrder: memory.citadelOrder,
    landmark: prize?.pos,
    destination: side ? returning?.targetNodeId : !obs.gateSealed
      ? memory.kingdomRoute?.find(id => !obs.visitedNodeIds.includes(id)) : undefined });
  return action;
}

/**
 * 적과 엇갈려 군주를 한 번도 보지 못한 채 지도를 다 밝히면, 탐색한 통로를 한 번 더 훑는다.
 * 재수색 중 보이는 칸만 지운다. 좌표 순서로 남은 바닥을 찾아가며 미확인 지형은 통과하지 않는다.
 */
function sweepHall(obs: PlayerObservation, memory: Memory) {
  const node = obs.currentNodeId;
  if (!node || !hasUndefeatedCitadelLord(obs) && !(node === 'sc_demon_throne' && obs.gateSealed)) return;
  if (memory.sweep?.node !== node) memory.sweep = { node, seen: new Set() };
  const { seen } = memory.sweep;
  for (const [y, row] of obs.visible.entries()) {
    for (const [x, visible] of row.entries()) if (visible) seen.add(y * obs.mapWidth + x);
  }
  for (const [y, row] of obs.tiles.entries()) {
    for (const [x, tile] of row.entries()) {
      if (tile !== 'floor' || seen.has(y * obs.mapWidth + x)) continue;
      const next = findKnownPath(obs, { x, y }, memory.movement)?.[0];
      if (next) return next;
    }
  }
}

/** 정책의 선택을 지정 시각(ms)의 입력으로 바꾼다. 관리 명령은 같은 시각에 정지와 재개로 감싸고 선택할 수 없으면 빈 목록을 돌려준다. */
function commands(obs: PlayerObservation, policy: PolicyName, at: number, memory: Memory, rules: Trial['rules']): Input[] {
  const boss = obs.visibleEnemies.find(/** 실시간 시야에 들어온 군주의 위치만 기억한다. */ e => e.id === obs.visibleBoss?.id);
  if (boss) memory.boss = { id: boss.id, pos: boss.pos, floor: obs.currentFloor };
  if (memory.boss && (memory.boss.floor !== obs.currentFloor || obs.defeatedBossIds.includes(memory.boss.id))) delete memory.boss;
  if (obs.pendingBossReward) {
    const drop = !obs.unlimitedInventory && obs.player.inventory.length >= 12
      ? obs.player.inventory.find(
        /** 보상 공간이 모자라면 소모품보다 장비를 먼저 교환 대상으로 잡는다. */
        item => item.kind !== 'consumable') ?? obs.player.inventory[0] : undefined;
    const choice = choose({ ...obs, unlimitedInventory: true }, policy, memory);
    if (choice?.type === 'claim_boss_reward_shards') return [{ at, command: 'manage', action: choice }];
    const index = choice?.type === 'claim_boss_reward'
      ? obs.pendingBossReward.choices.findIndex(
        /** 정책이 고른 개체를 보상 목록의 0부터 시작하는 번호로 바꾼다. */
        item => item.id === choice.itemId) : -1;
    return [{ at, command: 'claim', index, dropId: drop?.id }];
  }
  // 진입 시 자동 장착은 엔진에 맡기고 원래 장비가 가방에 들어오면 공개 입력으로 다시 입는다.
  const original = obs.player.inventory.find(
    /** 시작할 때 착용했던 개체만 되찾는다. */ item => memory.initialItems.includes(item.id));
  if (original) return [{ at, command: 'submit', intent: { kind: 'field', action: { type: 'equip_item', itemId: original.id } } }];
  // 장비를 찾아 곁방에 들어가지 않되 소모품과 필수 유물은 계속 보인다.
  const action = choose(memory.skipOptionalGear ? {
    ...obs,
    itemsHere: obs.itemsHere.filter(/** 발밑의 소모품만 줍는다. */ item => item.kind === 'consumable'),
    visibleGroundItems: obs.visibleGroundItems.filter(/** 공개된 보급품만 자동 탐색 목적지에 넣는다. */
      entry => entry.item.kind === 'consumable'),
  } : obs, policy, memory);
  if (!action) return [];
  /** 즉시 요청할 모험 행동에 이번 결정 시각을 붙인다. */
  const submit = (intent: Extract<Input, { command: 'submit' }>['intent']): Input[] =>
    [{ at, command: 'submit', intent }];
  switch (action.type) {
    case 'wait': {
      if (obs.visibleEnemies.length || obs.visibleTelegraphs.length || findNearestExplorationTarget(obs, memory.movement)) return [];
      const last = memory.boss && findKnownPath(obs, memory.boss.pos, memory.movement)?.[0];
      const next = last ?? (rules >= 81 ? sweepHall(obs, memory) : undefined);
      const dir = next && directionBetween(obs.player.pos, next);
      return dir ? submit({ kind: 'move', dir }) : [];
    }
    case 'use_item': case 'drop_item': case 'equip_item': case 'rest_turn':
      return submit({ kind: 'field', action });
    case 'interact':
      return action.choiceId ? submit({ kind: 'field', action: { type: 'interact', choiceId: action.choiceId } }) : [];
    case 'travel_portal':
      return submit({ kind: 'portal', action });
    case 'salvage_item': case 'craft_forge_item':
    case 'buy_item': case 'sell_item': case 'learn_skill': case 'equip_skill':
      return [{ at, command: 'pause' }, { at, command: 'manage', action }, { at, command: 'resume' }];
    case 'pickup': case 'ascend': case 'descend': case 'use_exit':
      return submit({ kind: action.type });
    case 'move': {
      const tile = offsetCoord(obs.player.pos, action.dir);
      const enemy = obs.visibleEnemies.find(/** 이동할 칸에 공개된 적이 있으면 근접 요청으로 바꾼다. */ e => sameCoord(e.pos, tile));
      return enemy ? submit({ kind: 'melee', targetId: enemy.id }) : submit({ kind: 'move', dir: action.dir });
    }
    case 'use_skill': case 'shoot': {
      const target = action.target;
      const enemy = target && obs.visibleEnemies.find(
        /** 칸 단위 사격이나 기술의 목표를 현재 보이는 적과 연결한다. */
        e => sameCoord(e.pos, target));
      if (action.type === 'shoot') return enemy ? submit({ kind: 'shoot', targetId: enemy.id }) : [];
      const skillId = action.skillId;
      if (!target) return submit({ kind: 'self', skillId });
      if (obs.skills.find(
        /** 지점을 지정할 범위 기술인지 장착 정보에서 찾는다. */
        sk => sk.id === skillId)?.aoe) return submit({ kind: 'cast', skillId, target });
      return enemy ? submit({ kind: 'skill', skillId, targetId: enemy.id }) : [];
    }
    default: return [];
  }
}

/** 칸 단위 경로 정책에도 모험 화면에 보이는 적의 현재 칸만 전달한다. */
function policyObservation(state: ExperimentalClockState, content: ContentPack): PlayerObservation {
  const base = projectObservation(state.game, content, undefined, clockMovement(state.rules));
  if (state.rules < 6) return base;
  // 규칙 28부터 학습은 위험이 사라질 때까지 보류한다. 신청을 반복하면 교전이 진행되지 않는다.
  const learning = state.rules >= 28 && base.pendingSkillChoices.length > 0;
  const view = learning || base.visibleEnemies.length ? observeExperimentalClock(state, content).observation : undefined;
  const obs = { ...base, visibleShop: base.shopHere,
    pendingSkillChoices: learning && view?.skillLock ? [] : base.pendingSkillChoices };
  if (!view || !base.visibleEnemies.length) return obs;
  const visibleEnemies = base.visibleEnemies.flatMap(/** 실시간 관찰에서도 보이는 적만 현재 몸체가 있는 칸에 놓는다. */ enemy => {
    const seen = view.visibleEnemies.find(/** 같은 ID의 적을 실시간 목록에서 다시 찾는다. */ candidate => candidate.id === enemy.id);
    return seen ? [{ ...enemy, pos: cell(seen.pos) }] : [];
  });
  const legalActions = base.legalActions.filter(
    /** 격자 전투 판정은 제거한 뒤 모험 관찰로 사격 후보를 다시 만든다. */
    entry => entry.kind !== 'shoot' && entry.kind !== 'attack' && entry.kind !== 'use_skill');
  if (view.shootRange) {
    for (const enemy of visibleEnemies) {
      if (Math.hypot(enemy.pos.x - view.position.x, enemy.pos.y - view.position.y) <= view.shootRange + view.bodyRadius) {
        legalActions.push({ kind: 'shoot', action: { type: 'shoot', target: enemy.pos } });
      }
    }
  }
  return { ...obs, visibleEnemies, legalActions, ...(state.rules >= 59 && {
    visibleTelegraphs: view.visibleTelegraphs,
    visibleBoss: obs.visibleBoss && visibleEnemies.some(e => e.id === obs.visibleBoss?.id) ? obs.visibleBoss : null,
  }) };
}

/** 공개된 현재 좌표만 사용해 기존 정책의 희망 대상을 방향 입력으로 바꾼다. */
function spatialCommands(
  batch: Input[], state: ExperimentalClockState, content: ContentPack, obs: PlayerObservation, memory: Memory,
): Input[] {
  const previous = memory.steering;
  delete memory.steering;
  if (state.rules < 6) return batch;
  const input = batch[0];
  if (input?.command !== 'submit') return batch;
  if (input.intent.kind === 'field' && input.intent.action.type === 'rest_turn' && state.rules >= 17) {
    // 원거리 교전 중에는 휴식이 막힌다. 수색이 끝나거나 200ms가 지나면 새 위협부터 다시 확인한다.
    const { searchUntil } = observeExperimentalClock(state, content).observation;
    if (searchUntil) return [{ command: 'advance', at: Math.min(input.at + 200, searchUntil) }];
  }
  if (input.intent.kind === 'move' && state.rules >= 14) {
    const goal = offsetCoord(obs.player.pos, input.intent.dir);
    if (groundWaypoint(obs.tiles, obs.ground, obs.player.pos, goal, 0, obs.player.equippedArmor?.buoyant)) return batch;
    const view = observeExperimentalClock(state, content).observation;
    const target = view.visibleEnemies.find(
      /** 직접 이동할 수 없는 지형에서는 닿는 적을 먼저 찾는다. */
      e => view.meleeTargets.includes(e.id));
    if (target) return [{ ...input, intent: { kind: 'aim', attack: 'melee',
      yaw: Math.atan2(target.pos.x - view.position.x, view.position.y - target.pos.y) } }];
    const next = findKnownPath(obs, goal, 'body')?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir) return [{ ...input, intent: { kind: 'move', dir } }];
  }
  if (!('targetId' in input.intent || input.intent.kind === 'cast')) return batch;
  const intent = input.intent;
  const view = observeExperimentalClock(state, content).observation;
  const enemy = view.visibleEnemies.find(
    /** 지점 기술은 목표 칸, 직접 공격은 목표 ID로 공개된 몸체를 찾는다. */
    e => intent.kind === 'cast'
      ? sameCoord(cell(e.pos), intent.target) : e.id === intent.targetId);
  if (!enemy) return [];
  const dx = enemy.pos.x - view.position.x;
  const dy = enemy.pos.y - view.position.y;
  const yaw = Math.atan2(dx, -dy);
  const skill = 'skillId' in intent ? view.skills.find(
    /** 조준할 기술의 사거리와 범위 정보를 읽는다. */
    s => s.id === intent.skillId) : undefined;
  if (intent.kind === 'cast' && skill) {
    // 대각선의 적 중심이 사거리 밖이면 같은 방향의 가까운 바닥을 조준한다.
    const scale = Math.min(1, (skill.range - 1e-9) / Math.hypot(dx, dy));
    const target = { x: view.position.x + dx * scale, y: view.position.y + dy * scale };
    if (previewSkill(view, skill, target).targets.length) return [{ ...input, intent: { ...intent, target } }];
  }
  const reach = skill?.range ?? view.shootRange;
  const shape = intent.kind === 'melee' ? view.meleeArc : { reach: reach ?? 0, halfAngle: 0 };
  /** 라디안 단위 방향과 판정 범위에서 공개된 몸체에 닿는지 지형까지 고려한다. */
  const hit = (angle: number, arc: typeof shape) =>
    contacts(view.tiles, view.position, angle, arc, view.visibleEnemies, view.ground).length > 0;
  let blockedShot = false;
  if (intent.kind !== 'cast' && hit(yaw, shape)) {
    const pitch = view.ground || enemy.form ? Math.atan2(groundHeight(view.ground, enemy.pos) + (enemy.lift ?? 0) -
      groundHeight(view.ground, view.position) + (enemy.form ? forms[enemy.form].height / 2 - eyeHeight : 0), Math.hypot(dx, dy)) : undefined;
    const aim = pitch === undefined ? { yaw } : { yaw, pitch };
    const direct: Direct = intent.kind === 'skill'
      ? { kind: 'aim', attack: 'skill', skillId: intent.skillId, ...aim }
      : { kind: 'aim', attack: intent.kind, ...aim };
    // 기억한 바닥도 지금 보이지 않으면 투사체가 멎는다. 실제 조준선이 비면 다시 접근한다.
    blockedShot = projectilePath(view, direct)?.impacts.length === 0;
    if (!blockedShot) return [{ ...input, intent: direct }];
  }
  // 모서리에서 보이는 몸체 끝에 닿는지 검사하고, 사거리 밖이라면 접근한 뒤 다시 관찰한다.
  const angle = [yaw, yaw - view.meleeArc.halfAngle - 0.1, yaw + view.meleeArc.halfAngle + 0.1]
    .find(/** 중앙과 양옆 후보 중 근접 판정이 닿는 첫 각을 택한다. */ candidate => hit(candidate, view.meleeArc));
  if (angle !== undefined) return [{ ...input, intent: { kind: 'aim', attack: 'melee', yaw: angle } }];
  // 적이 벽 너머에서 기다리는 경우 같은 벽을 향해 계속 걷지 않는다.
  if (blockedShot || view.ground || state.rules >= 7 && !clearPath(view.tiles, view.position, enemy.pos)) {
    const goal = cell(enemy.pos);
    const next = findKnownPath(obs, goal, 'body')?.[0];
    const dir = next && !sameCoord(next, goal) && directionBetween(obs.player.pos, next);
    if (dir) return [{ ...input, intent: { kind: 'move', dir } }];
  }
  if (view.ground && view.meleeTargets.length) {
    const target = view.visibleEnemies.find(
      /** 우회로를 찾지 못하면 현재 근접 가능한 적을 다시 확인한다. */
      e => view.meleeTargets.includes(e.id));
    if (target) return [{ ...input, intent: { kind: 'aim', attack: 'melee',
      yaw: Math.atan2(target.pos.x - view.position.x, view.position.y - target.pos.y) } }];
  }
  // 모서리 너머로 적이 보여도 몸은 통과하지 못할 수 있다. 120ms씩 두 번 제자리였을 때 경계에서 우회로를 찾는다.
  const attempts = previous && previous.id === enemy.id && sameCoord(previous.pos, view.position)
    ? previous.attempts + 1 : 1;
  // 벽 너머로 보이는 다른 적에게 조준이 옮겨가도 직전에 선택한 경계를 향한다.
  const detour = previous?.frontier;
  if ((detour || attempts >= 3) && !obs.visibleTelegraphs.length) {
    const frontier = detour ?? findNearestExplorationTarget(obs, 'body');
    const next = frontier && findKnownPath(obs, frontier, 'body')?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir && frontier) {
      memory.steering = { id: enemy.id, pos: view.position, attempts: 0, frontier };
      return [{ ...input, intent: { kind: 'move', dir } }];
    }
  }
  memory.steering = { id: enemy.id, pos: view.position, attempts };
  return [{ command: 'steer', at: input.at, yaw }, { command: 'steer', at: input.at + 120, yaw: null }];
}

/** 격자 정책이 정한 다음 칸까지 수동 이동한다. 벽에 미끄러진 뒤에는 실제 공개 위치에서 다시 판단한다. */
function manualStride(batch: Input[], obs: PlayerObservation, position: Coord, sneak: boolean) {
  const first = batch[0];
  const goal = first?.command === 'submit' && first.intent.kind === 'move' ? offsetCoord(obs.player.pos, first.intent.dir) : undefined;
  const yaw = goal ? Math.atan2(goal.x - position.x, position.y - goal.y) : first?.command === 'steer' ? first.yaw : null;
  if (!first || yaw === null) return;
  const ms = goal ? Math.hypot(goal.x - position.x, goal.y - position.y) * stepMs.player : (batch[1]?.at ?? first.at) - first.at;
  const steps = Math.max(1, Math.round(ms / (sneak ? sneakScale : 1) / motionMs));
  return { input: { at: first.at, command: 'steer', yaw, sneak } as const, end: first.at + steps * motionMs };
}

/** 지연은 전투 중 입력 가능 시각부터 측정한다. 보상·관리·자동 탐색에는 부과하지 않는다. */
export function simulateAdventure(trial: Trial, content: ContentPack, limit = 3000) {
  const { seed, scenario, hero, policy, delay } = trial;
  const sneak = trial.pace === 'sneak';
  if (trial.pace && trial.rules < 6 || sneak && trial.rules < 29) throw new Error('해당 규칙에서 지원하지 않는 이동 방식입니다.');
  if (!content.scenarios.get(scenario)?.adventure || !heroFor(content, scenario, hero)) throw new Error('지원하지 않는 설정');
  let state: ExperimentalClockState = startAdventure(createNewRun(seed, content, undefined, scenario, hero), content, trial.rules);
  const { equippedWeapon, equippedArmor } = policyObservation(state, content).player;
  const memory: Memory = {
    movement: clockMovement(trial.rules), skipOptionalGear: Boolean(trial.gearPolicy), plan: { mode: 'explore', steps: 0 },
    forgePolicy: trial.forgePolicy, visitedForges: new Set(),
    encounterNode: trial.encounterNode, awakenDemon: Boolean(trial.awakenDemon), citadelOrder: trial.citadelOrder,
    kingdomRoute: trial.kingdomRoute, skipSideRewards: Boolean(trial.skipSideRewards),
    initialItems: trial.gearPolicy === 'initial' ? [equippedWeapon, equippedArmor].flatMap(
      /** 비어 있던 슬롯에는 되돌릴 장비가 없다. */ item => item ? [item.id] : []) : [],
  };
  const inputs: Input[] = [];
  let idle = 0;
  let blocked = 0;
  let sawEnemy = false;
  /** 목표 시각(ms)까지 모험을 진행하며 시계가 거부하면 사유와 함께 중단한다. */
  function advance(target: number) {
    const result = advanceExperimentalClock(state, target, content);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
  }
  /** 방향 입력 하나를 재생하고 성공한 입력만 감사 기록에 남긴다. */
  function steer(input: Extract<Input, { command: 'steer' }>) {
    const result = replayClock(state, [input], content);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
    inputs.push(input);
  }
  for (let i = 0; i < limit && state.game.status === 'playing'; i++) {
    const previous = state.timeMs;
    if (!state.game.pendingBossReward && state.playerReadyAt > state.timeMs) advance(state.playerReadyAt);
    if (state.game.status !== 'playing') break;
    if (sneak && !state.sneakHeld && !state.game.pendingBossReward && !state.paused) {
      steer({ at: state.timeMs, command: 'steer', yaw: null, sneak });
    }
    let obs = policyObservation(state, content);
    if (delay && obs.visibleEnemies.length && !obs.pendingBossReward) {
      // 직전 결정 때 적이 보인 경우에만 준비·회복 동안 다음 입력을 생각할 수 있다.
      const thinking = trial.overlap && sawEnemy ? state.timeMs - previous : 0;
      advance(state.timeMs + Math.max(0, delay - thinking));
      obs = policyObservation(state, content);
      if (obs.status !== 'playing') break;
    }
    sawEnemy = obs.visibleEnemies.length > 0;
    const spatial = spatialCommands(commands(obs, policy, state.timeMs, memory, trial.rules), state, content, obs, memory);
    let batch = state.rules >= 7 ? roundCorner(obs, spatial, memory, trial.rules) : spatial;
    if (state.rules >= 62) batch = finishApproach(obs, batch, memory, trial);
    if (trial.pace) {
      const position = observeExperimentalClock(state, content).observation.position;
      const walk = manualStride(batch, obs, position, sneak);
      if (walk) {
        steer(walk.input);
        advance(walk.end);
        // 지속 피해로 적이 쓰러져 보상 선택이 뜨면 엔진이 이동을 해제한다.
        if (state.game.status !== 'playing') break;
        if (state.game.pendingBossReward) continue;
        steer({ command: 'steer', at: state.timeMs, yaw: null, sneak });
        const after = observeExperimentalClock(state, content).observation.position;
        blocked = Math.hypot(after.x - position.x, after.y - position.y) < .01 ? blocked + 1 : 0;
        if (blocked >= 12) break;
        idle = 0;
        continue;
      }
      blocked = 0;
    }
    let result = replayClock(state, batch, content);
    if (state.rules >= 59 && !result.ok && result.index === 0 && result.reason === 'blocked') {
      batch = sidestep(batch[0], obs, memory);
      result = replayClock(state, batch, content);
    }
    if (!batch.length || !result.ok) {
      if (++idle === 12 || obs.pendingBossReward) break;
      advance(state.timeMs + 200);
      continue;
    }
    idle = 0;
    state = result.state;
    inputs.push(...batch);
  }
  const game = state.game;
  const events = game.eventLog;
  /** 실행이 끝난 뒤 내부 사건 이력에서 종류별 발생 횟수를 집계한다. */
  const count = (type: typeof events[number]['type']) => events.filter(
    /** 지정한 사건 종류만 남겨 횟수를 센다. */
    e => e.type === type).length;
  const damage = events.reduce(
    /** 플레이어가 직접 공격으로 입은 피해를 누적한다. */
    (n, e) => e.type === 'attacked' && e.targetId === game.player.id ? n + e.damage : n, 0);
  const attacks = inputs.flatMap(
    /** 제출된 명령의 종류를 추출하되 방향 조준은 실제 공격 종류로 분류한다. */
    input => input.command === 'submit' ? [input.intent.kind === 'aim' ? input.intent.attack : input.intent.kind] : []);
  const warningHits = events.filter(/** 예고 실행 직후 같은 적이 플레이어를 때린 경우만 예고 피격으로 센다. */ (e, index) => {
    const next = events[index + 1];
    return e.type === 'telegraph_executed' && next?.type === 'attacked' &&
      next.attackerId === e.actorId && next.targetId === game.player.id;
  }).length;
  const dot = events.reduce(
    /** 플레이어의 상태 효과 피해를 직접 피격과 별도로 누적한다. */
    (n, e) => e.type === 'status_ticked' && e.targetId === game.player.id ? n + e.damage : n, 0);
  const metrics = {
    warningHits, dot, idle, ...(trial.pace && { blocked }),
    ...trial, status: game.status, floor: game.currentFloor, ms: state.timeMs, actions: game.turn,
    cause: game.deathCause ? formatDeathCause(game.deathCause) : '', damage,
    hp: game.player.hp, mana: game.player.mana, stamina: game.player.stamina, level: game.player.level,
    strides: inputs.filter(
      /** 방향 해제를 빼고 이동 방향을 보낸 횟수만 센다. */
      input => input.command === 'steer' && input.yaw !== null).length,
    melee: attacks.filter(
      /** 명중 여부와 별개로 요청한 근접 공격을 센다. */
      a => a === 'melee').length, shots: attacks.filter(
      /** 제출 기록에서 기본 사격 시도를 구분한다. */
      a => a === 'shoot').length,
    skills: count('skill_used'), potions: count('item_used'), rests: count('rested'), moves: attacks.filter(
      /** 방향 유지와 별개로 칸 이동 요청만 집계한다. */
      a => a === 'move').length,
    rewards: count('boss_reward_claimed'), gear: count('item_equipped'), learned: count('skill_learned'),
    warnings: count('telegraph_started'), executed: count('telegraph_executed'),
  };
  return { metrics, inputs, state };
}
