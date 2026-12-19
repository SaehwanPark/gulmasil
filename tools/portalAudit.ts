import { deepStrictEqual, ok } from 'node:assert/strict';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { clearPath } from '../src/application/direct.ts';
import type { ExperimentalClockState as State } from '../src/application/experimentalClock.ts';
import type { ContentPack } from '../src/content/schema.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { sameCoord } from '../src/engine/types.ts';

type Inputs = Parameters<typeof replayClock>[1];

/** 경로 선택 후에만 적의 실제 칸을 읽는다. 움직인 뒤 벽으로 사선을 끊은 구간을 입력당 한 번 센다. */
function tookCover(previous: State, state: State) {
  const { map, enemies } = getCurrentFloorState(previous.game);
  const here = state.game.player.pos, from = previous.game.player.pos;
  return enemies.some(e => e.hp > 0 && previous.game.visible[e.pos.y]?.[e.pos.x] &&
    clearPath(map.tiles, from, e.pos) && !clearPath(map.tiles, here, e.pos));
}

/** 관문 양쪽에서 브라우저 저장을 실제로 다시 열어 남은 입력을 계속한다. 정지 중 바뀐 키 상태는 가져오지 않는다. */
export function measurePortals(initial: State, expected: State, inputs: Inputs, pack: ContentPack) {
  let state = initial, restored = 0;
  const regions = [];
  const footprints = new Set<string>();
  const floor = () => getCurrentFloorState(state.game);
  function play(...batch: Inputs) {
    const result = replayClock(state, batch, pack);
    if (!result.ok) throw new Error(state.timeMs + 'ms ' + result.reason);
    state = result.state;
  }
  function reopen() {
    const loaded = decodeAdventure(encodeAdventure(state), pack);
    ok(loaded, floor().nodeId + ' ' + state.timeMs + 'ms');
    state = loaded.state;
    if (state.paused) play({ command: 'resume', at: state.timeMs });
    restored++;
  }
  function visit() {
    return { node: floor().nodeId, start: state.timeMs, steps: 0, repeated: 0, cover: 0, hits: 0, damage: 0,
      terrain: 0, poison: 0, burn: 0, rests: 0, healed: 0, potions: 0, choices: new Array<string>() };
  }
  let region = visit();
  function record(before: State) {
    const pos = state.game.player.pos;
    const delta = state.publicEvents.slice(before.publicEvents.length);
    if (!sameCoord(before.game.player.pos, pos)) {
      const key = [region.node, pos.x, pos.y].join('/');
      if (footprints.has(key) && delta.every(e => e.type === 'moved')) region.repeated++;
      footprints.add(key);
      region.steps++;
      if (tookCover(before, state)) region.cover++;
    }
    for (const e of delta) {
      if (e.type === 'attacked' && e.targetId === state.game.player.id) {
        region.hits++;
        region.damage += e.damage;
      }
      if (e.type === 'terrain_triggered' && e.actorId === state.game.player.id) region.terrain += e.damage;
      if (e.type === 'status_ticked' && e.targetId === state.game.player.id) {
        if (e.statusId === 'poisoned') region.poison += e.damage;
        if (e.statusId === 'burning') region.burn += e.damage;
      }
      if (e.type === 'rested' && e.actorId === state.game.player.id) {
        region.rests++;
        region.healed += e.healed;
      }
      if (e.type === 'item_used') region.potions++;
      if (e.type === 'encounter_resolved') region.choices.push(e.choiceId);
    }
  }
  for (const input of inputs) {
    const before = state;
    if (input.command !== 'submit' || input.intent.kind !== 'portal') {
      play(input);
      record(before);
      continue;
    }
    play({ command: 'advance', at: input.at });
    record(before);
    reopen();
    if (input.intent.action.confirmOneWay) {
      const action = { ...input.intent.action, confirmOneWay: false };
      const rejected = replayClock(state, [{ ...input, intent: { kind: 'portal', action } }], pack);
      ok(!rejected.ok && rejected.reason === 'confirmation_required', '편도 미확인 이동 허용');
    }
    play(input, { at: input.at + 100, command: 'advance' });
    ok(floor().nodeId !== region.node, '관문 전환 누락');
    regions.push({ ...region, ms: state.timeMs - region.start });
    reopen();
    region = visit();
  }
  if (state.timeMs < expected.timeMs) {
    const before = state;
    play({ at: expected.timeMs, command: 'advance' });
    record(before);
  }
  regions.push({ ...region, ms: state.timeMs - region.start });
  // 직렬화가 제거하는 undefined 속성만 제외한다. 미방문 지역, 장비·보상, 사건, 난수도 비교한다.
  const snapshot = (s: State): unknown => JSON.parse(JSON.stringify([s.timeMs, s.game, s.publicEvents]));
  deepStrictEqual(snapshot(state), snapshot(expected));
  return { restored, regions };
}
