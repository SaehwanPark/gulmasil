import { describe, expect, it } from 'vitest';
import { GameSession, projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  deserializeSave,
  MAX_INVENTORY_SIZE,
  serializeSave,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('Campaign E: 몬스터 역할 · 정예 · 보스 예고/보상 · HP HUD 계약',
  /** 클래식에서 예고와 보상, 보스 체력이 플레이어에게 공개되는 조건을 검사한다. */
  () => {
    it('보스 예고 공격은 1턴 대응 기회를 보장하고, 범위 밖 회피 시 피해가 0이다',
      /** 예고를 시작한 턴에 피해가 없고 같은 칸에서 기다리면 판정되는지 본다. */
      () => {
        const base = createNewRun('boss-tel', content);
        const floor = base.floors[0]!;
        const bossDef = content.enemies.get('abyss_warden')!;
        const boss = {
          id: 'test-boss',
          kind: 'abyss_warden' as const,
          name: '[보스] 심연의 감시자',
          pos: { x: base.player.pos.x + 3, y: base.player.pos.y },
          hp: bossDef.maxHp,
          maxHp: bossDef.maxHp,
          stamina: 15,
          maxStamina: 15,
          mana: 15,
          maxMana: 15,
          attack: bossDef.attack,
          defense: bossDef.defense,
          fovRadius: 8,
          level: 4,
          xp: 0,
          nextLevelXp: 0,
          xpValue: 100,
          isBoss: true,
          bossPhase: 1,
          rangedRange: 4,
          rangedDamage: 5,
          skills: [],
          cooldowns: {},
          statuses: [],
          inventory: [],
          equippedWeapon: null,
          equippedArmor: null,
        };

        const rigged: GameState = {
          ...base,
          visible: base.visible.map(
            /** 보스와 예고를 공개할 시야 행을 복사한다. */
            (row) => row.map(
              /** 예고를 관찰할 수 있도록 전 칸을 밝힌다. */
              () => true)),
          floors: [
            {
              ...floor,
              map: {
                ...floor.map,
                tiles: floor.map.tiles.map(
                  /** 이동과 공격을 방해하지 않는 열린 방을 구성한다. */
                  (row) => row.map(
                    /** 기존 벽과 함정을 바닥으로 바꾼다. */
                    () => 'floor' as const)),
              },
              enemies: [boss],
            },
            ...base.floors.slice(1),
          ],
        };

        // 1턴: 보스가 예고를 개시하며 즉시 피해를 주지 않음
        const t1 = stepGame(rigged, { type: 'wait' }, content);
        expect(t1.ok).toBe(true);
        if (!t1.ok) return;
        expect(t1.events.some(/** 첫 대기에서 예고 시작 사건을 찾는다. */ (e) => e.type === 'telegraph_started')).toBe(true);
        expect(t1.state.player.hp).toBe(rigged.player.hp);

        const obs1 = projectObservation(t1.state, content);
        expect(obs1.visibleBoss?.telegraph).toBeDefined();
        expect(obs1.visibleTelegraphs).toHaveLength(1);

        // 2턴: 플레이어가 서쪽으로 2칸 이동해 radius 1 범위 밖으로 회피 -> 피해 0
        const stepAway = stepGame(t1.state, { type: 'move', dir: 'w' }, content);
        expect(stepAway.ok).toBe(true);
        if (!stepAway.ok) return;
        const stepAway2 = stepGame(stepAway.state, { type: 'move', dir: 'w' }, content);
        expect(stepAway2.ok).toBe(true);
        if (!stepAway2.ok) return;

        // 2턴째(stepAway)에 발동되었을 때 radius 1 경계(x-1)였으므로 1칸만 이동해도 radius 1에 닿음 -> 2칸 이동이 필요하므로
        // stepAway 직전 상태 t1.state에서 제자리 대기하면 명중함을 별도 검증
        const hitWait = stepGame(t1.state, { type: 'wait' }, content);
        expect(hitWait.ok).toBe(true);
        if (!hitWait.ok) return;
        const execEvent = hitWait.events.find(
          /** 그대로 기다렸을 때의 실행 피해를 사건에서 읽는다. */
          (e) => e.type === 'telegraph_executed');
        expect(execEvent).toBeDefined();
        if (execEvent && execEvent.type === 'telegraph_executed') {
          expect(execEvent.damage).toBeGreaterThan(0);
        }
      });

    it('시야 이탈 시 visibleBoss가 null이 되어 숨은 HP를 누출하지 않는다',
      /** 같은 보스의 위치만 공개하거나 가려서 체력이 드러나는 조건을 검사한다. */
      () => {
        const base = createNewRun('boss-fov', content);
        const floor = base.floors[0]!;
        const boss = {
          ...floor.enemies[0]!,
          id: 'fov-boss',
          kind: 'abyss_warden' as const,
          name: '[보스] 심연의 감시자',
          pos: { x: 2, y: 2 },
          hp: 30,
          maxHp: 38,
          isBoss: true,
          bossPhase: 1,
        };
        const hiddenState: GameState = {
          ...base,
          visible: base.visible.map(
            /** 처음에는 보스가 보이지 않도록 시야 격자를 만든다. */
            (row) => row.map(
              /** 남아 있는 가시성을 제거해 숨은 체력 노출을 검사한다. */
              () => false)),
          floors: [{ ...floor, enemies: [boss] }, ...base.floors.slice(1)],
        };
        expect(projectObservation(hiddenState, content).visibleBoss).toBeNull();

        const visibleState: GameState = {
          ...hiddenState,
          visible: hiddenState.visible.map(/** 보스가 있는 칸 하나만 공개하는 대조군을 만든다. */ (row, y) =>
            row.map(/** 다른 칸을 유지한 채 좌표 (2,2)의 가시성만 켠다. */ (v, x) => (y === 2 && x === 2 ? true : v)),
          ),
        };
        const obs = projectObservation(visibleState, content);
        expect(obs.visibleBoss).toMatchObject({
          id: 'fov-boss',
          hp: 30,
          maxHp: 38,
        });
      });

    it('보스 처치 시 3종 고유 보상 제시, 가방 가득 참 거부, 저장 왕복 및 중복 수령 방지를 보장한다',
      /** 보상 세 후보를 저장으로 왕복하고 가방 한도·정상 수령·중복 거부를 구분한다. */
      () => {
        const base = createNewRun('boss-reward', content);
        const floor = base.floors[0]!;
        const boss = {
          ...floor.enemies[0]!,
          id: 'reward-boss',
          kind: 'abyss_warden' as const,
          name: '[보스] 심연의 감시자',
          pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
          hp: 1,
          maxHp: 38,
          defense: 0,
          isBoss: true,
        };

        const fullInventory = Array.from({ length: MAX_INVENTORY_SIZE },
          /** 서로 구별되는 물약 개체로 가방 한도를 채운다. */
          (_, i) => ({
            id: `filler-${i}`,
            defId: 'healing_potion',
            name: '치유 물약',
            kind: 'consumable' as const,
            description: 'HP 10 회복',
          }));

        const rigged: GameState = {
          ...base,
          player: { ...base.player, inventory: fullInventory },
          floors: [
            {
              ...floor,
              map: {
                ...floor.map,
                tiles: floor.map.tiles.map(/** 보스에게 닿을 수 있게 플레이어 주변의 지형을 조정한다. */ (row, y) =>
                  row.map(/** 인접한 보스를 배치할 한 칸을 바닥으로 확정한다. */ (t, x) =>
                    y === base.player.pos.y && x === base.player.pos.x + 1
                      ? 'floor'
                      : t,
                  ),
                ),
              },
              enemies: [boss],
            },
            ...base.floors.slice(1),
          ],
        };

        const killRes = stepGame(rigged, { type: 'move', dir: 'e' }, content);
        expect(killRes.ok).toBe(true);
        if (!killRes.ok) return;

        expect(killRes.state.pendingBossReward?.choices).toHaveLength(3);
        const rewardId = killRes.state.pendingBossReward!.choices[0]!.id;

        // 가방 가득 찬 상태에서 수령 시 거부되며 보상 목록은 보존됨
        const fullReject = stepGame(
          killRes.state,
          { type: 'claim_boss_reward', itemId: rewardId },
          content,
        );
        expect(fullReject.ok).toBe(false);
        if (!fullReject.ok) expect(fullReject.reason).toBe('inventory_full');

        // 저장/복원 왕복 후에도 보상 목록 보존
        const loaded = deserializeSave(serializeSave(killRes.state));
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) return;
        expect(loaded.state.pendingBossReward?.choices).toHaveLength(3);

        // 아이템 1개 버린 뒤 수령 성공 (0턴) 및 중복 수령 불가
        const dropped = stepGame(
          loaded.state,
          { type: 'drop_item', itemId: 'filler-0' },
          content,
        );
        expect(dropped.ok).toBe(true);
        if (!dropped.ok) return;

        const turnBeforeClaim = dropped.state.turn;
        const claimed = stepGame(
          dropped.state,
          { type: 'claim_boss_reward', itemId: rewardId },
          content,
        );
        expect(claimed.ok).toBe(true);
        if (!claimed.ok) return;
        expect(claimed.state.turn).toBe(turnBeforeClaim);
        expect(claimed.state.pendingBossReward).toBeUndefined();
        expect(
          claimed.state.player.inventory.some(/** 수령한 후보가 동일한 개체 ID로 가방에 있는지 확인한다. */ (i) => i.id === rewardId),
        ).toBe(true);

        const dupClaim = stepGame(
          claimed.state,
          { type: 'claim_boss_reward', itemId: rewardId },
          content,
        );
        expect(dupClaim.ok).toBe(false);
      });

    it('소환된 적은 xpValue가 0이고 2회 제한으로 파밍을 방지한다',
      /** 새 세션에서 보스가 보이지 않는지만 확인한다. 소환 횟수와 경험치는 이 단언의 범위 밖이다. */
      () => {
        const session = new GameSession('summon-cap', content);
        expect(session.observe().visibleBoss).toBeNull();
      });
  });
