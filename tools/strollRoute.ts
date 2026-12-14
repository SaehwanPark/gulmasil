import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { hero } from './stroll/policy.ts';

const options = z.tuple([hero, z.enum(['standard', 'bonus', 'skip', 'hazard']), z.enum(['summary', 'trace'])]);
const [classId, route, format] = options.parse(process.argv.slice(2));
const pack = getNodeContentPack();
const seed = 'route-1';
type Input = Parameters<typeof replayClock>[1][number];

/** 전편 경로를 아는 진단. 전장별 지점은 고정하고 수호자에게만 공개 위치로 반응한다. */
function travel() {
  let state = startAdventure(createNewRun(seed, pack, undefined, 'hell_stroll', classId), pack);
  const inputs: Input[] = [];
  const stages: ReturnType<typeof checkpoint>[] = [];
  let damage = 0;
  const observe = () => observeExperimentalClock(state, pack);
  function command(...batch: Input[]) {
    const result = replayClock(state, batch, pack);
    if (!result.ok) throw new Error([route, classId, state.timeMs, result.index, result.reason].join(' '));
    state = result.state;
    inputs.push(...batch);
  }
  function advance(ms: number) {
    const before = observe();
    const result = advanceExperimentalClock(state, state.timeMs + ms, pack);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
    const after = observe();
    inputs.push({ command: 'advance', at: after.timeMs });
    // 관찰 사이의 순감소만 더한다. 레벨 상승 회복과 상쇄된 피해는 포함하지 않는다.
    damage += Math.max(0, before.observation.player.hp - after.observation.player.hp);
    if (after.observation.status !== 'playing') return false;
    if (after.paused || after.decisionPending || after.timeMs !== before.timeMs + ms) throw new Error('미지원 결정');
    return true;
  }
  function restControls() {
    const { timeMs: at } = observe();
    command({ command: 'primary', down: false, at }, { command: 'steer', yaw: null, at });
  }
  function walk(x: number, y: number, attack = false) {
    const { timeMs: at, observation: v } = observe();
    const yaw = Math.atan2(x - v.position.x, v.position.y - y);
    command({ command: 'look', at, yaw, pitch: attack ? Math.atan(.25) : 0 },
      { command: 'steer', at, yaw }, { command: 'primary', at, down: attack });
    for (let i = 0; i < 130; i++) {
      const { position } = observe().observation;
      if (Math.abs(position.x - x) <= .12 && Math.abs(position.y - y) <= .12) {
        restControls();
        return true;
      }
      if (!advance(60)) return false;
    }
    throw new Error('경로 정체 ' + JSON.stringify({ x, y, at }));
  }
  function fight(y: number) {
    for (let i = 0; i < 180; i++) {
      const { timeMs: at, observation: v, primaryHeld } = observe();
      if (!v.gateSealed) {
        restControls();
        return advance(Math.max(0, observe().playerReadyAt - at)) && walk(9, y);
      }
      const enemy = v.visibleEnemies[0];
      const dx = (enemy?.pos.x ?? 9) - v.position.x, dy = v.position.y - (enemy?.pos.y ?? y);
      const distance = Math.hypot(dx, dy), yaw = Math.atan2(dx, dy);
      const pitch = Math.max(-1.2, Math.min(1.2, Math.atan2((enemy?.lift ?? 0) - .1, distance)));
      command({ command: 'look', at, yaw, pitch },
        { command: 'steer', at, yaw: distance > (classId === 'orc' ? 1 : 4) ? yaw : null });
      if (!primaryHeld) command({ command: 'primary', at, down: true });
      if (!advance(100)) return false;
    }
    throw new Error('수호자 정체');
  }
  function checkpoint() {
    const { timeMs, observation: v } = observe();
    return { floor: v.currentFloor, timeMs, level: v.level, hp: v.player.hp, loss: damage,
      mana: v.player.mana, stamina: v.player.stamina, items: v.inventory.length, collected: v.relicCollected };
  }
  type Step = [number, number, boolean?] | 'pickup' | 'train' | 'cell_bolt' | 'mine_winch' | 'fort_lock' | 'guard' | 'heart';
  function perform(step: Step) {
    if (typeof step !== 'string') return walk(...step);
    const { timeMs: at, observation: v } = observe();
    if (step === 'guard' || step === 'heart') return fight(step === 'guard' ? 2 : 4);
    if (step === 'train') {
      if (route === 'skip') return true;
      const skillId = v.pendingSkillChoices[0]?.choices[0]?.id;
      if (!skillId) throw new Error('강화 누락');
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
  const floors: Step[][] = [
    [[5, 20], [5, 13], [4, 13], [4, 7], [9, 7], 'pickup', [9, 2]],
    ['train', [12, 22], [17, 22], [17, 4], [18, 4], 'pickup', ...detour, [12, 2]],
    [[9, 12], 'cell_bolt', [9, 16], [4, 16], [4, 12], 'cell_bolt', [4, 6], [9, 6], [9, 2]],
    [[4, 20], [4, 3], [9, 3], 'pickup', [4, 3], [4, 20], [9, 20]],
    [[4, 19], [4, 12], 'mine_winch', [4, 5, true], [9, 5], [9, 2]],
    [[9, 11], 'pickup', [9, 2]], ['guard'], ['guard'],
    [[4, 19], [4, 11], 'fort_lock', [14, 11], 'fort_lock', [9, 11], [9, 17]],
    ['heart', 'pickup', ...returnPath],
  ];
  for (const steps of floors) {
    stages.push(checkpoint());
    if (!steps.every(perform)) break;
    const { timeMs: at, observation: v } = observe();
    command({ command: 'submit', at, intent: { kind: v.currentFloor === v.totalFloors ? 'use_exit' : 'descend' } });
    if (!advance(100)) break;
  }
  stages.push(checkpoint());
  const { version, rules, status } = observe().observation;
  return { version, rules, pack: pack.version, classId, seed, route, stages, status, inputs };
}

const { inputs, ...result } = travel();
console.log(JSON.stringify(format === 'trace' ? inputs : { ...result, count: inputs.length }));
