import { z } from 'zod';
import { replayClock } from '../src/application/clockReplay.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import type { GameEvent } from '../src/engine/types.ts';
import { hero } from './stroll/policy.ts';
import { travel } from './stroll/travel.ts';

const [classId, seed] = z.tuple([hero, z.string().trim().min(1).max(256)]).parse(process.argv.slice(2));
const pack = getNodeContentPack();

/** 확정된 입력의 사후 진단 전용. 불길·상태 사망을 적의 직접 처치로 세지 않는다. */
function tally(events: readonly GameEvent[], player: string) {
  let received = 0, crossHits = 0, directKills = 0, crossKills = 0, environmentDeaths = 0, used = 0;
  for (const event of events) {
    if (event.type === 'attacked') {
      if (event.targetId === player) received += event.damage;
      else if (event.attackerId !== player) crossHits++;
    }
    if (event.type === 'item_used') used++;
    if (event.type === 'actor_died' && event.actorId !== player) {
      if (event.byActorId === player) directKills++;
      else if (event.byActorId === 'status' || event.byActorId === 'terrain' || event.byActorId === 'hazard') environmentDeaths++;
      else crossKills++;
    }
  }
  return { received, crossHits, directKills, crossKills, environmentDeaths, used };
}

/**
 * 정책 실행 뒤 첫 공개 단계 관찰 시각(ms)에서 재생을 나눠 직접 피격 피해·소모·처치를 센다.
 * @throws 입력을 재생할 수 없을 때 거부 시각과 원인을 알린다.
 */
function phases({ initial, inputs, summary }: ReturnType<typeof travel>) {
  const entrance = summary.stages.find(s => s.floor === initial.game.totalFloors && !s.collected);
  const duel = summary.duels.find(d => d.start === entrance?.timeMs);
  if (!duel) return [];
  let cursor = 0;
  let state = initial;
  /** 이미 처리한 입력은 다시 쓰지 않는다. 관측 시각과 같은 명령은 앞 구간에 포함한다. */
  function through(at: number) {
    const start = cursor;
    while ((inputs[cursor]?.at ?? Infinity) <= at) cursor++;
    const replay = replayClock(state, [...inputs.slice(start, cursor), { command: 'advance', at }], pack);
    if (!replay.ok) throw new Error([at, replay.reason].join(' '));
    return replay.state;
  }
  state = through(duel.start);
  // 처치 시 초과 피해를 빼고 보복으로 인한 손실도 포함하도록 몸체의 실제 HP 차이를 쓴다.
  const bossHp = () => getCurrentFloorState(state.game).enemies.find(e => e.id === duel.id)?.hp ?? 0;
  const rows = [];
  for (const [i, { phase, at }] of duel.phases.entries()) {
    const from = i === 0 ? 0 : at;
    const to = duel.phases[i + 1]?.at ?? duel.killedAt ?? duel.duration;
    const before = state.game.eventLog.length;
    const previous = bossHp();
    state = through(duel.start + to);
    rows.push({ phase, from, to, bossLoss: previous - bossHp(), hp: state.game.player.hp,
      ...tally(state.game.eventLog.slice(before), state.game.player.id) });
  }
  return rows;
}

for (const route of ['practice_10', 'skip'] as const) {
  for (const comparison of [{ rules: 49 }, { rules: 50 }, { rules: 50, trial: 'noCrossfire' }] as const) {
    const run = travel({ classId, seed, route, aim: 'body' }, pack, 'clear', comparison);
    const { state, summary } = run;
    const { game } = state;
    const entry = summary.stages.find(s => s.floor === game.totalFloors && !s.collected);
    const foes = getCurrentFloorState(game).enemies;
    console.log(JSON.stringify({ ...comparison, version: summary.version, pack: summary.pack, classId, seed, route,
      stop: summary.stop, interrupted: summary.interrupted, timeMs: state.timeMs, hp: game.player.hp,
      collected: game.relicCollected, entry, phases: phases(run), remaining: foes.length,
      summoned: foes.filter(e => e.isSummoned).length, total: tally(game.eventLog, game.player.id) }));
  }
}
