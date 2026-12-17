import { expect, it } from 'vitest';
import { decideAuto } from '../src/application/clockAuto.ts';
import { projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, createExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';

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
