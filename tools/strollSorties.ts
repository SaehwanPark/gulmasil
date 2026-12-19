import { z } from 'zod';
import { expanded } from '../src/application/fieldShape.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { practices, practiceStage } from '../src/content/stroll.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { hero } from './stroll/policy.ts';
import { follow } from './stroll/return.ts';
import { raidInputs } from './stroll/raid.ts';

const pack = getNodeContentPack();
const guarded = process.argv[2] === '--guarded';
const lane = process.argv[2] === '--approach' ? 'approach' : 'south';
const seeds = z.array(z.string().trim().min(1).max(256)).parse(process.argv.slice(guarded || lane === 'approach' ? 3 : 2));
type Input = Parameters<typeof replayClock>[1][number];

/** 진입 지점과 장비 위치를 제공한다. 숨은 경계·지원 상태는 입력이 모두 끝난 뒤에만 집계한다. */
function inspect(id: string, seed: string, classId: string) {
  const course = practiceStage(id)?.course;
  if (!course) throw new Error('연습 전장 누락 ' + id);
  const start = startAdventure(createNewRun(seed, pack, undefined, id, classId), pack);
  const field = getCurrentFloorState(start.game);
  const { startPos } = field.map;
  /**
   * 입력 조합마다 같은 시작 상태에서 독립적으로 재생한다.
   * @throws Error - 입력이 거부되면 조건과 거부 위치를 함께 보고한다.
   */
  function play(inputs: readonly Input[]) {
    const result = replayClock(start, inputs, pack);
    if (!result.ok) throw new Error([id, classId, seed, result.index, result.reason].join(' '));
    return result.state;
  }
  const first = play([{ command: 'steer', at: 0, yaw: 0 }, { command: 'advance', at: 1800 }]);
  const active = new Set(first.enemies.filter(
    /** 첫 접근 후 내부의 목격·지원·지휘 반응 중 하나라도 있는 적을 고른다. */
    e => e.sighting || e.support || e.commander).map(
    /** 초기 부대 배치와 대조할 개체 ID만 모은다. */
    e => e.id));
  const groups = new Set(field.enemies.filter(
    /** 초기에 배치된 적 중 접근에 반응한 개체만 남긴다. */
    e => active.has(e.id)).map(
    /** 같은 부대의 반응을 하나로 묶고 단독 개체는 ID로 구별한다. */
    e => e.company?.band ?? e.id));
  // 봉인을 풀고 북쪽으로 떠나는 대신 남쪽 입구까지 돌아오면 양쪽 보관소 지름길이 열린다.
  const returnTrip: Input[] = course === 'doors' ? [
    { command: 'steer', at: 0, yaw: 0 }, { command: 'steer', at: 2400, yaw: null },
    { command: 'submit', at: 2400, intent: { kind: 'pickup' } },
    { command: 'steer', at: 2500, yaw: Math.PI }, { command: 'steer', at: 4900, yaw: null },
  ] : [];
  if (guarded && course === 'doors') {
    // 8칸 전진과 봉인 해제를 유지하고 남쪽 입구로 되돌아가는 도중의 경비에 대응한다.
    const prefix = returnTrip.slice(0, 3);
    prefix.push({ command: 'advance', at: 2500 });
    const back = follow(start, pack, [startPos], prefix);
    if (!back.arrived) throw new Error([id, classId, seed, '봉인 귀환 정체'].join(' '));
    returnTrip.splice(0, returnTrip.length, ...back.inputs);
  }
  const launch = play(returnTrip);
  const routes = [];
  for (const kind of ['weapon', 'armor'] as const) {
    const prize = field.groundItems.find(
      /** 사전 배치에서 무기 또는 방어구 보관소의 희귀 보상 위치를 얻는다. */
      e => e.item.kind === kind && e.item.rarity === 'rare');
    if (!prize) throw new Error(course + ' 보관소 누락');
    const plan = raidInputs(returnTrip.at(-1)?.at ?? 0, startPos, prize.pos, course, lane);
    for (const path of ['inputs', 'retreat'] as const) {
      const { stops, prefix } = plan.home(path);
      const trace = guarded ? follow(launch, pack, stops, prefix) : { inputs: plan[path], arrived: true };
      const state = play([...returnTrip, ...trace.inputs]);
      const view = observeExperimentalClock(state, pack).observation;
      const distance = Math.hypot(view.position.x - startPos.x, view.position.y - startPos.y);
      routes.push({ kind, path, hp: view.player.hp, time: state.timeMs, equipped: view[kind]?.id === prize.item.id,
        return: trace.arrived && distance <= .15, status: view.status, delta: Math.round(distance * 100) / 100 });
    }
  }
  return { course, seed, classId, lane, ...(guarded && { guarded }), rules: start.rules, groups: [...groups], routes };
}

for (const { id, course } of practices) {
  if (!expanded(course, currentClockRules)) continue;
  for (const seed of seeds.length ? seeds : ['field-1', 'field-2']) {
    for (const classId of hero.options) console.log(JSON.stringify(inspect(id, seed, classId)));
  }
}
