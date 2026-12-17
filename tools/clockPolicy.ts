import { heroFor } from '../src/content/heroes.ts';
import { sneakScale } from '../src/application/awareness.ts';
import { groundWaypoint } from '../src/application/ground.ts';
import { groundHeight } from '../src/engine/elevation.ts';
import { z } from 'zod';
import { clearPath, contacts } from '../src/application/direct.ts';
import { previewSkill } from '../src/application/skillPreview.ts';
import { cell, motionMs } from '../src/application/motion.ts';
import type { Coord } from '../src/engine/types.ts';
import { directionBetween } from '../src/engine/pathfinding.ts';
import { createNewRun, formatDeathCause, offsetCoord, sameCoord, type GameAction } from '../src/engine/index.ts';
import type { ContentPack } from '../src/content/schema.ts';
import { findKnownPath, projectObservation, type PlayerObservation } from '../src/application/session.ts';
import { advanceExperimentalClock, startAdventure, observeExperimentalClock, stepMs, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { clockInput, replayClock } from '../src/application/clockReplay.ts';
import { decideAuto, type AutoPlan } from '../src/application/clockAuto.ts';
import { chooseActionForPolicy, type PolicyName } from './playtest.ts';

type Input = z.infer<typeof clockInput>;
export const pace = z.enum(['run', 'sneak']);
export interface Trial {
  scenario: string;
  hero: string;
  seed: string;
  policy: PolicyName;
  delay: number;
  rules: Exclude<ExperimentalClockState['rules'], 3 | 4 | 5>;
  overlap?: boolean;
  pace?: z.infer<typeof pace>;
}

interface Memory {
  plan: AutoPlan;
  corner?: { enemyId: string; from: Coord; via: Coord; remaining: readonly Coord[]; floor: number };
}

/** 시야를 잃어 직전 칸으로 돌아서려 할 때만 마지막으로 본 적까지의 공개 경로를 한 칸씩 소진한다. */
function roundCorner(obs: PlayerObservation, batch: Input[], memory: Memory): Input[] {
  const input = batch[0];
  const corner = memory.corner;
  delete memory.corner;
  if (input?.command !== 'submit' || input.intent.kind !== 'move' || obs.visibleTelegraphs.length) return batch;
  const from = obs.player.pos;
  const via = offsetCoord(from, input.intent.dir);
  let approach: Memory['corner'];
  for (const enemy of obs.visibleEnemies) {
    const path = findKnownPath(obs, enemy.pos);
    if (path?.[0] && sameCoord(path[0], via) && path[1]) {
      approach = { enemyId: enemy.id, from, via, remaining: path.slice(1), floor: obs.currentFloor };
      break;
    }
  }
  // 모퉁이 양쪽에서 서로 다른 적이 보이면 새 접근 경로도 직전 칸을 가리킬 수 있다.
  if (corner && corner.floor === obs.currentFloor && sameCoord(from, corner.via) && sameCoord(via, corner.from) &&
    (!obs.visibleEnemies.length || approach) && !obs.visibleEnemies.some(enemy => enemy.id === corner.enemyId)) {
    const [next, ...remaining] = corner.remaining;
    const dir = next && directionBetween(from, next);
    if (next && dir && !obs.visibleEnemies.some(enemy => sameCoord(enemy.pos, next)) && findKnownPath(obs, next)?.length === 1) {
      if (remaining.length) memory.corner = { ...corner, from, via: next, remaining };
      memory.plan = { mode: 'explore', steps: 0 };
      return [{ ...input, intent: { kind: 'move', dir } }];
    }
  }
  if (approach) memory.corner = approach;
  return batch;
}

/** 같은 정책의 첫 행동만 취한다. 무료 명령 뒤에도 새 관찰로 다시 판단한다. */
function choose(obs: PlayerObservation, policy: PolicyName, memory: Memory) {
  let action: GameAction | undefined;
  const previous = memory.plan;
  memory.plan = { mode: 'explore', steps: 0 };
  chooseActionForPolicy(obs, policy, {
    act(next) {
      action ??= next;
      return { ok: true };
    },
    autoExplore() {
      const step = decideAuto(obs, previous);
      if ('stop' in step) return { stepsTaken: 0 };
      memory.plan = step.plan;
      const { intent } = step;
      action ??= intent.kind === 'field' ? intent.action : intent.kind === 'move'
        ? { type: 'move', dir: intent.dir } : { type: 'pickup' };
      return { stepsTaken: 1 };
    },
    rest() { action ??= { type: 'rest_turn' }; },
  });
  return action;
}

function commands(obs: PlayerObservation, policy: PolicyName, at: number, memory: Memory): Input[] {
  if (obs.pendingBossReward) {
    const drop = !obs.unlimitedInventory && obs.player.inventory.length >= 12
      ? obs.player.inventory.find(item => item.kind !== 'consumable') ?? obs.player.inventory[0] : undefined;
    const choice = choose({ ...obs, unlimitedInventory: true }, policy, memory);
    const index = choice?.type === 'claim_boss_reward'
      ? obs.pendingBossReward.choices.findIndex(item => item.id === choice.itemId) : -1;
    return [{ at, command: 'claim', index, dropId: drop?.id }];
  }
  const action = choose(obs, policy, memory);
  if (!action) return [];
  const submit = (intent: Extract<Input, { command: 'submit' }>['intent']): Input[] =>
    [{ at, command: 'submit', intent }];
  switch (action.type) {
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
      const enemy = obs.visibleEnemies.find(e => sameCoord(e.pos, tile));
      return enemy ? submit({ kind: 'melee', targetId: enemy.id }) : submit({ kind: 'move', dir: action.dir });
    }
    case 'use_skill': case 'shoot': {
      const target = action.target;
      const enemy = target && obs.visibleEnemies.find(e => sameCoord(e.pos, target));
      if (action.type === 'shoot') return enemy ? submit({ kind: 'shoot', targetId: enemy.id }) : [];
      const skillId = action.skillId;
      if (!target) return submit({ kind: 'self', skillId });
      if (obs.skills.find(sk => sk.id === skillId)?.aoe) return submit({ kind: 'cast', skillId, target });
      return enemy ? submit({ kind: 'skill', skillId, targetId: enemy.id }) : [];
    }
    default: return [];
  }
}

/** 칸 단위 경로 정책에도 모험 화면에 보이는 적의 현재 칸만 전달한다. */
function policyObservation(state: ExperimentalClockState, content: ContentPack): PlayerObservation {
  const base = projectObservation(state.game, content);
  if (state.rules < 6) return base;
  // 규칙 28부터 학습은 위험이 사라질 때까지 보류한다. 신청을 반복하면 교전이 진행되지 않는다.
  const learning = state.rules >= 28 && base.pendingSkillChoices.length > 0;
  const view = learning || base.visibleEnemies.length ? observeExperimentalClock(state, content).observation : undefined;
  const obs = { ...base, visibleShop: base.shopHere,
    pendingSkillChoices: learning && view?.skillLock ? [] : base.pendingSkillChoices };
  if (!view || !base.visibleEnemies.length) return obs;
  const visibleEnemies = base.visibleEnemies.flatMap(enemy => {
    const seen = view.visibleEnemies.find(candidate => candidate.id === enemy.id);
    return seen ? [{ ...enemy, pos: cell(seen.pos) }] : [];
  });
  const legalActions = base.legalActions.filter(entry => entry.kind !== 'shoot' && entry.kind !== 'attack' && entry.kind !== 'use_skill');
  if (view.shootRange) {
    for (const enemy of visibleEnemies) {
      if (Math.hypot(enemy.pos.x - view.position.x, enemy.pos.y - view.position.y) <= view.shootRange + view.bodyRadius) {
        legalActions.push({ kind: 'shoot', action: { type: 'shoot', target: enemy.pos } });
      }
    }
  }
  return { ...obs, visibleEnemies, legalActions };
}

/** 공개된 현재 좌표만 사용해 기존 정책의 희망 대상을 방향 입력으로 바꾼다. */
function spatialCommands(batch: Input[], state: ExperimentalClockState, content: ContentPack, obs: PlayerObservation): Input[] {
  if (state.rules < 6) return batch;
  const input = batch[0];
  if (input?.command !== 'submit') return batch;
  if (input.intent.kind === 'move' && state.rules >= 14) {
    const goal = offsetCoord(obs.player.pos, input.intent.dir);
    if (groundWaypoint(obs.tiles, obs.ground, obs.player.pos, goal)) return batch;
    const view = observeExperimentalClock(state, content).observation;
    const target = view.visibleEnemies.find(e => view.meleeTargets.includes(e.id));
    if (target) return [{ ...input, intent: { kind: 'aim', attack: 'melee',
      yaw: Math.atan2(target.pos.x - view.position.x, view.position.y - target.pos.y) } }];
    const next = findKnownPath(obs, goal)?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir) return [{ ...input, intent: { kind: 'move', dir } }];
  }
  if (!('targetId' in input.intent || input.intent.kind === 'cast')) return batch;
  const intent = input.intent;
  const view = observeExperimentalClock(state, content).observation;
  const enemy = view.visibleEnemies.find(e => intent.kind === 'cast'
    ? sameCoord(cell(e.pos), intent.target) : e.id === intent.targetId);
  if (!enemy) return [];
  const dx = enemy.pos.x - view.position.x;
  const dy = enemy.pos.y - view.position.y;
  const yaw = Math.atan2(dx, -dy);
  const skill = 'skillId' in intent ? view.skills.find(s => s.id === intent.skillId) : undefined;
  if (intent.kind === 'cast' && skill) {
    // 대각선의 적 중심이 사거리 밖이면 같은 방향의 가까운 바닥을 조준한다.
    const scale = Math.min(1, (skill.range - 1e-9) / Math.hypot(dx, dy));
    const target = { x: view.position.x + dx * scale, y: view.position.y + dy * scale };
    if (previewSkill(view, skill, target).targets.length) return [{ ...input, intent: { ...intent, target } }];
  }
  const reach = skill?.range ?? view.shootRange;
  const shape = intent.kind === 'melee' ? view.meleeArc : { reach: reach ?? 0, halfAngle: 0 };
  const hit = (angle: number, arc: typeof shape) =>
    contacts(view.tiles, view.position, angle, arc, view.visibleEnemies, view.ground).length > 0;
  if (intent.kind !== 'cast' && hit(yaw, shape)) {
    const pitch = view.ground ? Math.atan2(groundHeight(view.ground, enemy.pos) + (enemy.lift ?? 0) -
      groundHeight(view.ground, view.position), Math.hypot(dx, dy)) : undefined;
    const aim = pitch === undefined ? { yaw } : { yaw, pitch };
    return [{ ...input, intent: intent.kind === 'skill'
      ? { kind: 'aim', attack: 'skill', skillId: intent.skillId, ...aim }
      : { kind: 'aim', attack: intent.kind, ...aim } }];
  }
  // 모서리에서 보이는 몸체 끝에 닿는지 검사하고, 사거리 밖이라면 접근한 뒤 다시 관찰한다.
  const angle = [yaw, yaw - view.meleeArc.halfAngle - 0.1, yaw + view.meleeArc.halfAngle + 0.1]
    .find(candidate => hit(candidate, view.meleeArc));
  if (angle !== undefined) return [{ ...input, intent: { kind: 'aim', attack: 'melee', yaw: angle } }];
  // 적이 벽 너머에서 기다리는 경우 같은 벽을 향해 계속 걷지 않는다.
  if (view.ground || state.rules >= 7 && !clearPath(view.tiles, view.position, enemy.pos)) {
    const goal = cell(enemy.pos);
    const next = findKnownPath(obs, goal)?.[0];
    const dir = next && !sameCoord(next, goal) && directionBetween(obs.player.pos, next);
    if (dir) return [{ ...input, intent: { kind: 'move', dir } }];
  }
  if (view.ground && view.meleeTargets.length) {
    const target = view.visibleEnemies.find(e => view.meleeTargets.includes(e.id));
    if (target) return [{ ...input, intent: { kind: 'aim', attack: 'melee',
      yaw: Math.atan2(target.pos.x - view.position.x, view.position.y - target.pos.y) } }];
  }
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
  const memory: Memory = { plan: { mode: 'explore', steps: 0 } };
  const inputs: Input[] = [];
  let idle = 0;
  let blocked = 0;
  let sawEnemy = false;
  function advance(target: number) {
    const result = advanceExperimentalClock(state, target, content);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
  }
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
    const spatial = spatialCommands(commands(obs, policy, state.timeMs, memory), state, content, obs);
    const batch = state.rules >= 7 ? roundCorner(obs, spatial, memory) : spatial;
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
    const result = replayClock(state, batch, content);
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
  const count = (type: typeof events[number]['type']) => events.filter(e => e.type === type).length;
  const damage = events.reduce((n, e) => e.type === 'attacked' && e.targetId === game.player.id ? n + e.damage : n, 0);
  const attacks = inputs.flatMap(input => input.command === 'submit' ? [input.intent.kind === 'aim' ? input.intent.attack : input.intent.kind] : []);
  const warningHits = events.filter((e, index) => {
    const next = events[index + 1];
    return e.type === 'telegraph_executed' && next?.type === 'attacked' &&
      next.attackerId === e.actorId && next.targetId === game.player.id;
  }).length;
  const dot = events.reduce((n, e) => e.type === 'status_ticked' && e.targetId === game.player.id ? n + e.damage : n, 0);
  const metrics = {
    warningHits, dot, idle, ...(trial.pace && { blocked }),
    ...trial, status: game.status, floor: game.currentFloor, ms: state.timeMs, actions: game.turn,
    cause: game.deathCause ? formatDeathCause(game.deathCause) : '', damage,
    hp: game.player.hp, mana: game.player.mana, stamina: game.player.stamina, level: game.player.level,
    strides: inputs.filter(input => input.command === 'steer' && input.yaw !== null).length,
    melee: attacks.filter(a => a === 'melee').length, shots: attacks.filter(a => a === 'shoot').length,
    skills: count('skill_used'), potions: count('item_used'), rests: count('rested'), moves: attacks.filter(a => a === 'move').length,
    rewards: count('boss_reward_claimed'), gear: count('item_equipped'), learned: count('skill_learned'),
    warnings: count('telegraph_started'), executed: count('telegraph_executed'),
  };
  return { metrics, inputs, state };
}
