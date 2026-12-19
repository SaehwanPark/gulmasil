import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { replayClock } from '../src/application/clockReplay.ts';
import { clockSave, openClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';

const pack = getNodeContentPack();
const row = z.object({ record: clockSave });
type RecordedRun = z.infer<typeof clockSave>;

/** 시작 위치와 독립적으로 지형·높이·적 위치를 같은 순서로 직렬화한다. */
function layout(state: ExperimentalClockState) {
  const { map, enemies } = getCurrentFloorState(state.game);
  const grid = [map.tiles, map.ground, enemies.map(
    /** 이름과 HP는 배치 식별에 쓰지 않는다. */
    enemy => enemy.pos)];
  return createHash('sha256').update(JSON.stringify(grid)).digest('hex').slice(0, 10);
}

/**
 * 기준선의 세 교전만 100ms마다 관찰한다. 입력 순서와 원래 시각을 유지한다.
 * @throws Error - 입력 거부나 목표 장면 미진입을 0건으로 오인하지 않도록 중단한다.
 */
function measure(start: ExperimentalClockState, { inputs, scenarioId, timeMs }: RecordedRun) {
  if (!['deep_campaign', 'seven_citadels', 'practice_02'].includes(scenarioId)) return;
  let state = start, index = 0, entry: number | undefined, hash: string | undefined;
  let first: number | undefined, hit: number | undefined;
  let threats = 0, retreat = 0, moved = 0, attacks = 0, empty = 0, used = 0, damage = 0, last = 0;
  const steps: string[] = [];
  for (let at = 0; at <= timeMs + 100; at += 100) {
    const begin = index, before = state.publicEvents.length;
    while ((inputs[index]?.at ?? Infinity) <= at) index++;
    const result = replayClock(state, [...inputs.slice(begin, index), { command: 'advance', at: Math.min(at, timeMs) }], pack);
    if (!result.ok) throw new Error([scenarioId, at, result.reason].join(' '));
    state = result.state;
    const here = scenarioId === 'seven_citadels' ? getCurrentFloorState(state.game).nodeId === 'sc_bone_1' : state.game.currentFloor === 1;
    if (!here) {
      if (entry !== undefined) break;
      continue;
    }
    entry ??= at;
    hash ??= layout(state);
    const { visibleEnemies } = observeExperimentalClock(state, pack).observation;
    if (!visibleEnemies.length) empty += 100;
    threats = Math.max(threats, visibleEnemies.filter(
      /** 동시 경고 수는 관찰 때 위험한 상태만 센다. */
      enemy => enemy.warning?.danger).length);
    const player = state.game.player.id;
    for (const event of state.publicEvents.slice(before)) {
      if (event.type === 'moved' && event.actorId === player) {
        const cell = JSON.stringify(event.to);
        if (steps.at(-2) === cell) retreat++;
        steps.push(cell);
      }
      if (event.type === 'item_used') used++;
      if (event.type !== 'attacked' || event.damage <= 0) continue;
      if (event.attackerId === player) {
        first ??= at - entry;
        if (attacks && last !== steps.length) moved++;
        last = steps.length;
        attacks++;
      }
      if (event.targetId === player) {
        hit ??= at - entry;
        damage += event.damage;
      }
    }
    if (at >= timeMs) break;
  }
  if (entry === undefined) throw new Error(scenarioId + ' 미진입');
  return { entry, hash, elapsed: state.timeMs - entry, first, hit, moved, attacks, threats, retreat, empty, damage, used };
}

for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  const { record } = row.parse(JSON.parse(line));
  const session = openClockSession({ ...record, inputs: [], timeMs: 0 }, pack, false);
  if (!session) throw new Error(record.scenarioId + ' 시작 거부');
  const { scenarioId, seed, classId, inputs, timeMs, version } = record;
  const { rules } = session.state;
  const parity = startAdventure(createNewRun('parity-1', pack, undefined, scenarioId, 'warrior'), pack, rules);
  console.log(JSON.stringify({ scenarioId, version, rules, seed, classId, inputs: inputs.length, timeMs,
    start: parity.game.player.pos, parity: layout(parity), scene: measure(session.state, record) }));
}
