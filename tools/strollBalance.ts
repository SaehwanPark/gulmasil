import { z } from 'zod';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { hero } from './stroll/policy.ts';
import { journey, movement, travel } from './stroll/travel.ts';

const pack = getNodeContentPack();
const args = z.tuple([z.enum(['campaign', 'practice']), z.string().trim().min(1).max(256), movement.optional()]);
const [scope, seed, pace] = args.parse(process.argv.slice(2));

/** 공개 사건의 피해 합을 순 HP 감소와 분리한다. 같은 적 ID도 층이 다르면 다른 상대다. */
function report({ state, inputs, summary }: ReturnType<typeof travel>) {
  const player = state.game.player.id;
  const opponents = new Set<string>();
  const taken = { attacks: 0, status: 0, terrain: 0 };
  const gear = [];
  let floor = 1, hits = 0, kills = 0;
  for (const event of state.publicEvents) {
    if (event.type === 'floor_changed') floor = event.toFloor;
    if (event.type === 'item_equipped') gear.push({ floor, id: event.itemId, name: event.itemName });
    if (event.type === 'actor_died' && event.actorId !== player) kills++;
    if (event.type === 'terrain_triggered' && event.actorId === player) taken.terrain += event.damage;
    if (event.type === 'status_ticked' && event.targetId === player) taken.status += event.damage;
    if (event.type !== 'attacked' || event.damage <= 0) continue;
    if (event.attackerId === player) {
      opponents.add(floor + '/' + event.targetId);
      hits++;
    }
    if (event.targetId === player) {
      opponents.add(floor + '/' + event.attackerId);
      taken.attacks += event.damage;
    }
  }
  const { version, rules, pack, classId, route, seed, movement, stop, interrupted, duels } = summary;
  const end = summary.stages.at(-1);
  return { version, rules, pack, seed, classId, route, movement, stop, interrupted, floor: state.game.currentFloor,
    time: state.timeMs, inputs: inputs.length, jumps: inputs.filter(
      /** 해제 입력을 제외하고 실제 점프 누름 횟수를 센다. */
      i => i.command === 'jump' && i.down).length,
    opponents: opponents.size, hits, kills, taken, hp: end?.hp, gear, weapon: end?.weapon, armor: end?.armor,
    power: end?.power, defense: end?.defense, duels: duels.map(
      /** 결투별 상대와 처치까지 걸린 시간, 명중 횟수만 요약한다. */
      d => ({ id: d.id, time: d.killedAt, hits: d.hits })) };
}

const routes = scope === 'practice' ? practices.map(
  /** 연습 범위에서는 전편 경로명 대신 각 연습 전장의 ID를 사용한다. */
  p => p.id) : journey.options;
for (const route of routes) {
  for (const classId of hero.options) {
    console.log(JSON.stringify(report(travel({ classId, route, seed, aim: 'body' }, pack, pace))));
  }
}
