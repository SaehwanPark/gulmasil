import { z } from 'zod';
import { expanded } from '../src/application/fieldShape.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { practices, practiceStage } from '../src/content/stroll.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { hero } from './stroll/policy.ts';
import { raidInputs } from './stroll/raid.ts';

const pack = getNodeContentPack();
const lane = process.argv[2] === '--approach' ? 'approach' : 'south';
const seeds = z.array(z.string().trim().min(1).max(256)).parse(process.argv.slice(lane === 'approach' ? 3 : 2));
type Input = Parameters<typeof replayClock>[1][number];

/** 진입 지점과 장비 위치를 제공한다. 숨은 경계·지원 상태는 입력이 모두 끝난 뒤에만 집계한다. */
function inspect(id: string, seed: string, classId: string) {
  const course = practiceStage(id)?.course;
  if (!course) throw new Error('연습 전장 누락 ' + id);
  const start = startAdventure(createNewRun(seed, pack, undefined, id, classId), pack);
  const field = getCurrentFloorState(start.game);
  const { startPos } = field.map;
  function play(inputs: readonly Input[]) {
    const result = replayClock(start, inputs, pack);
    if (!result.ok) throw new Error([id, classId, seed, result.index, result.reason].join(' '));
    return result.state;
  }
  const first = play([{ command: 'steer', at: 0, yaw: 0 }, { command: 'advance', at: 1800 }]);
  const active = new Set(first.enemies.filter(e => e.sighting || e.support || e.commander).map(e => e.id));
  const groups = new Set(field.enemies.filter(e => active.has(e.id)).map(e => e.company?.band ?? e.id));
  // 봉인을 풀고 북쪽으로 떠나는 대신 남쪽 입구까지 돌아오면 양쪽 보관소 지름길이 열린다.
  const returnTrip: Input[] = course === 'doors' ? [
    { command: 'steer', at: 0, yaw: 0 }, { command: 'steer', at: 2400, yaw: null },
    { command: 'submit', at: 2400, intent: { kind: 'pickup' } },
    { command: 'steer', at: 2500, yaw: Math.PI }, { command: 'steer', at: 4900, yaw: null },
  ] : [];
  const routes = [];
  for (const kind of ['weapon', 'armor'] as const) {
    const prize = field.groundItems.find(e => e.item.kind === kind && e.item.rarity === 'rare');
    if (!prize) throw new Error(course + ' 보관소 누락');
    const plan = raidInputs(returnTrip.at(-1)?.at ?? 0, startPos, prize.pos, course, lane);
    for (const path of ['inputs', 'retreat'] as const) {
      const state = play([...returnTrip, ...plan[path]]);
      const view = observeExperimentalClock(state, pack).observation;
      const distance = Math.hypot(view.position.x - startPos.x, view.position.y - startPos.y);
      routes.push({ kind, path, hp: view.player.hp, time: state.timeMs, equipped: view[kind]?.id === prize.item.id,
        return: distance <= .15, status: view.status, delta: Math.round(distance * 100) / 100 });
    }
  }
  return { course, seed, classId, lane, rules: start.rules, groups: [...groups], routes };
}

for (const { id, course } of practices) {
  if (!expanded(course, currentClockRules)) continue;
  for (const seed of seeds.length ? seeds : ['field-1', 'field-2']) {
    for (const classId of hero.options) console.log(JSON.stringify(inspect(id, seed, classId)));
  }
}
