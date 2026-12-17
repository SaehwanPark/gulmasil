import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import {
  getGoldenAbyssB0ContentPack,
  GOLDEN_ABYSS_B0_SCENARIO_ID,
} from './fixtures/goldenAbyssB0.ts';

describe('황금의 심연 B0 대표 4층 구역 계약 (#78)', /** 대표 광산 구역에서 배치와 선택 보상, 직업별 첫 관찰을 검증한다. */ () => {
  const pack = getGoldenAbyssB0ContentPack();

  it('현재 코어만으로 4층 구역·1층 무상 보상·2층 상점·3층 선택 위험·4층 보스 관문이 결정론적으로 생성된다',
    /** 네 층의 사건과 관문 구성을 확인하고 계단·상점 위치를 같은 시드로 대조한다. */
    () => {
      const s1 = createNewRun(
        'b0-seed-1',
        pack,
        undefined,
        GOLDEN_ABYSS_B0_SCENARIO_ID,
        'warrior',
      );
      const s2 = createNewRun(
        'b0-seed-1',
        pack,
        undefined,
        GOLDEN_ABYSS_B0_SCENARIO_ID,
        'warrior',
      );

      expect(s1.floors).toHaveLength(4);
      expect(s1.floors[0]?.encounters.some(/** 첫 층에 무상 금고가 있는지 확인한다. */ (e) => e.defId === 'b0_lucky_vault')).toBe(
        true,
      );
      expect(s1.floors[1]?.shop).toBeDefined();
      expect(s1.floors[1]?.encounters.some(
        /** 포로 연금술사의 위치를 층 구성과 대조한다. */
        (e) => e.defId === 'captive_alchemist')).toBe(
        true,
      );
      expect(s1.floors[2]?.encounters.some(/** 세 번째 층에 선택 궤짝이 있는지 확인한다. */ (e) => e.defId === 'b0_greed_cache')).toBe(
        true,
      );
      expect(
        s1.floors[3]?.enemies.some(/** 마지막 층의 수호자가 보스로 생성됐는지 본다. */ (e) => e.isBoss && e.kind === 'crypt_guardian'),
      ).toBe(true);
      expect(s1.floors[3]?.gateBossId).toBeDefined();
      expect(
        s1.floors[3]?.map.tiles.some(/** 탈출 계단이 찍힌 행을 찾는다. */ (row) => row.includes('stairs_exit')),
      ).toBe(true);

      // 시드 결정론 검증
      expect(s1.floors[0]?.map.stairsDownPos).toEqual(s2.floors[0]?.map.stairsDownPos);
      expect(s1.floors[1]?.shop?.pos).toEqual(s2.floors[1]?.shop?.pos);
    });

  it('1층 행운의 금고는 0 비용으로 장비와 물약을 지급하고, 3층 탐욕의 봉인 궤짝은 거부 시 우회 가능하다',
    /** 금고를 열고 궤짝은 지나쳐 보상 차이와 완료 표식을 확인한다. */
    () => {
      const initialState = createNewRun(
        'b0-seed-2',
        pack,
        undefined,
        GOLDEN_ABYSS_B0_SCENARIO_ID,
        'warrior',
      );

      const f1 = initialState.floors[0]!;
      const vault = f1.encounters.find(/** 무료 보상을 받을 금고를 찾는다. */ (e) => e.defId === 'b0_lucky_vault')!;
      // 플레이어를 금고 위치로 이동한 상태 시뮬레이션 (엔진 조우 계약 확인)
      const atVault = {
        ...initialState,
        player: { ...initialState.player, pos: { ...vault.pos } },
      };
      const claimed = stepGame(
        atVault,
        { type: 'interact', choiceId: 'claim_vault' },
        pack,
      );
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) throw new Error(claimed.message);
      expect(claimed.state.player.inventory.some(/** 가방에서 철검 지급을 확인한다. */ (i) => i.defId === 'iron_sword')).toBe(
        true,
      );
      expect(
        claimed.state.player.inventory.some(/** 치유 물약도 지급됐는지 본다. */ (i) => i.defId === 'healing_potion'),
      ).toBe(true);
      expect(claimed.state.player.xp).toBe(15);

      // 3층 탐욕의 봉인 궤짝 거부 시 0 비용, 상태 이상 없음, 재진입 불가
      const f3 = claimed.state.floors[2]!;
      const greed = f3.encounters.find(/** 거절할 탐욕의 궤짝 위치를 구한다. */ (e) => e.defId === 'b0_greed_cache')!;
      const atGreed = {
        ...claimed.state,
        currentFloor: 3,
        player: { ...claimed.state.player, pos: { ...greed.pos } },
      };
      const skipped = stepGame(
        atGreed,
        { type: 'interact', choiceId: 'ignore' },
        pack,
      );
      expect(skipped.ok).toBe(true);
      if (!skipped.ok) throw new Error(skipped.message);
      expect(
        skipped.state.player.inventory.some(/** 거절한 궤짝의 창이 가방에 들어갔는지 검사한다. */ (i) => i.defId === 'steel_spear'),
      ).toBe(false);
      expect(skipped.state.player.xp).toBe(15);
      expect(
        skipped.state.floors[2]?.encounters.find(/** 무시한 궤짝도 해결 상태인지 본다. */ (e) => e.defId === 'b0_greed_cache')
          ?.resolved,
      ).toBe(true);
    });

  it('5개 직업 모두 golden_abyss_b0에서 정상 시작 및 관찰이 가능하다',
    /** 다섯 직업 모두 첫 관찰에서 광산 구역을 식별해야 한다. */
    () => {
      for (const classId of ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin']) {
        const session = new GameSession(
          `b0-${classId}`,
          pack,
          undefined,
          GOLDEN_ABYSS_B0_SCENARIO_ID,
          classId,
        );
        const obs = session.observe();
        expect(obs.status).toBe('playing');
        expect(obs.totalFloors).toBe(4);
        expect(obs.zoneName).toBe('황금 광산 (B0)');
      }
    });
});
