import { full, practices, practiceStage } from '../../src/content/stroll.ts';
import { raidInputs } from './raid.ts';
import { z } from 'zod';
import { sneakScale } from '../../src/application/awareness.ts';
import type { ContentPack } from '../../src/content/schema.ts';
import { createNewRun } from '../../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, playerCenter, startAdventure } from '../../src/application/experimentalClock.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { hero } from './policy.ts';
import { challenge } from './duel.ts';

export const journey = z.enum(['standard', 'bonus', 'skip', 'hazard', 'armory', 'vault', 'expedition', 'rush', 'crossing', 'forge']);
export const route = z.union([journey, z.enum(practices.map(p => p.id))]);
export const aim = z.enum(['body', 'core']);
export const movement = z.enum(['instant', 'turn', 'clear', 'sneak']);
export const itinerary = z.strictObject({
  classId: hero, route, seed: z.string().trim().min(1).max(256), aim,
});
type Input = Parameters<typeof replayClock>[1][number];
type View = ReturnType<typeof observeExperimentalClock>['observation'];

class Interrupted extends Error {
  constructor(readonly stop: 'unsupported' | 'rejected' | 'stalled' | 'timeout', message: string) {
    super(message);
  }
}

/** 다음 방향을 알고도 시선은 120ms 뒤부터 150ms마다 축당 최대 0.45rad만 회전한다. */
function turn(view: View, yaw: number, pitch: number) {
  const from = view.gaze?.yaw ?? 0, tilt = view.gaze?.pitch ?? 0;
  const diff = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from));
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(diff), Math.abs(pitch - tilt)) / .45));
  return Array.from({ length: count }, (_, i) => ({
    yaw: from + diff * (i + 1) / count, pitch: tilt + (pitch - tilt) * (i + 1) / count, delay: i ? 150 : 120,
  }));
}

/** 알려진 지점으로 가다가 멈췄을 때에만 전방 96° 안에 공개된 근접 표적을 찾는다. */
function blocker(view: View, yaw: number) {
  return view.visibleEnemies.some(e => {
    const dx = e.pos.x - view.position.x, dy = view.position.y - e.pos.y;
    const distance = Math.hypot(dx, dy);
    return distance < 1.3 && dx * Math.sin(yaw) + dy * Math.cos(yaw) >= distance * Math.cos(Math.PI * 48 / 180);
  });
}

/** 전편 경로를 아는 진단. 결투는 별도 제어기로, 일반 이동은 즉시 회전·제한 회전·전방 돌파·전 구간 잠행으로 대조한다. */
export function travel(spec: z.infer<typeof itinerary>, pack: ContentPack, mode: z.infer<typeof movement> = 'instant') {
  const { classId, route, aim, seed } = spec;
  const sneak = mode === 'sneak';
  const pace = sneak ? { sneak: true } : {};
  const practice = practiceStage(route);
  const floors = practice ? [practice] : full;
  const initial = startAdventure(createNewRun(seed, pack, undefined, practice ? route : 'hell_stroll', classId), pack);
  let state = initial;
  const inputs: Input[] = [];
  const stages: ReturnType<typeof checkpoint>[] = [];
  const departures: ReturnType<typeof checkpoint>[] = [];
  const duels: ReturnType<typeof challenge>['summary'][] = [];
  let damage = 0;
  const observe = () => observeExperimentalClock(state, pack);
  function command(...batch: Input[]) {
    const result = replayClock(state, batch, pack);
    if (!result.ok) throw new Interrupted('rejected', result.reason + ' ' + JSON.stringify(batch[result.index]));
    state = result.state;
    inputs.push(...batch);
  }
  function advance(ms: number) {
    const before = state;
    const result = advanceExperimentalClock(state, state.timeMs + ms, pack);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
    const after = state;
    inputs.push({ command: 'advance', at: after.timeMs });
    // 관찰 사이의 순감소만 더한다. 레벨 상승 회복과 상쇄된 피해는 포함하지 않는다.
    damage += Math.max(0, before.game.player.hp - after.game.player.hp);
    if (after.game.status !== 'playing') return false;
    if (after.paused || after.game.pendingBossReward || after.lootIds || after.timeMs !== before.timeMs + ms) throw new Interrupted('unsupported', '장비 또는 보상 선택 필요');
    return true;
  }
  function restControls() {
    const at = state.timeMs;
    command({ command: 'primary', down: false, at }, { command: 'steer', yaw: null, at, ...pace });
  }
  function walk(x: number, y: number, attack = false) {
    const { observation: v } = observe();
    const arrived = (pos: typeof v.position) => Math.abs(pos.x - x) <= .12 && Math.abs(pos.y - y) <= .12;
    const yaw = Math.atan2(x - v.position.x, v.position.y - y);
    const pitch = attack ? Math.atan(.25) : 0;
    if (mode === 'instant') command({ command: 'look', at: state.timeMs, yaw, pitch });
    else {
      if (arrived(v.position)) return true;
      for (const frame of turn(v, yaw, pitch)) {
        if (!advance(frame.delay)) return false;
        command({ command: 'look', at: state.timeMs, yaw: frame.yaw, pitch: frame.pitch });
      }
    }
    const at = state.timeMs;
    command({ command: 'steer', at, yaw, ...pace }, { command: 'primary', at, down: attack });
    let previous = v.position, blocked = 0, firing = attack;
    // 속도만으로 제한에 걸리지 않도록 지점마다 같은 최대 보행 거리를 허용한다.
    const limit = sneak ? Math.ceil(130 / sneakScale) : 130;
    for (let i = 0; i < limit; i++) {
      const position = playerCenter(state);
      if (arrived(position)) {
        restControls();
        return mode === 'instant' || advance(Math.max(0, observe().playerReadyAt - state.timeMs));
      }
      if (!firing && (mode === 'clear' || sneak) && i > 0) {
        blocked = Math.hypot(position.x - previous.x, position.y - previous.y) < .01 ? blocked + 60 : 0;
        previous = position;
        if (blocked >= 420 && blocker(observe().observation, yaw)) {
          if (!advance(120)) return false;
          command({ command: 'primary', at: state.timeMs, down: true });
          firing = true;
        }
      }
      if (!advance(60)) return false;
    }
    throw new Interrupted('stalled', '경로 정체 ' + JSON.stringify({ x, y, at }));
  }
  function fight(y: number) {
    const result = challenge(state, pack, aim === 'core', sneak);
    duels.push(result.summary);
    inputs.push(...result.inputs);
    damage += Math.max(0, state.game.player.hp - result.state.game.player.hp);
    state = result.state;
    if (state.game.status !== 'playing') return false;
    const { timeMs: at, observation: v } = observe();
    if (v.gateSealed) throw new Interrupted('timeout', '수호자 제한 시간 초과');
    restControls();
    const entry = initial.game.floors[v.currentFloor - 1]?.map.startPos;
    if (!entry) throw new Error('수호자 전장 누락');
    return advance(Math.max(0, observe().playerReadyAt - at)) &&
      walk(entry.x, v.position.y) && walk(entry.x, entry.y + y - 19);
  }
  function checkpoint() {
    const { timeMs, observation: v } = observe();
    return { floor: v.currentFloor, timeMs, level: v.level, hp: v.player.hp, loss: damage,
      mana: v.player.mana, stamina: v.player.stamina, items: v.inventory.length, collected: v.relicCollected,
      maxHp: v.player.maxHp, consumables: v.inventory.filter(i => i.kind === 'consumable').map(i => i.defId),
      weapon: v.weapon?.defId, armor: v.armor?.defId, power: v.combat.power, defense: v.combat.defense,
      gold: v.gold, pending: v.pendingSkillChoices.length,
      // 아래 수치는 사후 대조용이다. 경로 선택과 조준은 읽지 않는다.
      xp: state.game.player.xp, remaining: state.game.floors[v.currentFloor - 1]?.enemies.length };
  }
  type Step = [number, number, boolean?] | 'pickup' | 'train' | 'weapon' | 'armor' | 'cell_bolt' | 'mine_winch' | 'fort_lock' | 'guard' | 'heart';
  function perform(step: Step) {
    if (typeof step !== 'string') {
      const index = state.game.currentFloor - 1;
      const entry = initial.game.floors[index]?.map.startPos;
      if (!entry) throw new Error('전장 입구 누락');
      const course = floors[index]?.course;
      const court = course === 'court';
      const startY = court ? 24 : course === 'bridge' || course === 'market' ? 20 : 19;
      return walk(entry.x + step[0] - (court ? 12 : 9), entry.y + step[1] - startY, step[2]);
    }
    const { timeMs: at, observation: v } = observe();
    if (step === 'guard' || step === 'heart') return fight(step === 'guard' ? 2 : 4);
    if (step === 'weapon' || step === 'armor') {
      const field = initial.game.floors[v.currentFloor - 1];
      const course = floors[v.currentFloor - 1]?.course;
      const kind = step;
      const prize = field?.groundItems.find(e => e.item.kind === kind && e.item.rarity === 'rare');
      if (!field || !prize || !course) throw new Interrupted('unsupported', '보관소 위치 없음');
      const plan = raidInputs(at, field.map.startPos, prize.pos, course);
      command(...plan.inputs);
      const after = observe().observation;
      damage += Math.max(0, v.player.hp - after.player.hp);
      if (after.status !== 'playing') return false;
      if (after[kind]?.id !== prize.item.id || Math.hypot(after.position.x - v.position.x, after.position.y - v.position.y) > .15) {
        throw new Interrupted('stalled', '보관소 탈취 또는 귀환 정체');
      }
      return true;
    }
    if (step === 'train') {
      if (practice || route === 'skip') return true;
      const skillId = v.pendingSkillChoices[0]?.choices[0]?.id;
      if (!skillId) throw new Interrupted('unsupported', '강화 선택지 누락');
      command({ command: 'pause', at }, { command: 'manage', at, action: { type: 'learn_skill', skillId } },
        { command: 'resume', at });
      return true;
    }
    if (step === 'pickup') {
      command({ command: 'submit', at, intent: { kind: 'pickup' } });
      return advance(100);
    }
    command({ command: 'submit', at, intent: { kind: 'field', action: { type: 'interact', choiceId: step } } });
    return advance(650);
  }
  const detour: Step[] = route === 'bonus' ? [[18, 3], [3, 3], [12, 3]] : [[18, 2]];
  const returnPath: Step[] = route === 'hazard' ? [[9, 10]] : [[9, 19]];
  if (route === 'hazard') for (let i = 0; i < 10; i++) returnPath.push([14, 10], [4, 10]);
  // 마력원을 얻은 뒤 같은 두 불길을 왕복한다. 요새에서 방어구를 구하는 조건만 다르다.
  if (route === 'crossing' || route === 'forge') returnPath.unshift([9, 10], [14, 10], [4, 10], [9, 10]);
  const raid: Step[] = route === 'armory' ? ['weapon'] : route === 'vault' ? ['armor'] : [];
  const plan: Record<typeof full[number]['course'], Step[]> = {
    bridge: [[5, 20], [5, 13], [4, 13], [4, 7], [9, 7], 'pickup', [9, 2]],
    court: ['train', ...raid, [12, 22], [22, 22], [22, 4], [18, 4], 'pickup', ...detour, [12, 2]],
    prison: [[9, 12], 'cell_bolt', [9, 16], [4, 16], [4, 12], 'cell_bolt', [4, 6], [9, 6], [9, 2]],
    market: [[4, 20], [4, 3], [9, 3], 'pickup', [4, 3], [4, 20], [9, 20]],
    mine: [[4, 19], [4, 12], 'mine_winch', [4, 5, true], [9, 5], [9, 2]],
    doors: [[9, 11], 'pickup', [9, 2]],
    shrine: route === 'bonus' ? ['guard', [5, 2, true], [9, 2]] : ['guard'],
    gallery: route === 'bonus' ? ['guard', [13, 2, true], [9, 2]] : ['guard'],
    fort: [[4, 19], [4, 11], 'fort_lock', [14, 11], 'fort_lock', [14, 12], [9, 12], [9, 17]],
    heart: ['heart', 'pickup', ...returnPath],
  };
  if (route === 'expedition') {
    plan.prison.unshift('weapon');
    plan.shrine.unshift('armor');
  }
  if (route === 'rush') plan.fort.unshift('weapon');
  if (route === 'forge') plan.fort.unshift('armor');
  let interrupted;
  try {
    for (const { course } of floors) {
      stages.push(checkpoint());
      if (!plan[course].every(perform)) break;
      departures.push(checkpoint());
      const { timeMs: at, observation: v } = observe();
      command({ command: 'submit', at, intent: { kind: v.currentFloor === v.totalFloors ? 'use_exit' : 'descend' } });
      if (!advance(100)) break;
    }
  } catch (error) {
    if (!(error instanceof Interrupted)) throw error;
    interrupted = { stop: error.stop, reason: error.message, at: state.timeMs };
  }
  stages.push(checkpoint());
  const { version, rules, status } = observe().observation;
  const summary = { version, rules, pack: pack.version, ...spec, movement: mode, stages, departures, duels, status,
    stop: interrupted?.stop ?? status, interrupted };
  return { initial, state, inputs, summary };
}
