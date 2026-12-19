import { guidance } from '../src/adventure/guidance.ts';
import { expect, it } from 'vitest';
import { decideAuto } from '../src/application/clockAuto.ts';
import { projectObservation, findKnownPath } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { observeExperimentalClock, advanceExperimentalClock, createExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';

const pack = getNodeContentPack();
const base = createNewRun('travel-1', pack, undefined, 'deep_gauntlet');
const view = projectObservation(base, pack);
const explore = { mode: 'explore', steps: 0 } as const;

it('발밑 아이템을 우선 줍되 기억에만 남은 아이템은 쫓지 않는다',
  /** 현재 칸의 물품과 시야에서 사라진 물품을 자동 수집이 구분해야 한다. */
  () => {
    const item = view.player.inventory[0];
    if (!item) throw new Error('시작 물약이 필요합니다');
    const withLoot = { ...view, visibleGroundItems: [{ item, pos: view.player.pos }] };
    expect(decideAuto(withLoot, explore)).toMatchObject({ intent: { kind: 'pickup' } });
    expect(decideAuto({ ...withLoot, visible: [] }, explore)).toEqual(decideAuto(view, explore));
    const first = decideAuto(view, explore);
    if (!('plan' in first)) throw new Error('안전한 첫 이동이 필요합니다');
    expect(decideAuto(view, first.plan)).toEqual({ stop: '이동 차단' });
  });

it.each(['rest', 'explore'] as const)('적이 보이면 %s 시작부터 거부한다',
  /** 각 자동 행동을 시작할 때 적이 보이면 위협 발견으로 멈춰야 한다. */
  mode => {
    const danger = projectObservation(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet'), pack);
    expect(decideAuto(danger, { mode, steps: 0 })).toEqual({ stop: '위협 발견' });
  });

it('휴식은 실제 시계를 써서 잃은 체력을 회복한 뒤 중단한다',
  /** 휴식으로 실제 체력을 회복하면 추가 진행을 요청하지 않아야 한다. */
  () => {
    const state = createExperimentalClock({ ...base, player: { ...base.player, hp: base.player.maxHp - 1 } });
    const step = decideAuto(projectObservation(state.game, pack), { mode: 'rest', steps: 0 });
    if (!('intent' in step)) throw new Error('휴식이 필요합니다');
    const result = submitClockIntent(state, step.intent, pack);
    if (!result.ok) throw new Error(result.reason);
    const advanced = advanceExperimentalClock(result.state, 600, pack);
    if (!advanced.ok) throw new Error(advanced.reason);
    expect(advanced.state.game.player.hp).toBe(base.player.maxHp);
    expect(decideAuto(projectObservation(advanced.state.game, pack), step.plan)).toEqual({ stop: '체력 회복 완료' });
  });

it('audit-1에서 모퉁이를 돌아 시야에서 사라진 목표까지 가며 두 칸을 왕복하지 않는다',
  /** 모퉁이 너머 기억한 목적지로 가는 경로가 되짚기를 반복하지 않아야 한다. */
  () => {
    const game = createNewRun('audit-1', pack, undefined, 'deep_gauntlet', 'paladin');
    const floor = game.floors[1];
    if (!floor) throw new Error('두 번째 층이 필요합니다');
    const pos = { x: 8, y: 5 };
    const known = floor.map.tiles.map(
      /** 이미 탐색한 지도를 행별로 준비한다. */
      row => row.map(
        /** 모든 칸에 탐색 기억을 부여한다. */
        () => true));
    const obs = projectObservation({ ...game, currentFloor: 2, player: { ...game.player, pos },
      visible: known, floors: game.floors.map(
        /** 2층에만 경로 검사에 필요한 기억과 적 배치를 적용한다. */
        f => f.depth === 2 ? { ...f, explored: known, enemies: [], groundItems: [] } : f) }, pack);
    const step = decideAuto({ ...obs, visible: [], itemsHere: [] },
      { mode: 'explore', steps: 1, destination: pos, pickupTarget: { x: 14, y: 4 } });
    expect(step).toMatchObject({ plan: { pickupTarget: { x: 14, y: 4 } }, intent: { kind: 'move' } });
    expect(step).not.toMatchObject({ intent: { dir: 'sw' } });
  });

it('abyss-0 11층에서 벽이 맞닿은 대각선은 클래식만 지나고 모험은 보이는 길로 우회한다',
  /** 실제 막혔던 좌표로 축소해 이동 거부와 공개 명령·자동 탐색·미니맵의 첫걸음을 대조한다. */
  () => {
    const game = createNewRun('abyss-0', pack, undefined, 'deep_campaign', 'warrior');
    const floor = game.floors[10];
    if (!floor) throw new Error('11층이 필요합니다');
    const pos = { x: 28, y: 21 };
    const goal = { x: 29, y: 22 };
    const known = floor.map.tiles.map(
      /** 경계까지 가는 우회로와 주변 벽 이외에는 목적지 너머 한 칸만 가린다. */
      (row, y) => row.map(/** 다음 탐색 목표는 모서리 너머에 있다. */ (_, x) => x !== 30 || y !== 23));
    const scene = { ...game, currentFloor: 11, player: { ...game.player, pos }, visible: known,
      floors: game.floors.map(/** 지형과 계단 위치는 원본 그대로 두고 적과 습득물만 비운다. */
        f => f === floor ? { ...f, explored: known, enemies: [], groundItems: [] } : f) };
    const obs = projectObservation(scene, pack);
    expect(findKnownPath(obs, goal)).toEqual([goal]);
    // 검증하려는 두 벽은 원래 11층에 있다. 생성 단계를 건너뛰고 현행 이동·관찰 규칙만 적용한다.
    const clock = createExperimentalClock(scene);
    const view = observeExperimentalClock(clock, pack).observation;
    expect(submitClockIntent(clock, { kind: 'move', dir: 'se' }, pack)).toMatchObject({ ok: false, reason: 'blocked_by_wall' });
    expect(view.legalActions).not.toContainEqual({ kind: 'move', action: { type: 'move', dir: 'se' } });
    const step = decideAuto(obs, explore);
    if (!('intent' in step) || step.intent.kind !== 'move') throw new Error('탐색 우회로 필요');
    expect(submitClockIntent(clock, step.intent, pack).ok).toBe(true);
    expect(guidance(view, undefined)?.step).toEqual(step.plan.destination);
  });
