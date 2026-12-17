import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  findPath,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('Phase 3 시나리오, 미션 및 선택적 조우 계약',
  /** 층별 배치의 도달성과 목표·선택 조우의 일회성 진행 조건을 확인한다. */
  () => {
    it.each(['sc-1', 'sc-2', 'abyss-0'])(
      '시나리오(%s)의 유물과 모든 선택적 조우가 각 층 시작 위치에서 도달 가능하다',
      /** 시드별 각 층의 실제 지형에서 시작점과 필수 유물 및 선택 지점 간의 연결을 검사한다. */
      (seed) => {
        const state = createNewRun(seed, content, 3, 'crypt_relic');
        for (const floor of state.floors) {
          if (floor.relicPos) {
            const path = findPath(
              floor.map.startPos,
              floor.relicPos,
              floor.map.width,
              floor.map.height,
              /** 유물까지의 경로에서 존재하는 비벽 타일만 허용한다. */
              (c) => {
                const t = floor.map.tiles[c.y]?.[c.x];
                return Boolean(t && t !== 'wall');
              },
            );
            expect(path).not.toBeNull();
          }
          for (const enc of floor.encounters) {
            const path = findPath(
              floor.map.startPos,
              enc.pos,
              floor.map.width,
              floor.map.height,
              /** 각 조우까지는 적 점유와 무관하게 지형 통행 여부만 묻는다. */
              (c) => {
                const t = floor.map.tiles[c.y]?.[c.x];
                return Boolean(t && t !== 'wall');
              },
            );
            expect(path).not.toBeNull();
          }
        }
      },
    );

    it('유물을 회수하지 않고 탈출 계단에서 탈출 시도 시 거부되며 턴을 소비하지 않는다',
      /** 같은 출구에서 유물 회수 전의 무턴 거부와 회수 후 승리를 비교한다. */
      () => {
        const base = createNewRun('relic-gate', content, 3, 'crypt_relic');
        const floor3 = base.floors[2]!;
        const atExitWithoutRelic: GameState = {
          ...base,
          currentFloor: 3,
          player: { ...base.player, pos: floor3.map.exitPos! },
        };

        const rejected = stepGame(
          atExitWithoutRelic,
          { type: 'use_exit' },
          content,
        );
        expect(rejected.ok).toBe(false);
        if (!rejected.ok) {
          expect(rejected.reason).toBe('objective_incomplete');
        }

        // 유물 위치에서 pickup 후 탈출 시 승리
        const atRelic: GameState = {
          ...base,
          currentFloor: 3,
          player: { ...base.player, pos: floor3.relicPos! },
        };
        const picked = stepGame(atRelic, { type: 'pickup' }, content);
        expect(picked.ok).toBe(true);
        if (!picked.ok) return;
        expect(picked.state.relicCollected).toBe(true);

        const atExitWithRelic: GameState = {
          ...picked.state,
          player: { ...picked.state.player, pos: floor3.map.exitPos! },
        };
        const won = stepGame(atExitWithRelic, { type: 'use_exit' }, content);
        expect(won.ok).toBe(true);
        if (won.ok) {
          expect(won.state.status).toBe('victory');
        }
      });

    it('선택적 조우(피의 제단) 상호작용 시 비용과 보상이 적용되고 재실행할 수 없다',
      /** 같은 제단을 두 번 사용해 비용과 혜택이 중복 적용되는지 확인한다. */
      () => {
        const base = createNewRun('encounter-shrine', content, 3, 'crypt_relic');
        const floor1 = base.floors[0]!;
        const shrine = floor1.encounters.find(/** 생성된 조우 중 실험할 피의 제단을 찾는다. */ (e) => e.defId === 'blood_shrine');
        expect(shrine).toBeDefined();

        const atShrine: GameState = {
          ...base,
          player: { ...base.player, pos: shrine!.pos, hp: 28 },
          floors: base.floors.map(/** 제단 사용 결과를 분리하도록 첫 층의 적만 비운다. */ (f, idx) =>
            idx === 0 ? { ...f, enemies: [] } : f,
          ),
        };

        const res = stepGame(
          atShrine,
          { type: 'interact', choiceId: 'offer_blood' },
          content,
        );
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        expect(res.state.player.hp).toBe(22);
        expect(res.state.player.attack).toBe(atShrine.player.attack + 2);
        expect(
          res.state.player.statuses.some(/** 제단이 부여한 보호막을 플레이어 상태에서 찾는다. */ (s) => s.statusId === 'shielded'),
        ).toBe(true);
        expect(
          res.events.some(/** 선택지가 해결 사건으로 기록됐는지 확인한다. */ (e) => e.type === 'encounter_resolved'),
        ).toBe(true);

        // 이미 해결된 조우 재상호작용 -> 거부
        const again = stepGame(
          res.state,
          { type: 'interact', choiceId: 'offer_blood' },
          content,
        );
        expect(again.ok).toBe(false);
        if (!again.ok) {
          expect(again.reason).toBe('no_encounter_here');
        }
      });
  });
