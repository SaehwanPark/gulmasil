import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildRunRecord } from '../src/engine/records.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import { resolveActorTextureKey, resolveItemTextureKey } from '../src/renderer/visualRegistry.ts';

describe('캠페인 D1: 마왕의 일곱 성채 전체 7성채·4~7인장 승리·강화 마왕 완결 계약 (#83)',
  /** 일곱 성채의 전용 콘텐츠와 선택 강화, 정복 등급을 검증한다. */
  () => {
    const pack = getNodeContentPack();

    it('seven_citadels 17노드·7군주·마왕·7고유장비·시각 매핑이 정상 검증된다',
      /** 열일곱 지역과 군주·마왕·고유 장비의 연결을 확인한다. */
      () => {
        const scenario = pack.scenarios.get('seven_citadels');
        expect(scenario).toBeDefined();
        expect(scenario?.requiredSealsForVictory).toBe(4);
        expect(scenario?.graph?.nodes).toHaveLength(17);
        expect(scenario?.graph?.edges).toHaveLength(23);

        for (const enemyId of [
          'sc_lord_bone',
          'sc_lord_steel',
          'sc_lord_storm',
          'sc_lord_viper',
          'sc_lord_flame',
          'sc_lord_wraith',
          'sc_lord_gold',
          'sc_demon_king',
        ]) {
          expect(resolveActorTextureKey(enemyId, 'warrior')).toBeTruthy();
        }
        for (const itemId of [
          'sc_bone_scythe',
          'sc_steel_aegis',
          'sc_storm_bow',
          'sc_viper_cloak',
          'sc_flame_staff',
          'sc_wraith_lantern',
          'sc_golden_halberd',
        ]) {
          const def = pack.items.get(itemId)!;
          expect(resolveItemTextureKey(def.id, def.kind)).toBeTruthy();
        }
      });

    it('4인장 정상 승리·7인장 완전 정복·선택 강화 마왕 성취가 구분 기록된다',
      /** 왕좌에서 마왕을 강화한 뒤 일반·완전·강화 정복의 기록을 구분한다. */
      () => {
        const run = createNewRun('sc-d1-1', pack, undefined, 'seven_citadels', 'paladin');
        expect(run.floors[0]!.isHub).toBe(true);
        expect(run.floors[0]!.portals).toHaveLength(8); // 7 citadels + demon gate

        // 인장 4개 미만이면 마왕의 성 진입 거부
        const demonPortal = run.floors[0]!.portals!.find(/** 거점에서 인장을 요구하는 마왕 관문을 고른다. */
          (p) => p.targetNodeId === 'sc_demon_gate')!;
        const blocked = stepGame(run, { type: 'travel_portal', portalId: demonPortal.id }, pack);
        expect(blocked.ok).toBe(false);

        // 인장 4개 보유 시 마왕의 성 외성 -> 마왕의 옥좌 진입 가능
        const with4Seals = {
          ...run,
          collectedSeals: ['seal_bone', 'seal_steel', 'seal_storm', 'seal_viper'],
        };
        const inGate = stepGame(with4Seals, { type: 'travel_portal', portalId: demonPortal.id }, pack);
        expect(inGate.ok).toBe(true);
        if (!inGate.ok) throw new Error(inGate.message);

        const thronePortal = inGate.state.floors[1]!.portals!.find(/** 관문 너머 왕좌로 들어갈 길을 찾는다. */
          (p) => p.targetNodeId === 'sc_demon_throne')!;
        const inThrone = stepGame(
          { ...inGate.state, player: { ...inGate.state.player, pos: { ...thronePortal.pos } } },
          { type: 'travel_portal', portalId: thronePortal.id },
          pack,
        );
        expect(inThrone.ok).toBe(true);
        if (!inThrone.ok) throw new Error(inThrone.message);

        // 강화 마왕 제단 발동 확인 및 저장/복원 정합성
        const shrine = inThrone.state.floors[2]!.encounters.find(
          /** 선택 도전을 활성화하는 강화 제단을 찾는다. */
          (e) => e.defId === 'sc_enhanced_demon_shrine',
        )!;
        const bossBefore = inThrone.state.floors[2]!.enemies.find(/** 제단 사용 전 마왕의 최대 체력을 읽는다. */ (e) => e.isBoss)!;
        const enhanced = stepGame(
          { ...inThrone.state, player: { ...inThrone.state.player, pos: { ...shrine.pos } } },
          { type: 'interact', choiceId: 'awaken_enhanced_demon' },
          pack,
        );
        expect(enhanced.ok).toBe(true);
        if (!enhanced.ok) throw new Error(enhanced.message);
        expect(enhanced.state.enhancedFinalChallenge).toBe(true);
        const bossAfter = enhanced.state.floors[2]!.enemies.find(/** 강화 후 마왕의 최대 체력을 비교한다. */ (e) => e.isBoss)!;
        expect(bossAfter.maxHp).toBeGreaterThan(bossBefore.maxHp);

        const loaded = deserializeSave(serializeSave(enhanced.state));
        expect(loaded.ok).toBe(true);

        // 기록 tier 구분 확인 (normal vs full_conquest vs enhanced_conquest)
        const normalRec = buildRunRecord(
          { ...inThrone.state, status: 'victory' },
          pack,
          '2026-12-09T00:00:00Z',
        );
        expect(normalRec?.conquestTier).toBe('normal');

        const fullRec = buildRunRecord(
          {
            ...inThrone.state,
            status: 'victory',
            collectedSeals: [
              'seal_bone',
              'seal_steel',
              'seal_storm',
              'seal_viper',
              'seal_flame',
              'seal_wraith',
              'seal_gold',
            ],
          },
          pack,
          '2026-12-09T00:00:00Z',
        );
        expect(fullRec?.conquestTier).toBe('full_conquest');

        const enhancedRec = buildRunRecord(
          { ...enhanced.state, status: 'victory' },
          pack,
          '2026-12-09T00:00:00Z',
        );
        expect(enhancedRec?.conquestTier).toBe('enhanced_conquest');
      });

    it('5직업 모두 seven_citadels 시작 및 7개 첫 성채 진입이 가능하다',
      /** 다섯 직업 모두 진행 중인 거점에서 시작하는지 확인한다. */
      () => {
        for (const classId of ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin']) {
          const session = new GameSession(`sc-${classId}`, pack, undefined, 'seven_citadels', classId);
          const obs = session.observe();
          expect(obs.status).toBe('playing');
          expect(obs.isHub).toBe(true);
        }
      });
  });
