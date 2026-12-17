import { describe, expect, it } from 'vitest';
import { GameSession, projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  directionBetween,
  DIRECTIONS,
  findPath,
  getCurrentFloorState,
  hasLineOfSight,
  offsetCoord,
  sameCoord,
  stepGame,
  type Coord,
  type GameState,
  type TileKind,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

/** 도달성 검사에만 전체 층의 지형을 사용해 플레이어부터 목표까지의 경로를 구한다. */
function findWalkablePathOnMap(state: GameState, goal: Coord): Coord[] | null {
  const floor = getCurrentFloorState(state);
  return findPath(
    state.player.pos,
    goal,
    floor.map.width,
    floor.map.height,
    /** 지도에 존재하고 벽이 아닌 칸만 통행 후보로 인정한다. */
    (c) => {
      const tile = floor.map.tiles[c.y]?.[c.x];
      return Boolean(tile && tile !== 'wall');
    },
  );
}

describe('Phase 0 엔진 및 세션 계약 (1층 모드 호환)',
  /** 단층 호환 모드에서 결정성·통행·관찰 범위와 탐험 종료 계약을 묶는다. */
  () => {
    it('동일 시드와 동일 액션 시퀀스는 완전히 동일한 상태와 이벤트를 생성한다',
      /** 같은 입력을 독립 세션에 넣어 단계별 사건과 최종 상태가 같은지 검사한다. */
      () => {
        const s1 = new GameSession('det-seed-42', content, 1);
        const s2 = new GameSession('det-seed-42', content, 1);

        const actions = [
          { type: 'wait' as const },
          { type: 'move' as const, dir: 'e' as const },
          { type: 'move' as const, dir: 's' as const },
          { type: 'wait' as const },
        ];

        for (const action of actions) {
          const r1 = s1.act(action);
          const r2 = s2.act(action);
          expect(r1.ok).toBe(r2.ok);
          expect(r1.observation).toEqual(r2.observation);
        }
        expect(s1.exportState()).toEqual(s2.exportState());
      });

    it('거부된 명령은 턴, RNG, 이후 유효한 전이 결과를 변경하지 않는다',
      /** 정상 명령 앞에 잘못된 입력을 추가해도 다음 결과와 난수가 유지되는지 비교한다. */
      () => {
        const clean = new GameSession('reject-seed', content, 1);
        const withReject = new GameSession('reject-seed', content, 1);

        const badExit = withReject.act({ type: 'use_exit' });
        expect(badExit.ok).toBe(false);
        if (!badExit.ok) {
          expect(badExit.reason).toBe('not_on_exit');
        }
        expect(withReject.observe().turn).toBe(0);
        expect(withReject.exportState().rng).toEqual(clean.exportState().rng);

        const badSchema = withReject.act({ type: 'fly_away' });
        expect(badSchema.ok).toBe(false);
        if (!badSchema.ok) {
          expect(badSchema.reason).toBe('invalid_command');
        }

        const obs = withReject.observe();
        const wallDir = DIRECTIONS.find(/** 실제로 보이는 인접 벽을 찾아 이동 거부 사례로 쓴다. */ (dir) => {
          const c = offsetCoord(obs.player.pos, dir);
          return obs.tiles[c.y]?.[c.x] === 'wall';
        });
        if (wallDir) {
          const badWall = withReject.act({ type: 'move', dir: wallDir });
          expect(badWall.ok).toBe(false);
        }

        const rClean = clean.act({ type: 'wait' });
        const rReject = withReject.act({ type: 'wait' });
        expect(rReject).toEqual(rClean);
      });

    it.each(['seed-a', 'seed-b', 'seed-c', 'abyss-0', 'abyss-99'])(
      '생성된 던전(%s)은 시작 위치에서 탈출 계단까지 항상 도달 가능하다',
      /** 생성 결과를 직접 탐색해 시드별 시작점과 출구가 이어지는지 확인한다. */
      (seed) => {
        const state = createNewRun(seed, content, 1);
        const floor = getCurrentFloorState(state);
        const path = findWalkablePathOnMap(state, floor.map.exitPos!);
        expect(path).not.toBeNull();
        expect(path!.length).toBeGreaterThan(0);
      },
    );

    it('PlayerObservation은 미탐색 타일과 시야 밖 적 정보를 누출하지 않는다',
      /** 공개 타일과 적 좌표를 실제 탐색·가시 범위에 대조한다. */
      () => {
        const state = createNewRun('fog-check', content, 1);
        const floor = getCurrentFloorState(state);
        const obs = projectObservation(state, content);

        let hasUnknown = false;
        for (let y = 0; y < obs.mapHeight; y += 1) {
          for (let x = 0; x < obs.mapWidth; x += 1) {
            if (!floor.explored[y]?.[x]) {
              expect(obs.tiles[y]?.[x]).toBe('unknown');
              hasUnknown = true;
            }
          }
        }
        expect(hasUnknown).toBe(true);

        for (const enemy of obs.visibleEnemies) {
          expect(obs.visible[enemy.pos.y]?.[enemy.pos.x]).toBe(true);
        }
      });

    it('탈출 계단까지 이동하여 승리할 수 있고, 종료 후 명령은 거부된다',
      /** 실제 이동 명령으로 출구에 도착한 뒤 승리 확정과 추가 입력 거부를 검증한다. */
      () => {
        const session = new GameSession('victory-run', content, 1);
        const initialFloor = getCurrentFloorState(session.exportState());
        const exitPos = initialFloor.map.exitPos!;

        let safety = 0;
        while (
          !sameCoord(session.observe().player.pos, exitPos) &&
          session.observe().status === 'playing' &&
          safety < 200
        ) {
          safety += 1;
          const curState = session.exportState();
          const curPath = findWalkablePathOnMap(curState, exitPos);
          expect(curPath).not.toBeNull();
          const nextStep = curPath![0]!;
          const dir = directionBetween(curState.player.pos, nextStep)!;
          const res = session.act({ type: 'move', dir });
          expect(res.ok).toBe(true);
        }

        if (session.observe().status === 'playing') {
          const exitRes = session.act({ type: 'use_exit' });
          expect(exitRes.ok).toBe(true);
          expect(exitRes.observation.status).toBe('victory');

          const afterEnd = session.act({ type: 'wait' });
          expect(afterEnd.ok).toBe(false);
          if (!afterEnd.ok) {
            expect(afterEnd.reason).toBe('game_over');
          }
        }
      });

    it('플레이어가 적에게 패배하면 defeat 상태가 된다',
      /** 적의 공격으로 체력이 소진됐을 때 상태와 사망 사건을 함께 확인한다. */
      () => {
        const base = createNewRun('defeat-test', content, 1);
        const floor = getCurrentFloorState(base);
        const enemy = floor.enemies[0]!;
        const nearDeath: GameState = {
          ...base,
          player: {
            ...base.player,
            pos: { x: enemy.pos.x - 1, y: enemy.pos.y },
            hp: 1,
          },
        };
        const res = stepGame(nearDeath, { type: 'wait' }, content);
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.state.status).toBe('defeat');
          expect(res.state.player.hp).toBe(0);
          expect(res.events.some(/** 패배가 적에게 쓰러진 사건으로 기록됐는지 검사한다. */ (e) => e.type === 'defeat_slain')).toBe(true);
        }
      });

    it('시선(hasLineOfSight)은 양방향 대칭이며 모서리 접근 시 적이 부자연스럽게 사라지지 않는다',
      /** 양쪽에서 같은 모서리를 바라보게 해 방향에 따른 시야 차이를 검사한다. */
      () => {
        const base = createNewRun('los-sym', content, 1, 'deep_campaign', 'warrior');
        const map = getCurrentFloorState(base).map;
        const p = base.player.pos;
        for (let y = 0; y < map.height; y += 1) {
          for (let x = 0; x < map.width; x += 1) {
            if (Math.hypot(x - p.x, y - p.y) > 7.5) continue;
            const t = { x, y };
            expect(hasLineOfSight(map, p, t)).toBe(hasLineOfSight(map, t, p));
          }
        }

        // 벽 모서리 (6,5) 옆에서 (5,5) <-> (7,4)가 대칭적으로 시야에 유지됨
        const tiles: TileKind[][] = Array.from({ length: 10 },
          /** 모서리 배치를 바꿔도 다른 행에 전파되지 않게 독립 행을 만든다. */
          () =>
            Array.from({ length: 10 }, /** 시야를 가릴 벽을 배치하기 전 바닥으로 채운다. */ () => 'floor'),
        );
        tiles[5]![6] = 'wall';
        const cornerMap = { width: 10, height: 10, tiles, startPos: { x: 5, y: 5 } };
        expect(hasLineOfSight(cornerMap, { x: 5, y: 5 }, { x: 8, y: 3 })).toBe(true);
        expect(hasLineOfSight(cornerMap, { x: 5, y: 5 }, { x: 7, y: 4 })).toBe(true);
        expect(hasLineOfSight(cornerMap, { x: 5, y: 5 }, { x: 6, y: 4 })).toBe(true);
      });
  });
