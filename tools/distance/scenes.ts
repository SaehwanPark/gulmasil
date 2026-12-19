import { approach, firstRise } from '../stroll/wyvern.ts';
import { corridor, pass } from '../../tests/fixtures/pass.ts';
import { makeEnemy } from '../../tests/fixtures/openArena.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
import { computeFov } from '../../src/engine/fov.ts';
import { createNewRun, getCurrentFloorState } from '../../src/engine/step.ts';
import type { Sample } from '../../e2e/drawDistance.ts';

const pack = getNodeContentPack();
export interface Frame extends Sample {
  time: number;
  yaw: number;
  pitch: number;
  isolated?: boolean;
}

/** 엔진 관찰과 보이는 원경을 계산할 지도를 분리한다. */
function frame(state: ExperimentalClockState): Frame {
  const { map, explored } = getCurrentFloorState(state.game);
  const view = observeExperimentalClock(state, pack).observation;
  return { view, floor: { map, explored }, time: state.timeMs, yaw: view.gaze?.yaw ?? 0, pitch: view.gaze?.pitch ?? 0 };
}

/** 복도 실험에서만 지도 기억을 채워 문틀 외의 노출 변화가 측정에 섞이지 않게 한다. */
function hall(base: Frame, distance: number, isolated: boolean, fungal = false, x = 2) {
  const { view, floor } = base;
  const position = { x, y: 15 + distance };
  const tiles = floor.map.tiles.map((row, y) => row.map((tile, i) =>
    isolated && (!i || i === 6 || y < 15 || y === 33) ? 'unknown' as const : tile));
  return { ...base, isolated, yaw: Math.atan2(2 - x, distance), pitch: 0,
    view: { ...view, position, tiles, player: { ...view.player, pos: { x: Math.round(x), y: Math.round(position.y) } },
      biome: fungal ? 'fungal_cavern' as const : view.biome } };
}

/** 연속 위치와 그 위치가 속한 정수 칸의 시야를 같이 갱신한다. */
function target(base: ExperimentalClockState, distance: number, count = 1) {
  const { game } = base;
  const floor = getCurrentFloorState(game);
  const position = { x: 3, y: 18 + distance };
  const pos = { x: 3, y: Math.round(position.y) };
  const visible = computeFov(floor.map, pos, game.player.fovRadius);
  const enemies = Array.from({ length: count }, (_, i) => makeEnemy('g' + i, 3 + (i * 2 + 2) % 5 - 2, 18 + Math.floor(i / 5)));
  const state = createExperimentalClock({ ...game, visible, player: { ...game.player, pos },
    floors: [{ ...floor, enemies, explored: visible }, ...game.floors.slice(1)] });
  return frame({ ...state, position, gaze: { yaw: 0, pitch: 0 } });
}

/** @throws 재생 중 거부된 입력이 있으면 불완전한 장면을 쓰지 않는다. */
function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 왕복 표본의 중앙 두 프레임은 지정한 경계 양쪽 0.01칸이다. */
const steps = [.25, .12, .05, .01, -.01, -.05, -.12, -.25, -.12, -.05, -.01, .01, .05, .12];

/** 같은 시드·시각의 표본을 모든 빌드에 전달한다. replay 장면 외에는 시점 또는 지형을 통제한 진단이다. */
export function scenes(): Record<string, Frame[]> {
  const base = corridor(), open = frame(base), closed = frame(corridor(true));
  const practice = (id: string) => startAdventure(createNewRun('field-1', pack, undefined, id, 'orc'), pack);
  const market = practice('practice_04');
  const storm = play(startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'ranger'), pack), approach);
  const ridge = pass(10), floor = getCurrentFloorState(ridge.game);
  const cover = [0, 1, 1.5].map(level => {
    const ground = floor.map.ground?.map((row, y) => row.map(s => y === 14 ? { ...s, level } : s));
    return frame(createExperimentalClock({ ...ridge.game, floors: [{ ...floor, map: { ...floor.map, ground } },
      ...ridge.game.floors.slice(1)] }));
  });
  const sweep = (base: Frame) => steps.map(offset => ({ ...base, yaw: base.yaw + offset * 2 }));
  return {
    torch: [12, 9.01, 8.99, 3].map(d => hall(open, d, true)),
    angle: [12, 9.01, 8.99, 3].map(d => hall(open, d, false, false, 4.5)),
    wall: steps.map(d => hall(open, 9 + d, true)),
    crypt: steps.map(d => hall(open, 9.5 + d, false, false, 3)),
    fungus: steps.map(d => hall(open, 9.5 + d, false, true, 3)),
    enemy: steps.map(d => target(base, 7.5 + d)),
    crowd: [0, 1, 5, 10, 20].map(n => target(base, 7.51, n)),
    door: [closed, open],
    cover,
    court: sweep(frame(practice('practice_02'))),
    gallery: sweep(frame(practice('practice_08'))),
    beast: [frame(practice('practice_03'))],
    market: Array.from({ length: 20 }, (_, i) => frame(play(market, [
      { command: 'steer', at: 0, yaw: 0 }, { command: 'primary', at: 0, down: true },
      { command: 'advance', at: 150 + 75 * i },
    ]))),
    storm: Array.from({ length: 20 }, (_, i) => frame(play(storm, [
      { command: 'advance', at: firstRise + i * 125 },
    ]))),
  };
}
