import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { replayClock } from '../src/application/clockReplay.ts';

const pack = getNodeContentPack();
const policies = ['stand', 'approach', 'strafe', 'jump', 'rush'] as const;
type Policy = typeof policies[number];
type Inputs = Parameters<typeof replayClock>[1][number][];

/** 입구만 기억한다. 150ms 간격으로 현재 화면의 윤곽 또는 적을 조준하고 최대 0.025라디안의 오차를 준다. */
function trial(seed: string, hero: string, policy: Policy) {
  let state = startAdventure(createNewRun(seed, pack, undefined, 'practice_10', hero), pack);
  const home = observeExperimentalClock(state, pack).observation.position;
  const inputs: Inputs = [];
  let attack = false, jumping = false, exposed = 0, hits = 0, shots = 0, lastShot = -1;
  let firstRange: number | undefined;
  for (let i = 1; i <= 200; i++) {
    const { observation: v, timeMs: at, playerReadyAt } = observeExperimentalClock(state, pack);
    if (v.status !== 'playing') break;
    const enemy = v.visibleEnemies[0] ?? v.outlines?.[0];
    const target = v.relicCollected ? home : enemy?.pos ?? v.visibleRelicPos;
    const p = v.position;
    const distance = target ? Math.hypot(target.x - p.x, target.y - p.y) : Infinity;
    const bearing = target ? Math.atan2(target.x - p.x, p.y - target.y) : 0;
    const yaw = bearing + .025 * Math.sin(i * 1.3);
    const pitch = Math.atan2(-.1, Math.max(.4, distance));
    let move: number | null = bearing;
    if (enemy && policy === 'stand') move = null;
    else if (enemy && policy !== 'rush' && distance <= (hero === 'orc' ? 1.2 : 4)) {
      move = policy === 'strafe' ? bearing + (i % 8 < 4 ? 1 : -1) * Math.PI / 2 : null;
    }
    const action = v.relicHere ? 'pickup' : v.relicCollected && v.onStairs === 'exit' ? 'use_exit' : null;
    const commands: Inputs = [
      { command: 'look', at, yaw, pitch },
      { command: 'steer', at, yaw: action ? null : move },
    ];
    const fire = !!enemy && policy !== 'rush';
    if (fire !== attack) commands.push({ command: 'primary', at, down: fire });
    attack = fire;
    const jump = policy === 'jump' && !!enemy && i % 5 === 1;
    if (jump !== jumping) commands.push({ command: 'jump', at, down: jump });
    jumping = jump;
    if (action && at >= playerReadyAt) commands.push({ command: 'submit', at, intent: { kind: action } });
    const result = replayClock(state, commands, pack);
    if (!result.ok) throw new Error([seed, hero, policy, at, result.reason].join(' '));
    const next = advanceExperimentalClock(result.state, at + 150, pack);
    if (!next.ok) throw new Error(next.reason);
    inputs.push(...commands);
    if (enemy) exposed += next.state.timeMs - at;
    // 사건은 입력 결정이 끝난 뒤 집계한다. shot은 빗나간 조준 공격도 포함한다.
    const shot = next.state.shot;
    if (shot && shot.at !== lastShot) {
      lastShot = shot.at;
      shots++;
    }
    for (const event of next.state.publicEvents.slice(state.publicEvents.length)) {
      if (event.type === 'attacked' && event.targetId !== v.player.id) {
        hits++;
        firstRange ??= Math.round(distance * 10) / 10;
      }
    }
    state = next.state;
  }
  const { timeMs, observation: view } = observeExperimentalClock(state, pack);
  return { seed, hero, policy, status: view.status, timeMs, hp: view.player.hp, firstRange, shots, hits, exposed, inputs };
}

for (const seed of ['battle-1', 'battle-2']) {
  for (const hero of ['goblin_archer', 'orc', 'fire_elemental']) {
    for (const policy of policies) {
      const { inputs, ...report } = trial(seed, hero, policy);
      console.log(JSON.stringify(process.argv.includes('--trace') ? { ...report, inputs } : report));
    }
  }
}
