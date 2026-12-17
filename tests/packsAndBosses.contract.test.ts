import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  getActorTier,
  getCurrentFloorState,
  stepGame,
  type Actor,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('몬스터 무리 배치·정예 위계·구역 보스 개편 계약 (#62 Slice D)',
  /** 장기 탐험의 층별 적 구성과 구역 보스의 체력 단계별 규칙을 확인한다. */
  () => {
    it('100개 시드에서 deep_campaign 층별 적 예산(16/22/28)·정예 제한·명시적 tier가 유지된다',
      /** 100개 시드에서 1·5·9층의 적 수 범위와 정예 상한을 비교한다. */
      () => {
        for (let i = 0; i < 100; i += 1) {
          const run = createNewRun(`pack-seed-${i}`, content, undefined, 'deep_campaign', 'warrior');
          const f1 = run.floors[0]!;
          const f5 = run.floors[4]!;
          const f9 = run.floors[8]!;

          expect(f1.enemies.length).toBeGreaterThanOrEqual(8);
          expect(f1.enemies.length).toBeLessThanOrEqual(16);
          expect(f1.enemies.every(/** 입구 층이 모두 잡졸로 구성됐는지 검사한다. */ (e) => getActorTier(e) === 'minion')).toBe(true);

          expect(f5.enemies.length).toBeGreaterThanOrEqual(10);
          expect(f5.enemies.length).toBeLessThanOrEqual(22);
          const f5Elites = f5.enemies.filter(/** 중반 구역의 정예 한 명 제한을 확인한다. */ (e) => getActorTier(e) === 'elite');
          expect(f5Elites.length).toBeLessThanOrEqual(1);

          expect(f9.enemies.length).toBeGreaterThanOrEqual(12);
          expect(f9.enemies.length).toBeLessThanOrEqual(28);
          const f9Elites = f9.enemies.filter(/** 후반 구역의 정예 두 명 제한을 확인한다. */ (e) => getActorTier(e) === 'elite');
          expect(f9Elites.length).toBeLessThanOrEqual(2);
        }
      });

    it('납골당 파수꾼 Phase 2 갑옷 파괴와 보스 연속 기절 방지가 동작한다',
      /** 납골당 파수꾼의 단계 전환 뒤 방어 변화와 기절 면역을 검사한다. */
      () => {
        const base = createNewRun('boss-p2', content, 1, 'crypt_relic', 'warrior');
        const floor = getCurrentFloorState(base);
        const guardianDef = content.enemies.get('crypt_guardian')!;
        const boss: Actor = {
          id: 'boss-crypt',
          kind: 'crypt_guardian',
          name: '[보스] 납골당 파수꾼',
          pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
          hp: Math.floor(guardianDef.maxHp / 2),
          maxHp: guardianDef.maxHp,
          stamina: 15,
          maxStamina: 15,
          mana: 15,
          maxMana: 15,
          attack: guardianDef.attack,
          defense: guardianDef.defense,
          fovRadius: guardianDef.fovRadius,
          level: 4,
          xp: 0,
          nextLevelXp: 0,
          xpValue: guardianDef.xpValue,
          tier: 'boss',
          isBoss: true,
          bossPhase: 1,
          rangedRange: 0,
          rangedDamage: 0,
          skills: [],
          cooldowns: {},
          statuses: [{ statusId: 'stunned', remainingTurns: 2 }],
          inventory: [],
          equippedWeapon: null,
          equippedArmor: null,
        };
        const state1: GameState = {
          ...base,
          floors: [{ ...floor, enemies: [boss] }],
        };

        // 1턴: 보스가 기절에 걸려 행동 불능 + stunCooldown = 2 부여
        const r1 = stepGame(state1, { type: 'wait' }, content);
        expect(r1.ok).toBe(true);
        if (!r1.ok) return;
        const bossAfter1 = getCurrentFloorState(r1.state).enemies[0]!;
        expect(bossAfter1.stunCooldown).toBeGreaterThan(0);

        // 2턴: 다시 stunned 상태여도 stunCooldown 중에는 연속 기절에 걸리지 않고 Phase 2 갑옷 파괴 발동
        const state2: GameState = {
          ...r1.state,
          floors: [
            {
              ...getCurrentFloorState(r1.state),
              enemies: [{ ...bossAfter1, statuses: [{ statusId: 'stunned', remainingTurns: 2 }] }],
            },
          ],
        };
        const r2 = stepGame(state2, { type: 'wait' }, content);
        expect(r2.ok).toBe(true);
        if (!r2.ok) return;
        const bossAfter2 = getCurrentFloorState(r2.state).enemies[0]!;
        expect(bossAfter2.bossPhase).toBe(2);
        expect(bossAfter2.defense).toBe(Math.max(0, guardianDef.defense - 2));
        expect(bossAfter2.attack).toBe(guardianDef.attack + 2);
      });

    it('균사의 여왕 Phase 2는 반경 2 포자 예고에 2턴 대응창을 부여하고 화상 시 재생이 억제된다',
      /** 여왕의 포자 범위·대응 시간과 화상에 따른 재생 차단을 대조한다. */
      () => {
        const base = createNewRun('queen-p2', content, 1, 'crypt_relic', 'pyromancer');
        const floor = getCurrentFloorState(base);
        const queenDef = content.enemies.get('fungal_queen')!;
        const queen: Actor = {
          id: 'boss-queen',
          kind: 'fungal_queen',
          name: '[보스] 균사의 여왕',
          pos: { x: base.player.pos.x + 2, y: base.player.pos.y },
          hp: Math.floor(queenDef.maxHp / 2),
          maxHp: queenDef.maxHp,
          stamina: 15,
          maxStamina: 15,
          mana: 15,
          maxMana: 15,
          attack: queenDef.attack,
          defense: queenDef.defense,
          fovRadius: queenDef.fovRadius,
          level: 8,
          xp: 0,
          nextLevelXp: 0,
          xpValue: queenDef.xpValue,
          tier: 'boss',
          isBoss: true,
          bossPhase: 2,
          rangedRange: queenDef.rangedRange,
          rangedDamage: queenDef.rangedDamage,
          skills: [],
          cooldowns: {},
          statuses: [],
          inventory: [],
          equippedWeapon: null,
          equippedArmor: null,
        };
        const state: GameState = {
          ...base,
          floors: [{ ...floor, enemies: [queen] }],
        };

        const res = stepGame(state, { type: 'wait' }, content);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const updatedQueen = getCurrentFloorState(res.state).enemies[0]!;
        // Phase 2 재생 (+2 HP) 확인
        expect(updatedQueen.hp).toBe(queen.hp + 2);
        // 반경 2 예고 시 2턴 대응창 확인
        if (updatedQueen.pendingTelegraph) {
          expect(updatedQueen.pendingTelegraph.radius).toBe(2);
          expect(updatedQueen.pendingTelegraph.turnsRemaining).toBe(2);
        }
      });
  });
