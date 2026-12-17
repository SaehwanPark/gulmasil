import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  buildRunRecord,
  compareRunRecords,
  createEmptyHistoryStore,
  createNewRun,
  deserializeRunHistory,
  formatDeathCause,
  getTopTenForGroup,
  HISTORY_SCHEMA_VERSION,
  serializeRunHistory,
  stepGame,
  upsertRunRecord,
  type GameState,
  type RunRecord,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

/** 실행 ID와 비교할 필드만 바꿀 수 있도록 나머지 종료 기록을 고정한다. */
function makeRecord(overrides: Partial<RunRecord> & { runId: string }): RunRecord {
  return {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    rankingGroup: 'crypt_relic:normal',
    scenarioId: 'crypt_relic',
    scenarioName: '잊힌 납골당의 유물',
    classId: 'warrior',
    className: '전사',
    level: 1,
    maxFloorReached: 1,
    endFloor: 1,
    totalFloors: 3,
    defeatedBossIds: [],
    turn: 20,
    outcome: 'defeat',
    seed: 'test-seed',
    contentVersion: content.version,
    engineVersion: '1.1.0',
    endedAt: '2026-12-07T00:00:00.000Z',
    finalWeapon: null,
    finalArmor: null,
    finalSkills: [],
    recentEvents: [],
    milestones: [],
    ...overrides,
  };
}

describe('Campaign A: 탐험 기록, 사망 원인 및 TOP 10 계약',
  /** 저장 이관, 공개 가능한 사망 원인과 규칙별 순위의 일관성을 검사한다. */
  () => {
    it('v1 기록은 유효한 이벤트를 복원하고 필드가 빠진 이벤트를 거부한다',
      /** 구형 기록의 정상 사건과 필수 필드를 제거한 사건을 같은 경계에 통과시킨다. */
      () => {
        const record = makeRecord({
          runId: 'stored-event',
          recentEvents: [
            { type: 'waited', actorId: 'player' },
            { type: 'attacked', attackerId: 'enemy', attackerName: '적', targetId: 'player',
              targetName: '전사', damage: 0, targetHpAfter: 12, isRanged: false },
          ],
        });
        const store = { schemaVersion: HISTORY_SCHEMA_VERSION, records: [record] };
        expect(deserializeRunHistory(serializeRunHistory(store))).toEqual({ ok: true, store });
        const invalid = { ...record, recentEvents: [{ type: 'attacked' }] };
        expect(deserializeRunHistory(JSON.stringify({ ...store, records: [invalid] })).ok).toBe(false);
      });

    it('직접 공격에 의한 사망 원인을 구조화해 기록한다',
      /** 인접한 적에게 쓰러지는 장면에서 공격자의 정보와 화면 사인을 함께 검증한다. */
      () => {
        const base = createNewRun('death-direct', content);
        const floor = base.floors[0]!;
        const enemy = {
          ...floor.enemies[0]!,
          id: 'killer-orc',
          kind: 'orc' as const,
          name: '오크 전사',
          pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
          hp: 20,
          maxHp: 20,
          attack: 25,
        };
        const rigged: GameState = {
          ...base,
          player: { ...base.player, hp: 1 },
          floors: [
            {
              ...floor,
              map: {
                ...floor.map,
                tiles: floor.map.tiles.map(/** 공격자를 놓을 행을 원본 맵과 분리해 다시 구성한다. */ (row, y) =>
                  row.map(/** 플레이어 오른쪽만 바닥으로 열어 적의 인접 공격을 보장한다. */ (t, x) =>
                    y === base.player.pos.y && x === base.player.pos.x + 1
                      ? 'floor'
                      : t,
                  ),
                ),
              },
              enemies: [enemy],
            },
            ...base.floors.slice(1),
          ],
        };

        const res = stepGame(rigged, { type: 'wait' }, content);
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        expect(res.state.status).toBe('defeat');
        expect(res.state.deathCause).toMatchObject({
          kind: 'direct_attack',
          attackerId: 'killer-orc',
          attackerName: '오크 전사',
          isRanged: false,
        });
        expect(formatDeathCause(res.state.deathCause)).toContain('오크 전사');
      });

    it('지속 상태 이상 사망 시 마지막 공격자가 아니라 최초 적용 출처를 기록한다',
      /** 지속 피해의 적용자와 마지막 공격자를 달리해 사인에 기록된 출처를 검증한다. */
      () => {
        const base = createNewRun('death-dot', content);
        const floor = base.floors[0]!;
        const rigged: GameState = {
          ...base,
          player: {
            ...base.player,
            hp: 1,
            statuses: [
              {
                statusId: 'poisoned',
                remainingTurns: 2,
                source: {
                  kind: 'actor',
                  actorId: 'archer-1',
                  actorName: '고블린 궁수',
                },
              },
            ],
          },
          floors: [{ ...floor, enemies: [] }, ...base.floors.slice(1)],
        };

        const res = stepGame(rigged, { type: 'wait' }, content);
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        expect(res.state.status).toBe('defeat');
        expect(res.state.deathCause).toMatchObject({
          kind: 'status_effect',
          statusId: 'poisoned',
          source: {
            kind: 'actor',
            actorId: 'archer-1',
            actorName: '고블린 궁수',
          },
        });
        expect(formatDeathCause(res.state.deathCause)).toContain('고블린 궁수');
      });

    it('함정 직접 사망 시 지형 원인을 기록하고, 보이지 않는 보스 HP는 누출하지 않는다',
      /** 불 함정으로 사망한 뒤 지형의 이름만 남고 시야 밖 보스 상태가 숨겨지는지 본다. */
      () => {
        const base = createNewRun('death-trap', content);
        const floor = base.floors[0]!;
        const tx = base.player.pos.x + 1;
        const ty = base.player.pos.y;
        const hiddenBoss = {
          ...floor.enemies[0]!,
          id: 'hidden-boss',
          kind: 'abyss_warden' as const,
          name: '심연의 감시자',
          pos: { x: 0, y: 0 },
          hp: 42,
          maxHp: 60,
        };
        const rigged: GameState = {
          ...base,
          player: { ...base.player, hp: 2 },
          visible: base.visible.map(
            /** 보스가 보이지 않는 장면에 맞게 모든 시야 행을 다시 만든다. */
            (row) => row.map(
              /** 검증 시작 시점의 가시성을 모두 끈다. */
              () => false)),
          floors: [
            {
              ...floor,
              map: {
                ...floor.map,
                tiles: floor.map.tiles.map(/** 함정이 들어갈 좌표를 지정해 사망 장면의 지형을 구성한다. */ (row, y) =>
                  row.map(/** 플레이어가 밟을 한 칸만 불 함정으로 바꾼다. */ (t, x) => (y === ty && x === tx ? 'fire_trap' : t)),
                ),
              },
              enemies: [hiddenBoss],
            },
            ...base.floors.slice(1),
          ],
        };

        const res = stepGame(rigged, { type: 'move', dir: 'e' }, content);
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        expect(res.state.status).toBe('defeat');
        expect(res.state.deathCause).toMatchObject({
          kind: 'terrain',
          terrain: 'fire_trap',
        });
        expect(res.state.observedBoss).toBeUndefined();
      });

    it('명시적 포기는 0턴이며 TOP 10 순위에서 제외된다',
      /** 포기 전후 턴을 대조하고 종료 기록이 순위에는 들어가지 않는지 검사한다. */
      () => {
        const session = new GameSession('abandon-seed', content);
        expect(session.observe().runSummary).toBeNull();

        const res = session.abandonRun();
        expect(res.ok).toBe(true);
        expect(res.observation.turn).toBe(0);
        expect(res.observation.status).toBe('abandoned');
        expect(res.observation.runSummary?.outcome).toBe('abandoned');

        let store = createEmptyHistoryStore();
        store = upsertRunRecord(store, res.observation.runSummary!);
        expect(getTopTenForGroup(store.records, 'crypt_relic:normal')).toHaveLength(0);
      });

    it('runId 기준 멱등 저장, 버전 불일치 오류, TOP 10 추이적 정렬을 보장한다',
      /** 중복 실행 ID와 다른 버전, 여러 비교 기준이 섞인 기록에서 저장과 순위 순서를 검증한다. */
      () => {
        const rWinFast = makeRecord({
          runId: 'win-fast',
          outcome: 'victory',
          maxFloorReached: 3,
          defeatedBossIds: ['boss-1'],
          turn: 45,
        });
        const rWinSlow = makeRecord({
          runId: 'win-slow',
          outcome: 'victory',
          maxFloorReached: 3,
          defeatedBossIds: ['boss-1'],
          turn: 80,
        });
        const rDeadBossLow = makeRecord({
          runId: 'dead-boss-low',
          outcome: 'defeat',
          maxFloorReached: 3,
          observedBoss: { id: 'boss-1', name: '감시자', hp: 10, maxHp: 50 },
          turn: 90,
        });
        const rDeadNoBoss = makeRecord({
          runId: 'dead-no-boss',
          outcome: 'defeat',
          maxFloorReached: 3,
          turn: 30,
        });
        const rDeadFloor2 = makeRecord({
          runId: 'dead-f2',
          outcome: 'defeat',
          maxFloorReached: 2,
          turn: 15,
        });

        let store = createEmptyHistoryStore();
        for (const r of [rDeadFloor2, rDeadNoBoss, rWinSlow, rDeadBossLow, rWinFast]) {
          store = upsertRunRecord(store, r);
          store = upsertRunRecord(store, r); // 중복 삽입 시도
        }
        expect(store.records).toHaveLength(5);

        const top = getTopTenForGroup(store.records, 'crypt_relic:normal');
        expect(top.map(/** 정렬 결과의 실행 ID만 꺼내 순서와 중복을 확인한다. */ (r) => r.runId)).toEqual([
          'win-fast',
          'win-slow',
          'dead-boss-low',
          'dead-no-boss',
          'dead-f2',
        ]);

        // 추이성 검증: 모든 (a, b, c) 쌍에 대해 a < b && b < c => a < c
        for (const a of top) {
          for (const b of top) {
            for (const c of top) {
              if (
                compareRunRecords(a, b) < 0 &&
                compareRunRecords(b, c) < 0
              ) {
                expect(compareRunRecords(a, c)).toBeLessThan(0);
              }
            }
          }
        }

        // 직렬화/역직렬화 및 버전 불일치 오류
        const raw = serializeRunHistory(store);
        const loaded = deserializeRunHistory(raw);
        expect(loaded.ok).toBe(true);

        const badVersion = deserializeRunHistory(
          JSON.stringify({ schemaVersion: 999, records: [] }),
        );
        expect(badVersion.ok).toBe(false);
      });

    it('진행 중 상태에서는 buildRunRecord가 null을 반환한다',
      /** 아직 진행 중인 상태로 종료 기록이 만들어지지 않는지 확인한다. */
      () => {
        const state = createNewRun('in-progress', content);
        expect(buildRunRecord(state, content)).toBeNull();
      });
  });
