import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import {
  getSevenCitadelsD0ContentPack,
  SEVEN_CITADELS_D0_SCENARIO_ID,
} from './fixtures/sevenCitadelsD0.ts';

describe('일곱 성채 D0 거점·대표 성채·인장 관문 계약 (#82)',
  /** 두 성채의 선택 순서와 인장 관문을 축소 그래프에서 검증한다. */
  () => {
    const pack = getSevenCitadelsD0ContentPack();

    it('성채 공략 순서 변경(뼈→강철 vs 강철→뼈)·미완 성채 재진입 단계 보존·인장 멱등이 동작한다',
      /** 미완 성채의 단계 유지와 다른 첫 선택, 복원 후 인장 한 개와 두 개의 차이를 확인한다. */
      () => {
        // 1. 순서 A: 뼈의 성채 먼저 진입 후 미완 상태로 거점 복귀 -> 재진입해도 단계 1 유지
        const runA = createNewRun('d0-order-a', pack, undefined, SEVEN_CITADELS_D0_SCENARIO_ID, 'warrior');
        expect(runA.floors[0]!.isHub).toBe(true);
        expect(runA.floors[0]!.shop).toBeDefined();

        const pBoneA = runA.floors[0]!.portals!.find(/** 첫 경로로 뼈의 성채를 고른다. */ (p) => p.targetNodeId === 'd0_bone')!;
        const inBoneA = stepGame(runA, { type: 'travel_portal', portalId: pBoneA.id }, pack);
        expect(inBoneA.ok).toBe(true);
        if (!inBoneA.ok) throw new Error(inBoneA.message);
        expect(inBoneA.state.citadelStages?.d0_bone).toBe(1);
        expect(inBoneA.state.floors[1]!.equipmentStage).toBe(1);

        // 미완 상태로 거점 귀환
        const backFromBone = inBoneA.state.floors[1]!.portals!.find(/** 미완 상태로 빠져나갈 귀환로를 찾는다. */
          (p) => p.targetNodeId === 'd0_hub')!;
        const hubAgain = stepGame(
          { ...inBoneA.state, player: { ...inBoneA.state.player, pos: { ...backFromBone.pos } } },
          { type: 'travel_portal', portalId: backFromBone.id },
          pack,
        );
        expect(hubAgain.ok).toBe(true);
        if (!hubAgain.ok) throw new Error(hubAgain.message);

        // 인장 1개 획득 상태로 뼈의 성채 재진입해도 단계 1 그대로 유지
        const withOneSeal = { ...hubAgain.state, collectedSeals: ['d0_seal_steel'] };
        const reenterBone = stepGame(withOneSeal, { type: 'travel_portal', portalId: pBoneA.id }, pack);
        expect(reenterBone.ok).toBe(true);
        if (!reenterBone.ok) throw new Error(reenterBone.message);
        expect(reenterBone.state.citadelStages?.d0_bone).toBe(1);
        expect(reenterBone.state.floors[1]!.equipmentStage).toBe(1);

        // 2. 순서 B: 강철의 성채 먼저 진입 -> citadelStages['d0_steel'] === 1
        const sessionB = new GameSession('d0-order-b', pack, undefined, SEVEN_CITADELS_D0_SCENARIO_ID, 'pyromancer');
        const obsB0 = sessionB.observe();
        const pSteelB = obsB0.visiblePortals.find(/** 다른 세션의 첫 관찰에서 강철의 성채를 고른다. */
          (p) => p.targetNodeId === 'd0_steel')!;
        const enterSteelB = sessionB.act({ type: 'travel_portal', portalId: pSteelB.id });
        expect(enterSteelB.ok).toBe(true);
        if (!enterSteelB.ok) throw new Error(enterSteelB.message);
        expect(enterSteelB.observation.currentNodeId).toBe('d0_steel');

        // 저장/복원 후 거점 관문 조건 확인 (인장 2개 미만 시 거부, 2개 시 개방)
        const saved = serializeSave(reenterBone.state);
        const loaded = deserializeSave(saved);
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) throw new Error(loaded.message);

        const pDemon = loaded.state.floors[0]!.portals!.find(/** 복원한 거점에서 인장 수를 검사할 마왕성 입구를 찾는다. */
          (p) => p.targetNodeId === 'd0_demon_castle')!;
        const atHubWith1Seal = { ...loaded.state, currentFloor: 1 };
        const blocked = stepGame(atHubWith1Seal, { type: 'travel_portal', portalId: pDemon.id }, pack);
        expect(blocked.ok).toBe(false);

        const atHubWith2Seals = {
          ...atHubWith1Seal,
          collectedSeals: ['d0_seal_bone', 'd0_seal_steel'],
        };
        const opened = stepGame(atHubWith2Seals, { type: 'travel_portal', portalId: pDemon.id }, pack);
        expect(opened.ok).toBe(true);
      });
  });
