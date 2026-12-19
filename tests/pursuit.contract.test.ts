import { currentClockRules } from '../src/application/clockRules.ts';
import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import {
  advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, setExperimentalPaused,
  steer, type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const content = getNodeContentPack();
const game = createNewRun('sight', content, undefined, 'deep_gauntlet', 'warrior');
const player = { x: 5, y: 4 };

/**
 * 추격을 검사할 절대 시각까지 진행한다.
 * @throws 시계가 거부한 경우 사유를 알린다.
 */
function advance(state: ExperimentalClockState, ms: number) {
  const result = advanceExperimentalClock(state, ms, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 현재 층에서 추격 중인 첫 적의 위치를 읽는다. */
function position(state: ExperimentalClockState) {
  return getCurrentFloorState(state.game).enemies[0]?.pos;
}

it.each([
  { x: 1, y: 1, wall: undefined, reason: '반경 4 밖의 대각선' },
  { x: 1, y: 4, wall: { x: 3, y: 4 }, reason: '정면의 벽' },
  { x: 2, y: 2, wall: { x: 3, y: 2 }, reason: '벽 모서리' },
])('$reason 너머에 있는 플레이어를 발견하지 않는다',
  /** 시야 반경·벽·모서리로 가려진 플레이어를 향해 적이 접근하거나 피해를 주지 않아야 한다. */
  ({ x, y, wall }) => {
    const enemy = { ...makeEnemy('watcher', x, y), fovRadius: 4 };
    const start = createExperimentalClock(makeOpenArena(game, player, [enemy], wall));
    const end = advance(start, 4400);
    expect(position(end)).toEqual(enemy.pos);
    expect(end.game.player.hp).toBe(game.player.hp);
  });

it('칸이 그대로여도 적 시야 반경을 넘어가면 공격 준비를 시작하지 않는다',
  /** 같은 칸 안에서 시야 반경을 벗어난 경우를 규칙 6의 공격 준비와 비교한다. */
  () => {
    const archer = { ...makeEnemy('watcher', 1, 4), fovRadius: 4, rangedRange: 6 };
    const initial = createExperimentalClock(makeOpenArena(game, player, [archer]));
    const outside = steer(advance(steer(initial, Math.PI / 2), 30), null);
    /** 600ms에 관찰되는 사수의 공격 예고를 읽는다. */
    const warning = (state: ExperimentalClockState) =>
      observeExperimentalClock(advance(state, 600), content).observation.visibleEnemies[0]?.warning;
    expect(warning(initial)).toMatchObject({ ranged: true });
    expect(warning(outside)).toBeUndefined();
    expect(warning({ ...outside, rules: 6 })).toMatchObject({ ranged: true });
  });

it.each([82, currentClockRules] as const)('규칙 %i에서 직선 추격을 끝내는 거리와 시야 조건을 구분한다',
  /** 구 규칙은 시야 반경보다 한 칸 더 멀어지면 멈춘다. 새 규칙은 식별한 표적이 보이면 추격한다. */
  rules => {
    const enemy = { ...makeEnemy('watcher', 1, 4), fovRadius: 4 };
    const start = createExperimentalClock(makeOpenArena(game, player, [enemy]), rules);
    const seen = advance(start, 800);
    expect(position(seen)).not.toEqual(enemy.pos);
    const escaped = advance(steer(seen, Math.PI / 2), 4400);
    expect(position(escaped)).toEqual(rules === 82 ? position(seen) : { x: 8, y: 3 });
    expect(escaped.game.player.hp).toBe(game.player.hp);
  });

it('규칙 82에서 시야를 잃고 2400ms까지 마지막 목격 지점을 찾으며 복원 후에도 같은 시각에 멈춘다',
  /** 목격 위치 수색의 만료 시각과 정지 복원·잘못된 기억 거부를 확인한다. */
  () => {
    const arena = makeOpenArena(game, { x: 7, y: 1 }, [makeEnemy('watcher', 1, 1)], { x: 6, y: 2 });
    const start = createExperimentalClock({ ...arena, floors: [...arena.floors, ...game.floors.slice(1)] }, 82);
    const seen = advance(start, 800);
    const hidden = steer(advance(steer(seen, Math.PI), 1400), null);
    const raw = encodeAdventure(hidden);
    expect(decodeAdventure(encodeAdventure({ ...hidden, rules: 6 }, 0, 0), content)).toBeUndefined();
    const future = { ...hidden, enemies: hidden.enemies.map(
      /** 현재보다 1ms 미래의 목격을 넣어 유효하지 않은 저장을 만든다. */
      entry => ({
        ...entry, sighting: { at: hidden.timeMs + 1, pos: player },
      })) };
    expect(decodeAdventure(encodeAdventure(future, 0, 0), content)).toBeUndefined();
    const restored = decodeAdventure(raw, content);
    if (!restored) throw new Error('추격 중 저장 복원 실패');
    expect(advance(restored.state, 10000)).toEqual(restored.state);
    const searching = advance(setExperimentalPaused(restored.state, false), 2600);
    expect(position(searching)).toEqual({ x: 5, y: 1 });
    const stopped = advance(searching, 4400);
    expect(position(stopped)).toEqual(position(searching));
    expect(stopped).toEqual(advance(hidden, 4400));
    const exposed = advance(steer(stopped, 0), 5000);
    expect(position(exposed)).not.toEqual(position(stopped));
  });
