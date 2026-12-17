import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  createNewRun,
  getCurrentFloorState,
  RESPAWN_TURN_INTERVAL,
  serializeSave,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('유한 잡졸 재출현·파밍 경제·자동 행동 안전 계약 (#63 Slice E)',
  /** 잡졸 재출현이 일어나는 층과 누적 한도, 보상 악용 및 공개 정보 경계를 검사한다. */
  () => {
    it('단기 시나리오(crypt_relic)와 보스 층에서는 재출현이 비활성이고 심층 캠페인 일반 층에서만 동작한다',
      /** 단층·장기 일반층·보스층을 비교해 재출현 조건을 확인한다. */
      () => {
        const shortRun = createNewRun('respawn-short', content, 3, 'crypt_relic', 'warrior');
        expect(shortRun.floors[0]!.respawnEnabled).toBe(false);

        const deepRun = createNewRun('respawn-deep', content, undefined, 'deep_campaign', 'warrior');
        expect(deepRun.floors[0]!.respawnEnabled).toBe(true); // 1층 일반 층
        expect(deepRun.floors[3]!.respawnEnabled).toBe(false); // 4층 보스 층
      });

    it('FOV 밖 기탐색 안전 방에 60턴 주기로 유한 재출현하며 예산 상한과 비누출·저장 영속성을 지킨다',
      /** 60턴 경계에서 재출현시킨 뒤 숨은 개체 정보와 탐색 보존, 반복 생성 상한을 확인한다. */
      () => {
        const base = createNewRun('respawn-cap', content, undefined, 'deep_campaign', 'warrior');
        const floor1 = base.floors[0]!;
        // 1층의 모든 적을 정리하고, 일부 방을 탐색 완료(explored=true)로 만든 뒤 FOV 밖으로 유지
        const explored = floor1.explored.map(/** 재출현 가능한 방을 준비하기 위해 탐색 기록을 행별로 복사한다. */ (row, y) =>
          row.map(/** 이전 기억을 유지하며 바닥 타일을 탐색한 상태로 둔다. */ (v, x) => v || floor1.map.tiles[y]?.[x] === 'floor'),
        );
        const cleared: GameState = {
          ...base,
          floors: [
            {
              ...floor1,
              enemies: [],
              explored,
              respawnTurnCounter: RESPAWN_TURN_INTERVAL - 1,
            },
            ...base.floors.slice(1),
          ],
        };

        const session = new GameSession('respawn-cap', content);
        session.loadSave(serializeSave(cleared));
        const res = session.act({ type: 'wait' });
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        const afterFloor1 = session.exportState().floors[0]!;
        expect(afterFloor1.respawnCount).toBeGreaterThanOrEqual(2);
        expect(afterFloor1.respawnCount).toBeLessThanOrEqual(4);
        expect(afterFloor1.enemies.every(/** 비운 층에 생긴 적 모두가 재출현 개체인지 확인한다. */ (e) => e.isRespawned)).toBe(true);
        // 시야 밖 생성이므로 플레이어 관찰/이벤트 로그에 누출되지 않는다
        const obs = session.observe();
        expect(obs.visibleEnemies.length).toBe(0);
        expect(obs.recentEvents.some(
          /** 최근 공개 사건에서 내부 생성 ID가 드러나는지 찾는다. */
          (e) => JSON.stringify(e).includes('f1-respawn'))).toBe(false);
        // 탐색 마스크가 리셋되지 않는다
        expect(afterFloor1.explored).toEqual(explored);

        // 누적 상한(respawnMaxTotal) 초과 불가 확인
        let state = session.exportState();
        for (let t = 0; t < 300; t += 1) {
          const f = getCurrentFloorState(state);
          state = {
            ...state,
            floors: [
              { ...f, enemies: [] },
              ...state.floors.slice(1),
            ],
          };
          const step = stepGame(state, { type: 'wait' }, content);
          expect(step.ok).toBe(true);
          if (!step.ok) break;
          state = step.state;
        }
        expect(state.floors[0]!.respawnCount).toBeLessThanOrEqual(
          state.floors[0]!.respawnMaxTotal!,
        );
      });

    it('재출현 적은 XP 35%·골드 0·처치 회복 불가로 무한 파밍을 방지하고 계단 이동 시 오프층 시계가 동결된다',
      /** 재출현 적 처치 보상과 층 이동 뒤 떠나온 층의 재출현 시계를 검증한다. */
      () => {
        const base = createNewRun('respawn-econ', content, undefined, 'deep_campaign', 'warrior');
        const floor1 = base.floors[0]!;
        const vampireWeapon = {
          ...createBaseItemInstance(content.items.get('short_sword')!, 'vamp-1'),
          onKillHealHp: 5,
        };
        const respawnedGoblin = {
          ...floor1.enemies[0]!,
          id: 'respawn-test-1',
          pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
          hp: 1,
          xpValue: 20,
          isRespawned: true,
        };
        const setup: GameState = {
          ...base,
          player: {
            ...base.player,
            hp: 15,
            gold: 0,
            equippedWeapon: vampireWeapon,
          },
          floors: [
            { ...floor1, enemies: [respawnedGoblin] },
            ...base.floors.slice(1),
          ],
        };

        const killRes = stepGame(setup, { type: 'move', dir: 'e' }, content);
        expect(killRes.ok).toBe(true);
        if (!killRes.ok) return;
        // XP 35% (round(20 * 0.35) = 7), 골드 0, 처치 시 회복(onKillHealHp) 미발동
        expect(killRes.state.player.xp).toBe(7);
        expect(killRes.state.player.gold).toBe(0);
        expect(killRes.state.player.hp).toBeLessThanOrEqual(15);

        // 계단 하강 후 2층에서 60턴 대기해도 1층의 respawnTurnCounter는 동결 유지
        const floor1CounterBefore = killRes.state.floors[0]!.respawnTurnCounter ?? 0;
        const stairsPos = killRes.state.floors[0]!.map.stairsDownPos!;
        const atStairs: GameState = {
          ...killRes.state,
          player: { ...killRes.state.player, pos: stairsPos },
        };
        const descended = stepGame(atStairs, { type: 'descend' }, content);
        expect(descended.ok).toBe(true);
        if (!descended.ok) return;
        let floor2State = descended.state;
        for (let i = 0; i < 10; i += 1) {
          const w = stepGame(floor2State, { type: 'wait' }, content);
          if (w.ok) floor2State = w.state;
        }
        expect(floor2State.floors[0]!.respawnTurnCounter).toBe(floor1CounterBefore);
      });
  });
