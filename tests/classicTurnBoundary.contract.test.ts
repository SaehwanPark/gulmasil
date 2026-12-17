import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { applyPlayerAction, createEnemyTurnState, createNewRun, deserializeSave, getCurrentFloorState, runSingleEnemyTurn, settleEnemyConsequences, serializeSave, stepGame } from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('클래식 플레이어 턴 경계', /** 시간과 무관한 플레이어 전이와 클래식의 턴·사건 확정 책임을 분리해 검증한다. */ () => {
  it('탈출 승리 판정은 시간 없이 반환되고 클래식에서 승리 턴을 확정한다',
    /** 승리 전이와 클래식 실행을 대조해 탈출 턴과 사건이 한 번만 반영되는지 확인한다. */
    () => {
      const initial = createNewRun('v2-victory-transition', content, 1);
      const floor = getCurrentFloorState(initial);
      const exit = floor.map.exitPos;
      if (!exit) throw new Error('탈출 계단이 필요합니다');
      const state = {
        ...initial,
        turn: 9,
        relicCollected: true,
        player: { ...initial.player, pos: exit },
        floors: [{ ...floor, enemies: [] }],
      };
      const before = structuredClone(state);
      expect(applyPlayerAction(state, { type: 'use_exit' }, content)).toEqual({ kind: 'victory' });
      expect(state).toEqual(before);
      const classic = stepGame(state, { type: 'use_exit' }, content);
      expect(classic.ok).toBe(true);
      if (!classic.ok) return;
      expect(classic.state.status).toBe('victory');
      expect(classic.state.turn).toBe(10);
      expect(classic.state.rng).toEqual(state.rng);
      expect(classic.events).toEqual([{ type: 'victory_escaped', turn: 10 }]);
      expect(classic.state.eventLog).toEqual([...state.eventLog, ...classic.events]);
    });

  it('층 이동 결과는 시간과 로그를 변경하지 않고 클래식 확정과 저장 복원은 연속된다',
    /** 층 전환 직후 저장을 왕복하고 다음 대기 결과까지 연속 실행과 비교한다. */
    () => {
      const initial = createNewRun('v2-floor-transition', content, 3);
      const source = getCurrentFloorState(initial);
      const destination = initial.floors[1];
      if (!source.map.stairsDownPos || !destination) throw new Error('두 층과 계단이 필요합니다');
      const state = {
        ...initial,
        turn: 7,
        player: {
          ...initial.player,
          pos: source.map.stairsDownPos,
          statuses: [{ statusId: 'burning', remainingTurns: 2 }],
        },
      };
      const before = structuredClone(state);
      const applied = applyPlayerAction(state, { type: 'descend' }, content);
      expect('kind' in applied && applied.kind === 'floor_transition').toBe(true);
      if (!('kind' in applied) || applied.kind !== 'floor_transition') return;
      expect(applied.changes.currentFloor).toBe(2);
      expect(applied.changes.player.pos).toEqual(destination.map.stairsUpPos ?? destination.map.startPos);
      expect(applied.changes.player.statuses).toEqual(state.player.statuses);
      expect(applied.events.map(
        /** 층 전환 시 발생한 사건의 종류와 순서만 비교한다. */
        (event) => event.type)).toEqual(['floor_changed']);
      expect(state).toEqual(before);

      const classic = stepGame(state, { type: 'descend' }, content);
      expect(classic.ok).toBe(true);
      if (!classic.ok) return;
      expect(classic.state.turn).toBe(8);
      expect(classic.state.rng).toEqual(state.rng);
      expect(classic.state.player).toEqual(applied.changes.player);
      expect(classic.state.visible).toEqual(applied.changes.visible);
      expect(classic.state.floors).toEqual(applied.changes.floors);
      expect(classic.state.eventLog).toEqual([...state.eventLog, ...applied.events]);
      const loaded = deserializeSave(serializeSave(classic.state));
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(stepGame(loaded.state, { type: 'wait' }, content))
        .toEqual(stepGame(classic.state, { type: 'wait' }, content));
    });

  it('적 결과 정리는 처치된 적 제거 뒤 보상과 인장을 순서대로 제공한다',
    /** 처치 정리에서 적 제거·보상·인장의 순서와 원본 상태 보존을 검사한다. */
    () => {
      const state = createNewRun('v2-settle-reward', content, 1);
      const floor = getCurrentFloorState(state);
      const template = floor.enemies[0];
      if (!template) throw new Error('기준 시드에 적이 필요합니다');
      const before = structuredClone(state);
      const phase = {
        ...createEnemyTurnState(state),
        enemies: [{ ...template, id: 'guard', hp: 0 }],
        defeatedBossIds: ['guard'],
        pendingRewards: {
          current: undefined,
          queued: [{
            reward: { bossId: 'guard', bossName: '관문 수호자', choices: [] },
            requiredEnemyIds: ['guard'],
          }],
        },
      };
      const settlementState = {
        ...state,
        collectedSeals: [],
        floors: [{ ...floor, gateBossId: 'guard', grantsSealId: 'first-seal' }],
      };
      const result = settleEnemyConsequences(settlementState, phase);
      expect(getCurrentFloorState(result.state).enemies).toEqual([]);
      expect(result.state.pendingBossReward?.bossId).toBe('guard');
      expect(result.state.pendingMajorRewards).toBeUndefined();
      expect(result.state.collectedSeals).toEqual(['first-seal']);
      expect(result.state.rng).toEqual(state.rng);
      expect(result.state.eventLog).toEqual(state.eventLog);
      expect(result.events.map(/** 보상과 인장이 추가되는 순서를 사건 종류로 드러낸다. */ (event) => event.type)).toEqual([
        'boss_reward_offered', 'relic_collected',
      ]);
      expect(phase.enemies[0]?.hp).toBe(0);
      expect(phase.pendingRewards.queued).toHaveLength(1);
      expect(state).toEqual(before);
    });

  it('행동 전이는 명중을 적용하지만 턴 틱과 적 행동은 실행하지 않는다',
    /** 공격 명중 직후의 상태에 턴 경과나 적 행동이 앞서 반영되지 않는지 본다. */
    () => {
      const initial = createNewRun('v2-player-action', content, 1);
      const floor = getCurrentFloorState(initial);
      const template = floor.enemies[0];
      if (!template) throw new Error('기준 시드에 적이 필요합니다');
      const tiles = floor.map.tiles.map(/** 공격 위치를 고정하기 위해 원본과 공유하지 않는 지형 행을 만든다. */ (row) => [...row]);
      const row = tiles[5];
      if (!row) throw new Error('열린 조우 공간이 필요합니다');
      for (let x = 4; x <= 6; x += 1) row[x] = 'floor';
      const state = {
        ...initial,
        player: {
          ...initial.player,
          pos: { x: 5, y: 5 },
          statuses: [{ statusId: 'burning', remainingTurns: 2 }],
        },
        floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [
          { ...template, id: 'target', pos: { x: 6, y: 5 }, hp: 100, maxHp: 100 },
          { ...template, id: 'other', pos: { x: 4, y: 5 }, hp: 100, maxHp: 100 },
        ] }],
      };
      const before = structuredClone(state);
      const result = applyPlayerAction(state, { type: 'move', dir: 'e' }, content);
      expect('kind' in result && result.kind === 'turn').toBe(true);
      if (!('kind' in result) || result.kind !== 'turn') return;
      expect(result.player.hp).toBe(state.player.hp);
      expect(result.player.statuses).toEqual(state.player.statuses);
      expect(result.floor.enemies[0]?.hp).toBeLessThan(100);
      expect(result.floor.enemies[1]).toEqual(state.floors[0]?.enemies[1]);
      expect(result.events.map(/** 플레이어 공격에서만 발생해야 하는 사건을 구분한다. */ (event) => event.type)).toEqual(['attacked']);
      expect(state).toEqual(before);
    });

  it('거부와 무턴 규칙 변경은 완료 결과로 반환한다',
    /** 무효 명령과 무료 규칙 변경이 모두 턴 진행을 요구하지 않는지 검사한다. */
    () => {
      const state = createNewRun('v2-player-rejection', content, 1);
      const rejection = applyPlayerAction(state, { type: 'use_exit' }, content);
      expect(rejection).toEqual(stepGame(state, { type: 'use_exit' }, content));
      expect(rejection).toMatchObject({ ok: false, reason: 'not_on_exit' });
      const change = applyPlayerAction(state, { type: 'set_rules', unlimitedInventory: true }, content);
      expect(change).toMatchObject({ ok: true, state: { turn: 0, unlimitedInventory: true }, events: [] });
      expect(state.turn).toBe(0);
    });

  it('대기 뒤 상태 피해와 만료를 처리하고 자원과 쿨다운을 갱신한다',
    /** 대기 한 번으로 상태 만료·지속 피해·자원·재사용 대기가 함께 진행되는지 확인한다. */
    () => {
      const initial = createNewRun('v2-classic-tick', content, 1);
      const floor = getCurrentFloorState(initial);
      const state = {
        ...initial,
        player: {
          ...initial.player,
          stamina: 0,
          mana: 0,
          cooldowns: { skill: 2 },
          statuses: [{ statusId: 'burning', remainingTurns: 1 }],
        },
        floors: [{ ...floor, enemies: [] }],
      };
      const result = stepGame(state, { type: 'wait' }, content);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.turn).toBe(1);
      expect(result.state.player.hp).toBe(state.player.hp - 3);
      expect(result.state.player.stamina).toBe(1);
      expect(result.state.player.mana).toBe(1);
      expect(result.state.player.cooldowns).toEqual({ skill: 1 });
      expect(result.state.player.statuses).toEqual([]);
      expect(result.events.map(/** 상태 피해가 만료보다 먼저 기록되는지 확인한다. */ (event) => event.type)).toEqual([
        'waited', 'status_ticked', 'status_expired',
      ]);
    });

  it('적은 ID 순서로 재생 후 상태 피해를 받고 기절하면 행동하지 않는다',
    /** 역순으로 놓은 두 적의 단독 처리와 전체 턴을 대조해 ID 정렬과 기절을 검사한다. */
    () => {
      const initial = createNewRun('v2-enemy-tick', content, 1);
      const floor = getCurrentFloorState(initial);
      const baseEnemy = floor.enemies[0];
      if (!baseEnemy) throw new Error('기준 시드에 적이 필요합니다');
      const enemy = {
        ...baseEnemy,
        hp: 5,
        maxHp: 10,
        eliteTrait: 'regenerating' as const,
        cooldowns: { skill: 2 },
        statuses: [
          { statusId: 'burning', remainingTurns: 1 },
          { statusId: 'stunned', remainingTurns: 2 },
        ],
      };
      const state = {
        ...initial,
        floors: [{ ...floor, enemies: [{ ...enemy, id: 'z' }, { ...enemy, id: 'a' }] }],
      };
      const phase = createEnemyTurnState(state);
      const single = runSingleEnemyTurn(state, phase, 0, content, 'normal');
      expect(single.state.enemies.map(/** 한 적만 처리한 뒤의 체력 변화를 읽는다. */ (actor) => actor.hp)).toEqual([3, 5]);
      expect(phase.enemies.map(/** 원래 적 턴 상태의 체력이 그대로인지 비교한다. */ (actor) => actor.hp)).toEqual([5, 5]);
      expect(single.events.filter(
        /** 단독 실행의 상태 피해 사건만 추린다. */
        (event) => event.type === 'status_ticked').map(
        /** 단독 처리에서 피해를 받은 적의 ID를 꺼낸다. */
        (event) => event.targetId))
        .toEqual(['a']);
      const result = stepGame(state, { type: 'wait' }, content);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const enemies = getCurrentFloorState(result.state).enemies;
      expect(enemies.map(
        /** 전체 턴이 끝난 적들의 순서와 체력·재사용 대기를 함께 대조한다. */
        (actor) => [actor.id, actor.hp, actor.cooldowns])).toEqual([
        ['a', 3, { skill: 1 }], ['z', 3, { skill: 1 }],
      ]);
      expect(result.events.filter(
        /** 두 적에게 발생한 상태 피해만 순서대로 남긴다. */
        (event) => event.type === 'status_ticked').map(
        /** 피해 대상 ID로 정렬된 처리 순서를 확인한다. */
        (event) => event.targetId))
        .toEqual(['a', 'z']);
      expect(result.events.filter(
        /** 행동이 기절로 취소된 사건만 모은다. */
        (event) => event.type === 'actor_stunned').map(
        /** 기절한 행위자의 순서를 상태 피해 순서와 대조한다. */
        (event) => event.actorId))
        .toEqual(['a', 'z']);
    });


  it('소환수는 소환된 턴에 행동하지 않고 다음 턴부터 행동한다',
    /** 소환 직후와 다음 대기의 사건을 나눠 새 개체가 같은 턴에 행동하는 회귀를 잡는다. */
    () => {
      const initial = createNewRun('v2-summon-boundary', content, 1);
      const floor = getCurrentFloorState(initial);
      const template = floor.enemies[0];
      if (!template) throw new Error('기준 시드에 적이 필요합니다');
      const tiles = floor.map.tiles.map(/** 소환할 이웃 칸을 조정해도 원본 지형을 보존한다. */ (row) => [...row]);
      for (let y = 3; y <= 8; y += 1) {
        for (let x = 3; x <= 8; x += 1) {
          const row = tiles[y];
          if (!row) throw new Error('열린 조우 공간이 필요합니다');
          row[x] = 'floor';
        }
      }
      const state = {
        ...initial,
        player: { ...initial.player, pos: { x: 5, y: 5 } },
        floors: [{
          ...floor,
          map: { ...floor.map, tiles },
          enemies: [{ ...template, id: 'summoner', kind: 'necromancer', pos: { x: 5, y: 7 }, fovRadius: 8, statuses: [], cooldowns: {}, summonCount: 0 }],
        }],
      };
      const first = stepGame(state, { type: 'wait' }, content);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const summoned = getCurrentFloorState(first.state).enemies.find(
        /** 새로 생성된 적을 찾아 다음 턴까지 같은 ID로 추적한다. */
        (actor) => actor.isSummoned);
      expect(summoned).toBeDefined();
      if (!summoned) return;
      expect(first.events.some(
        /** 소환된 턴에 새 개체가 공격한 흔적을 찾는다. */
        (event) => 'attackerId' in event && event.attackerId === summoned.id)).toBe(false);
      expect(first.events.some(
        /** 소환 직후 허용되지 않는 이동이 있었는지 검사한다. */
        (event) => event.type === 'moved' && event.actorId === summoned.id)).toBe(false);
      const second = stepGame(first.state, { type: 'wait' }, content);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.events.some(
        /** 다음 턴에는 그 개체가 실제로 공격하는지 검사한다. */
        (event) => event.type === 'attacked' && event.attackerId === summoned.id)).toBe(true);
    });

  it('먼저 행동한 적이 플레이어를 처치하면 뒤의 적은 행동하지 않는다',
    /** 첫 적이 플레이어를 처치한 뒤에도 다른 적이 공격하는지 사건열로 판별한다. */
    () => {
      const initial = createNewRun('v2-enemy-defeat', content, 1);
      const floor = getCurrentFloorState(initial);
      const template = floor.enemies[0];
      if (!template) throw new Error('기준 시드에 적이 필요합니다');
      const tiles = floor.map.tiles.map(/** 두 적의 공격 위치를 설정할 지형을 행별로 복사한다. */ (row) => [...row]);
      const row = tiles[5];
      if (!row) throw new Error('열린 조우 공간이 필요합니다');
      for (let x = 4; x <= 6; x += 1) row[x] = 'floor';
      const enemy = { ...template, kind: 'skeleton', attack: 100, fovRadius: 8, statuses: [], cooldowns: {} };
      const state = {
        ...initial,
        player: { ...initial.player, pos: { x: 5, y: 5 }, hp: 1 },
        floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [
          { ...enemy, id: 'z', pos: { x: 6, y: 5 } },
          { ...enemy, id: 'a', pos: { x: 4, y: 5 } },
        ] }],
      };
      const result = stepGame(state, { type: 'wait' }, content);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.status).toBe('defeat');
      expect(result.events.filter(
        /** 종료 전후의 사건 중 직접 공격만 추린다. */
        (event) => event.type === 'attacked').map(
        /** 실제 공격자 목록에 선행한 적 하나만 남는지 확인한다. */
        (event) => event.attackerId)).toEqual(['a']);
    });

});
