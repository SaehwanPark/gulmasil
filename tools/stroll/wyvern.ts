import { replayClock } from '../../src/application/clockReplay.ts';
import type { CombatTrial } from '../../src/application/clockRules.ts';
import { observeExperimentalClock, startAdventure } from '../../src/application/experimentalClock.ts';
import type { ContentPack } from '../../src/content/schema.ts';
import { createNewRun } from '../../src/engine/step.ts';

type Input = Parameters<typeof replayClock>[1][number];
type Snapshot = ReturnType<typeof observeExperimentalClock>;
type Enemy = Snapshot['observation']['visibleEnemies'][number];
const east = Math.PI / 2;
export const heroes = ['warrior', 'rogue', 'paladin', 'ranger', 'pyromancer'] as const;
// 첫 갈림길의 탐색을 바꾸지 않는 능선 중간 동쪽 출구로 가서 남쪽 기둥 뒤로 돈다.
export const firstRise = 10650;
export const pass: readonly Input[] = [
  { at: 0, command: 'submit', intent: { kind: 'portal', action: {
    type: 'travel_portal', portalId: 'sc_hub-portal-2-sc_storm_1',
  } } },
  { at: 300, command: 'steer', yaw: east },
  { at: 1200, command: 'steer', yaw: 0 },
  { at: 3300, command: 'steer', yaw: east },
  { at: 4800, command: 'steer', yaw: Math.PI },
  { at: 6900, command: 'steer', yaw: null },
  { at: 6950, command: 'steer', yaw: east },
];
export const approach: readonly Input[] = [...pass,
  { at: 9650, command: 'steer', yaw: 0 }, { at: 9650, command: 'look', yaw: 0, pitch: 0 },
  { at: 10350, command: 'steer', yaw: null }, { at: firstRise, command: 'advance' },
];

/** 공략을 아는 진입 뒤에는 보이는 위험에서 비키고 착지점 옆을 찾아간다. */
function move(view: Snapshot['observation'], enemy: Enemy, yaw: number, distance: number, ranged: boolean) {
  const phase = enemy.wyvern?.phase;
  if (view.fire?.danger || enemy.wyvern?.danger) return yaw + east;
  if (ranged) return null;
  const landing = view.fire?.landing;
  if (landing && enemy.facing !== undefined) {
    const x = landing.x - Math.cos(enemy.facing) * 1.5 - view.position.x;
    const y = landing.y - Math.sin(enemy.facing) * 1.5 - view.position.y;
    if (Math.hypot(x, y) > .16) return Math.atan2(x, -y);
  }
  return (phase === 'rest' || phase === 'turn' || phase === 'bite') && distance > 1.4 ? yaw : null;
}

/** 100ms마다 현재 관찰을 읽는다. 원거리는 기본기를 재시도하고 근접은 착지 후부터 다음 이륙 전까지만 누른다. */
function respond(snapshot: Snapshot, enemy: Enemy): Input[] {
  const { observation: view, timeMs: at } = snapshot;
  const ranged = view.classId === 'ranger' || view.classId === 'pyromancer';
  const x = enemy.pos.x - view.position.x, y = enemy.pos.y - view.position.y;
  const yaw = Math.atan2(x, -y), distance = Math.hypot(x, y);
  const direction = move(view, enemy, yaw, distance, ranged);
  const pitch = Math.min(1.25, Math.atan2((enemy.lift ?? 0) + .16, distance));
  const inputs: Input[] = [{ command: 'look', at, yaw, pitch }, { command: 'steer', at, yaw: direction }];
  if (!snapshot.primaryHeld && (ranged || enemy.wyvern?.phase === 'rest')) inputs.push({ at, command: 'primary', down: true });
  if (snapshot.primaryHeld && !ranged && enemy.wyvern?.phase === 'rise') inputs.push({ at, command: 'primary', down: false });
  return inputs;
}

/**
 * 5화 시작 장비 그대로 선택 광장에 진입한다. 입력 결정 이후에만 사건·자원을 기록한다.
 * @throws 재생 엔진이 입력을 거절하면 그 사유로 중단한다.
 */
export function hunt(hero: typeof heroes[number], pack: ContentPack, trial?: CombatTrial) {
  const game = createNewRun('storm-1', pack, undefined, 'seven_citadels', hero);
  const initial = { ...startAdventure(game, pack), ...(trial && { trial }) };
  const entry = replayClock(initial, approach, pack);
  if (!entry.ok) throw new Error(entry.reason);
  let state = entry.state;
  const inputs = [...approach];
  const hits = [];
  let spent = 0;
  while (state.timeMs < 35000 && state.game.status === 'playing') {
    const now = observeExperimentalClock(state, pack);
    const enemy = now.observation.visibleEnemies.find(e => e.wyvern);
    if (!enemy) break;
    const commands = respond(now, enemy);
    commands.push({ command: 'advance', at: now.timeMs + 100 });
    const result = replayClock(state, commands, pack);
    if (!result.ok) throw new Error(result.reason);
    inputs.push(...commands);
    for (const e of result.state.publicEvents.slice(now.eventCount)) {
      if (e.type === 'attacked' && e.targetId === enemy.id) hits.push({
        by: result.state.timeMs, phase: enemy.wyvern?.phase, damage: e.damage, attenuated: Boolean(e.attenuated),
      });
    }
    spent += Math.max(0, state.game.player.mana - result.state.game.player.mana);
    state = result.state;
  }
  return { initial, inputs, state, hits, spent };
}
