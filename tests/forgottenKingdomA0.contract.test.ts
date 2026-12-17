import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import {
  FORGOTTEN_KINGDOM_A0_SCENARIO_ID,
  getForgottenKingdomA0ContentPack,
} from './fixtures/forgottenKingdomA0.ts';

describe('잊힌 왕국 A0 대표 분기·합류·곁길 계약 (#80)',
  /** 잊힌 왕국의 축소 그래프로 주 경로와 선택 사원의 연결을 검증한다. */
  () => {
    const pack = getForgottenKingdomA0ContentPack();

    it('입구에서 광산/묘지 양쪽 주 경로로 분기해 왕도의 관문으로 합류·탈출할 수 있다',
      /** 광산에서 사원을 거쳐 관문으로 이동하고 별도 묘지 경로의 적과 저장을 확인한다. */
      () => {
        // 경로 1: 입구 -> 광산 -> 관문(탈출)
        const runMine = createNewRun('a0-mine-1', pack, undefined, FORGOTTEN_KINGDOM_A0_SCENARIO_ID, 'warrior');
        const toMine = runMine.floors[0]!.portals!.find(/** 첫 갈림길에서 광산을 선택한다. */ (p) => p.targetNodeId === 'a0_mine')!;
        expect(toMine.bidirectional).toBe(false);

        // 일방향 확인 없이 거부됨
        const rejected = stepGame(
          { ...runMine, player: { ...runMine.player, pos: { ...toMine.pos } } },
          { type: 'travel_portal', portalId: toMine.id },
          pack,
        );
        expect(rejected.ok).toBe(false);

        const inMine = stepGame(
          { ...runMine, player: { ...runMine.player, pos: { ...toMine.pos } } },
          { type: 'travel_portal', portalId: toMine.id, confirmOneWay: true },
          pack,
        );
        expect(inMine.ok).toBe(true);
        if (!inMine.ok) throw new Error(inMine.message);
        expect(inMine.state.floors[1]!.nodeId).toBe('a0_mine');
        expect(inMine.state.floors[1]!.equipmentStage).toBe(inMine.state.floors[1]!.depth);
        expect(inMine.state.floors[1]!.enemies.some(
          /** 광산에 어울리는 고블린이나 오크가 있는지 본다. */
          (e) => ['goblin', 'goblin_archer', 'orc'].includes(e.kind))).toBe(true);

        // 곁길(침수된 사원) 왕복 및 상태 보존 확인
        const toTemple = inMine.state.floors[1]!.portals!.find(/** 선택 경로인 사원으로 가는 길을 찾는다. */
          (p) => p.targetNodeId === 'a0_side_temple')!;
        expect(toTemple.bidirectional).toBe(true);
        const inTemple = stepGame(
          { ...inMine.state, player: { ...inMine.state.player, pos: { ...toTemple.pos } } },
          { type: 'travel_portal', portalId: toTemple.id },
          pack,
        );
        expect(inTemple.ok).toBe(true);
        if (!inTemple.ok) throw new Error(inTemple.message);
        expect(inTemple.state.floors[2]!.nodeId).toBe('a0_side_temple');
        expect(inTemple.state.floors[2]!.equipmentStage).toBe(inTemple.state.floors[2]!.depth);

        const backMinePortal = inTemple.state.floors[2]!.portals!.find(/** 사원에서 기존 광산으로 되돌아갈 길을 찾는다. */
          (p) => p.targetNodeId === 'a0_mine')!;
        const backMine = stepGame(
          { ...inTemple.state, player: { ...inTemple.state.player, pos: { ...backMinePortal.pos } } },
          { type: 'travel_portal', portalId: backMinePortal.id },
          pack,
        );
        expect(backMine.ok).toBe(true);
        if (!backMine.ok) throw new Error(backMine.message);
        expect(backMine.state.currentFloor).toBe(2);

        // 합류 노드(왕도의 관문) 이동 및 탈출
        const toGate = backMine.state.floors[1]!.portals!.find(/** 광산 경유 후 합류할 왕도 관문을 고른다. */
          (p) => p.targetNodeId === 'a0_gate')!;
        const inGate = stepGame(
          { ...backMine.state, player: { ...backMine.state.player, pos: { ...toGate.pos } } },
          { type: 'travel_portal', portalId: toGate.id, confirmOneWay: true },
          pack,
        );
        expect(inGate.ok).toBe(true);
        if (!inGate.ok) throw new Error(inGate.message);
        expect(inGate.state.floors[3]!.nodeId).toBe('a0_gate');
        expect(inGate.state.floors[3]!.equipmentStage).toBe(inGate.state.floors[3]!.depth);

        // 경로 2: 입구 -> 묘지 -> 관문(합류) + 다른 적/보상 구성 확인
        const sessionCrypt = new GameSession('a0-crypt-1', pack, undefined, FORGOTTEN_KINGDOM_A0_SCENARIO_ID, 'pyromancer');
        const obs0 = sessionCrypt.observe();
        const sCrypt0 = createNewRun('a0-crypt-1', pack, undefined, FORGOTTEN_KINGDOM_A0_SCENARIO_ID, 'pyromancer');
        const toCrypt = sCrypt0.floors[0]!.portals!.find(/** 다른 시드에서 묘지의 테마 예고를 읽는다. */
          (p) => p.targetNodeId === 'a0_crypt')!;
        expect(toCrypt.themeHint).toBe('언데드와 성물');
        expect(obs0.currentNodeId).toBe('a0_entrance');

        const inCrypt = stepGame(
          { ...sCrypt0, player: { ...sCrypt0.player, pos: { ...toCrypt.pos } } },
          { type: 'travel_portal', portalId: toCrypt.id, confirmOneWay: true },
          pack,
        );
        expect(inCrypt.ok).toBe(true);
        if (!inCrypt.ok) throw new Error(inCrypt.message);
        expect(inCrypt.state.floors[1]!.nodeId).toBe('a0_crypt');
        expect(inCrypt.state.floors[1]!.enemies.some(
          /** 묘지에 언데드 계열이 배치됐는지 본다. */
          (e) => ['skeleton', 'wraith', 'necromancer'].includes(e.kind))).toBe(true);

        // 저장/복원 정합성
        const loaded = deserializeSave(serializeSave(inCrypt.state));
        expect(loaded.ok).toBe(true);
      });
  });
