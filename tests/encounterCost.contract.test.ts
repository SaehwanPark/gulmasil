import { expect, it } from 'vitest';
import { projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState, stepGame } from '../src/engine/step.ts';
import { simulateRun } from '../tools/playtest.ts';

const pack = getNodeContentPack();

it.each([
  { id: 'blood_shrine', choiceId: 'offer_blood', hp: 6, stamina: 0, allowed: false },
  { id: 'blood_shrine', choiceId: 'offer_blood', hp: 7, stamina: 0, allowed: true },
  { id: 'abandoned_forge', choiceId: 'claim_spear', hp: 1, stamina: 2, allowed: false },
  { id: 'abandoned_forge', choiceId: 'claim_spear', hp: 1, stamina: 3, allowed: true },
])('$id · 체력 $hp, 스태미나 $stamina · 선택 번호를 유지하고 지불 가능한 행동만 안내한다',
  /** 비용 경계에만 집중하도록 입구에 해당 조우 하나를 배치하고 같은 명령의 엔진 판정을 대조한다. */
  ({ id, choiceId, hp, stamina, allowed }) => {
    const game = createNewRun('cost', pack, 1, 'crypt_relic');
    const player = { ...game.player, hp, stamina };
    const entry = { id, defId: id, name: id, description: id, pos: player.pos, resolved: false };
    const state = { ...game, player, floors: [{ ...getCurrentFloorState(game), enemies: [], encounters: [entry] }] };
    const view = projectObservation(state, pack);
    expect(view.encounterChoicesHere.map(/** 번호 순서를 보존한다. */ choice => choice.id)).toEqual([choiceId, 'ignore']);
    expect(view.legalActions.flatMap(/** 현재 지불 가능한 선택지만 추린다. */
      ({ action }) => action.type === 'interact' ? [action.choiceId] : [])).toEqual(allowed ? [choiceId, 'ignore'] : ['ignore']);
    const result = stepGame(state, { type: 'interact', choiceId }, pack);
    if (allowed) expect(result.ok).toBe(true);
    else expect(result).toMatchObject({ ok: false, reason: 'insufficient_resource' });
  });

it('클래식 1화에서 지불할 수 없는 강철 창을 계속 요청하지 않는다',
  /** 4층의 조우 뒤 다음 구역에 도착하는지만 검사한다. */
  () => {
    const run = simulateRun('audit-7', 'warrior', 'defensive', 400, 'deep_campaign', pack);
    expect(run.maxFloorReached).toBeGreaterThan(4);
  });
