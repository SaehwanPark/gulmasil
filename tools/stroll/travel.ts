import type { ClockRules } from '../../src/application/clockRules.ts';
import { full, practices, practiceStage } from '../../src/content/stroll.ts';
import { follow } from './return.ts';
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
export const route = z.union([journey, z.enum(practices.map(
  /** 정식 전편 경로 외에 지정 가능한 연습 시나리오 ID를 수집한다. */
  p => p.id))]);
export const aim = z.enum(['body', 'core']);
export const movement = z.enum(['instant', 'turn', 'clear', 'sneak', 'guarded']);
export const itinerary = z.strictObject({
  classId: hero, route, seed: z.string().trim().min(1).max(256), aim,
});
type Input = Parameters<typeof replayClock>[1][number];
type View = ReturnType<typeof observeExperimentalClock>['observation'];

class Interrupted extends Error {
  /** 지원 밖 조건과 입력 거부·진행 정체·제한 시간 초과를 상세 사유와 구분해 전달한다. */
  constructor(readonly stop: 'unsupported' | 'rejected' | 'stalled' | 'timeout', message: string) {
    super(message);
  }
}

/** 다음 방향을 알고도 시선은 120ms 뒤부터 150ms마다 축당 최대 0.45rad만 회전한다. */
function turn(view: View, yaw: number, pitch: number) {
  const from = view.gaze?.yaw ?? 0, tilt = view.gaze?.pitch ?? 0;
  const diff = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from));
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(diff), Math.abs(pitch - tilt)) / .45));
  return Array.from({ length: count }, /** 축별 제한에 맞게 회전을 나누고 첫 입력과 후속 입력에 다른 지연을 준다. */ (_, i) => ({
    yaw: from + diff * (i + 1) / count, pitch: tilt + (pitch - tilt) * (i + 1) / count, delay: i ? 150 : 120,
  }));
}

/** 알려진 지점으로 가다가 멈췄을 때에만 전방 96° 안에 공개된 근접 표적을 찾는다. */
function blocker(view: View, yaw: number) {
  return view.visibleEnemies.some(/** 진행 방향 양쪽 48도 안에서 1.3칸보다 가까운 적만 장애로 본다. */ e => {
    const dx = e.pos.x - view.position.x, dy = view.position.y - e.pos.y;
    const distance = Math.hypot(dx, dy);
    return distance < 1.3 && dx * Math.sin(yaw) + dy * Math.cos(yaw) >= distance * Math.cos(Math.PI * 48 / 180);
  });
}

/** 전편 경로를 아는 진단. 결투는 별도 제어기로, 일반 이동은 즉시 회전·제한 회전·전방 돌파·전 구간 잠행·귀환 보정으로 대조한다. */
export function travel(spec: z.infer<typeof itinerary>, pack: ContentPack, mode: z.infer<typeof movement> = 'instant',
  comparison?: { readonly rules: ClockRules; readonly trial?: 'noCrossfire' }) {
  const { classId, route, aim, seed } = spec;
  const sneak = mode === 'sneak';
  const guarded = mode === 'guarded';
  const instant = mode === 'instant' || guarded;
  const pace = sneak ? { sneak: true } : {};
  const practice = practiceStage(route);
  const floors = practice ? [practice] : full;
  const start = startAdventure(createNewRun(seed, pack, undefined, practice ? route : 'hell_stroll', classId), pack, comparison?.rules);
  const initial = comparison?.trial ? { ...start, trial: comparison.trial } : start;
  let state = initial;
  const inputs: Input[] = [];
  const stages: ReturnType<typeof checkpoint>[] = [];
  const departures: ReturnType<typeof checkpoint>[] = [];
  const duels: ReturnType<typeof challenge>['summary'][] = [];
  let damage = 0;
  /** 현재 시계의 공개 상태와 다음 행동 가능 시각을 함께 읽는다. */
  const observe = () => observeExperimentalClock(state, pack);
  /**
   * 입력 묶음이 모두 통과해야 기록과 상태를 갱신한다.
   * @throws Interrupted - 거부된 입력과 원인을 담아 경로 실행을 중단한다.
   */
  function command(...batch: Input[]) {
    const result = replayClock(state, batch, pack);
    if (!result.ok) throw new Interrupted('rejected', result.reason + ' ' + JSON.stringify(batch[result.index]));
    state = result.state;
    inputs.push(...batch);
  }
  /**
   * 지정한 밀리초만큼 진행하며 실제 시각과 순체력 감소를 기록한다. 종료하면 false다.
   * @throws Error - 시계가 거부하거나 경로에 없는 선택으로 진행이 중단된 경우.
   */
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
  /** 같은 시각에 기본 공격 유지와 이동 방향을 모두 해제한다. */
  function restControls() {
    const at = state.timeMs;
    command({ command: 'primary', down: false, at }, { command: 'steer', yaw: null, at, ...pace });
  }
  /** 경유점으로 회전해 보행을 유지하며 도착·정체·종료를 가린다. 잠행은 같은 이동 거리를 허용하도록 대기 시간을 늘린다. */
  function walk(x: number, y: number, attack = false) {
    const { observation: v } = observe();
    /** 두 축 모두 목표와 0.12칸 이내에 들어오면 도착으로 인정한다. */
    const arrived = (pos: typeof v.position) => Math.abs(pos.x - x) <= .12 && Math.abs(pos.y - y) <= .12;
    const yaw = Math.atan2(x - v.position.x, v.position.y - y);
    const pitch = attack ? Math.atan(.25) : 0;
    if (instant) command({ command: 'look', at: state.timeMs, yaw, pitch });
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
        return instant || advance(Math.max(0, observe().playerReadyAt - state.timeMs));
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
  /** 결투 제어기의 입력과 결과를 합치고 관문이 열리면 정해진 출구 방향으로 돌아온다. */
  function fight(y: number, entry: View['player']['pos']) {
    const result = challenge(state, pack, aim === 'core', sneak);
    duels.push(result.summary);
    inputs.push(...result.inputs);
    damage += Math.max(0, state.game.player.hp - result.state.game.player.hp);
    state = result.state;
    if (state.game.status !== 'playing') return false;
    const { timeMs: at, observation: v } = observe();
    if (v.gateSealed) throw new Interrupted('timeout', '수호자 제한 시간 초과');
    restControls();
    return advance(Math.max(0, observe().playerReadyAt - at)) &&
      walk(entry.x, v.position.y) && walk(entry.x, entry.y + y - 19);
  }
  /** 전장별 자원과 손실을 남긴다. 내부 경험치와 잔존 적 수는 사후 대조에만 쓴다. */
  function checkpoint() {
    const { timeMs, observation: v } = observe();
    return { floor: v.currentFloor, timeMs, level: v.level, hp: v.player.hp, loss: damage,
      mana: v.player.mana, stamina: v.player.stamina, items: v.inventory.length, collected: v.relicCollected,
      maxHp: v.player.maxHp, consumables: v.inventory.filter(
        /** 가방의 장비를 빼고 보유 소모품만 기록한다. */
        i => i.kind === 'consumable').map(
        /** 개체 ID와 무관하게 비교하도록 소모품의 정의 ID를 남긴다. */
        i => i.defId),
      weapon: v.weapon?.defId, armor: v.armor?.defId, power: v.combat.power, defense: v.combat.defense,
      gold: v.gold, pending: v.pendingSkillChoices.length,
      // 아래 수치는 사후 대조용이다. 경로 선택과 조준은 읽지 않는다.
      xp: state.game.player.xp, remaining: state.game.floors[v.currentFloor - 1]?.enemies.length };
  }
  type Step = [number, number, boolean?] | 'pickup' | 'train' | 'weapon' | 'armor' | 'cell_bolt' | 'mine_winch' | 'fort_lock' | 'guard' | 'heart';
  /** 보관소 귀환과 뒤이은 요새 통과에서만 사용한다. 사망과 경유점 미도달을 구별한다. */
  function trace({ inputs, arrived }: ReturnType<typeof follow>) {
    const hp = state.game.player.hp;
    command(...inputs);
    damage += Math.max(0, hp - state.game.player.hp);
    if (state.game.status !== 'playing') return false;
    if (!arrived) throw new Interrupted('stalled', '귀환 경유점 정체');
    return advance(Math.max(0, observe().playerReadyAt - state.timeMs));
  }
  /** 경로표 한 단계를 입구 기준의 이동이나 보상·결투 입력으로 변환한다. 지원 밖 배치나 정체는 중단 사유로 남긴다. */
  function perform(step: Step, entry: View['player']['pos']) {
    const { timeMs: at, observation: v } = observe();
    if (typeof step !== 'string') {
      const course = floors[v.currentFloor - 1]?.course;
      const court = course === 'court';
      const startY = court ? 24 : course === 'bridge' || course === 'market' ? 20 : 19;
      const x = entry.x + step[0] - (court ? 12 : 9), y = entry.y + step[1] - startY;
      if (guarded && course === 'fort' && (route === 'rush' || route === 'forge')) return trace(follow(state, pack, [{ x, y }]));
      return walk(x, y, step[2]);
    }
    if (step === 'guard' || step === 'heart') return fight(step === 'guard' ? 2 : 4, entry);
    if (step === 'weapon' || step === 'armor') {
      const field = initial.game.floors[v.currentFloor - 1];
      const course = floors[v.currentFloor - 1]?.course;
      const kind = step;
      const prize = field?.groundItems.find(
        /** 보관소 진단에서 초기 배치를 읽어 요청한 종류의 희귀 장비 위치를 찾는다. */
        e => e.item.kind === kind && e.item.rarity === 'rare');
      if (!field || !prize || !course) throw new Interrupted('unsupported', '보관소 위치 없음');
      const plan = raidInputs(at, entry, prize.pos, course);
      if (guarded) {
        const { stops, prefix } = plan.home('inputs');
        if (!trace(follow(state, pack, stops, prefix))) return false;
      } else {
        command(...plan.inputs);
        damage += Math.max(0, v.player.hp - state.game.player.hp);
        if (state.game.status !== 'playing') return false;
      }
      const after = observe().observation;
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
      const entry = observe().observation.player.pos;
      if (!plan[course].every(/** 입장 때 본 내 위치를 기준으로 고정 경로를 걷는다. */
        step => perform(step, entry))) break;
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
  const summary = { version, rules, ...(comparison?.trial && { trial: comparison.trial }), pack: pack.version, ...spec, movement: mode, stages, departures, duels, status,
    stop: interrupted?.stop ?? status, interrupted };
  return { initial, state, inputs, summary };
}
