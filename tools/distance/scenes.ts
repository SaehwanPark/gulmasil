import { approach, firstRise } from '../stroll/wyvern.ts';
import { corridor, corridorTarget, pass } from '../../tests/fixtures/pass.ts';
import { visit } from '../../tests/fixtures/expedition.ts';
import { makeEnemy } from '../../tests/fixtures/openArena.ts';
import { replayClock } from '../../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../../src/content/nodePack.ts';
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

/** 같은 거리의 첫 줄부터 다섯 마리씩 배치한다. */
function target(base: ExperimentalClockState, distance: number, count = 1) {
  const enemies = Array.from({ length: count }, (_, i) => makeEnemy('g' + i, 3 + (i * 2 + 2) % 5 - 2, 18 + Math.floor(i / 5)));
  return frame(corridorTarget(base, distance, enemies));
}

/** @throws 재생 중 거부된 입력이 있으면 불완전한 장면을 쓰지 않는다. */
function play(state: ExperimentalClockState, inputs: Parameters<typeof replayClock>[1]) {
  const result = replayClock(state, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 폭풍 고개에서 북쪽을 보며 천천히 걷고, 그대로 남쪽으로 물러난 뒤 양옆을 살핀다. */
function turnBack(start: ExperimentalClockState) {
  let state = play(start, approach.filter(input => input.at <= 9650));
  return Array.from({ length: 36 }, (_, i) => {
    const at = 9650 + i * 100;
    if (i === 0) state = play(state, [{ at, command: 'steer', yaw: 0, sneak: true }]);
    if (i === 14) state = play(state, [{ at, command: 'steer', yaw: Math.PI }]);
    if (i === 21) state = play(state, [{ at, command: 'steer', yaw: null }]);
    state = play(state, [i <= 21 ? { at, command: 'advance' } :
      { at, command: 'look', yaw: .8 * Math.sin((i - 21) * Math.PI / 7), pitch: 0 }]);
    return frame(state);
  });
}

/** 같은 복도 문틀을 석관으로 바꾸고 양옆에 기둥과 묘석을 둔다. */
function carving(base: Frame, distance: number) {
  const sample = hall(base, distance, true);
  const ground = sample.view.tiles.map((row, z) => row.map((_, x) => ({
    level: 0, riseX: 0, riseY: 0, ceiling: 3,
    cover: z !== 15 ? undefined : x === 2 ? 'sarcophagus' as const :
      x === 1 ? 'pier' as const : x === 4 ? 'grave' as const : undefined,
  })));
  return { ...sample, view: { ...sample.view, ground } };
}

/** 앞쪽 한 면만 열어 평면과 입체 사이의 교체 횟수를 구별한다. */
function panel(base: Frame, distance: number) {
  const sample = hall(base, distance, true);
  const tiles = sample.view.tiles.map((row, z) => row.map((tile, x) =>
    x === 2 && (z === 15 || z === 16) ? tile : 'unknown' as const));
  return { ...sample, view: { ...sample.view, tiles } };
}

/** 왕복 표본의 중앙 두 프레임은 지정한 경계 양쪽 0.01칸이다. */
const steps = [.25, .12, .05, .01, -.01, -.05, -.12, -.25, -.12, -.05, -.01, .01, .05, .12];

/** 같은 시드·시각의 표본을 모든 빌드에 전달한다. replay 장면 외에는 시점 또는 지형을 통제한 진단이다. */
export function scenes(): Record<string, Frame[]> {
  const base = corridor(), open = frame(base), closed = frame(corridor(true));
  const practice = (id: string) => startAdventure(createNewRun('field-1', pack, undefined, id, 'orc'), pack);
  // 정상 관찰과 분리한 최대 부하 검사다. 시야 밖의 벽과 바닥까지 한 번에 업로드한다.
  const fields = Array.from({ length: 10 }, (_, i) => {
    const state = practice('practice_' + String(i + 1).padStart(2, '0'));
    const sample = frame(state);
    const { tiles, ground } = sample.floor.map;
    if (!ground) throw new Error('전장 지면 누락');
    return { ...sample, isolated: true, view: { ...sample.view, tiles, ground } };
  });
  // 관문으로 이동시킨 서쪽 숲 입구에서 소나무와 그 사이의 빈 공간을 살핀다.
  const forest = visit(startAdventure(createNewRun('survey-3', pack, undefined, 'mist_march'), pack), 'forest', pack);
  const market = practice('practice_04');
  const start = startAdventure(createNewRun('storm-1', pack, undefined, 'seven_citadels', 'ranger'), pack);
  const storm = play(start, approach);
  const retreat = turnBack(start);
  const ridge = pass(10), floor = getCurrentFloorState(ridge.game);
  const ridgeViews = (empty: boolean) => [0, 1, 1.5].map(level => {
    const ground = floor.map.ground?.map((row, y) => row.map(s => y === 14 ? { ...s, level } : s));
    return frame(createExperimentalClock({ ...ridge.game, floors: [{ ...floor, enemies: empty ? [] : floor.enemies, map: { ...floor.map, ground } },
      ...ridge.game.floors.slice(1)] }));
  });
  const forms = ['crypt_weaver', 'iron_beetle', 'sky_wasp', 'wild_hound', 'fort_archer'].flatMap(kind => {
    const form = pack.enemies.get(kind)?.adventureForm;
    if (!form) throw new Error(kind);
    const enemy = { ...makeEnemy('shape', 3, 18), kind, form };
    return [7.51, 7.49].map(d => frame(corridorTarget(base, d, [enemy])));
  });
  const sweep = (base: Frame) => steps.map(offset => ({ ...base, yaw: base.yaw + offset * 2 }));
  return {
    fields,
    plain: [12, 9.01, 8.99, 3].map(d => ({ ...hall(open, d, true, false, 4), yaw: 0 })),
    depth: steps.map(d => hall(open, 8 + d, false, false, 4.5)),
    torch: [12, 9.01, 8.99, 3].map(d => hall(open, d, true)),
    angle: [12, 9.01, 8.99, 3].map(d => hall(open, d, false, false, 4.5)),
    wall: steps.map(d => hall(open, 9 + d, true)),
    crypt: steps.map(d => hall(open, 9.5 + d, false, false, 3)),
    fungus: steps.map(d => hall(open, 9.5 + d, false, true, 3)),
    enemy: steps.map(d => target(base, 7.5 + d)),
    forms,
    blank: steps.map(d => target(base, 7.5 + d, 0)),
    ...Object.fromEntries([0, 1, 5, 10, 20].map(n => ['count' + n, [target(base, 7.51, n)]])),
    door: [closed, open, closed, open],
    cover: ridgeViews(false),
    ridge: ridgeViews(true),
    carving: steps.map(d => carving(open, 9 + d)),
    panel: [8.6, 8.01, 7.99, 8.01, 7.99, 8.01, 8.6].map(d => panel(open, d)),
    travel: [...Array.from({ length: 37 }, (_, i) => 12 - i / 4), 4, 5, 6, 7, 8, 9, 10, 11, 12]
      .map(d => hall(open, d, false)),
    face: [7.51, 7.49, 7, 6, 5, 4, 3].map(d => target(base, d)),
    retreat,
    // 비룡의 투영 폭을 재기 위한 대조군이다. 예고와 배경은 똑같이 그린다.
    emptyPass: retreat.map(sample => ({ ...sample, view: { ...sample.view,
      outlines: sample.view.outlines?.filter(o => o.form !== 'wyvern') ?? [],
      visibleEnemies: sample.view.visibleEnemies.filter(e => !e.wyvern),
    } })),
    forest: sweep(frame(forest)),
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
