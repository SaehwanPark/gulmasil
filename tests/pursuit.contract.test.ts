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

function advance(state: ExperimentalClockState, ms: number) {
  const result = advanceExperimentalClock(state, ms, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function position(state: ExperimentalClockState) {
  return getCurrentFloorState(state.game).enemies[0]?.pos;
}

it.each([
  { x: 1, y: 1, wall: undefined, reason: '반경 4 밖의 대각선' },
  { x: 1, y: 4, wall: { x: 3, y: 4 }, reason: '정면의 벽' },
  { x: 2, y: 2, wall: { x: 3, y: 2 }, reason: '벽 모서리' },
])('$reason 너머에 있는 플레이어를 발견하지 않는다', ({ x, y, wall }) => {
  const enemy = { ...makeEnemy('watcher', x, y), fovRadius: 4 };
  const start = createExperimentalClock(makeOpenArena(game, player, [enemy], wall));
  const end = advance(start, 4400);
  expect(position(end)).toEqual(enemy.pos);
  expect(end.game.player.hp).toBe(game.player.hp);
});

it('칸이 그대로여도 적 시야 반경을 넘어가면 공격 준비를 시작하지 않는다', () => {
  const archer = { ...makeEnemy('watcher', 1, 4), fovRadius: 4, rangedRange: 6 };
  const initial = createExperimentalClock(makeOpenArena(game, player, [archer]));
  const outside = steer(advance(steer(initial, Math.PI / 2), 30), null);
  const warning = (state: ExperimentalClockState) =>
    observeExperimentalClock(advance(state, 600), content).observation.visibleEnemies[0]?.warning;
  expect(warning(initial)).toMatchObject({ ranged: true });
  expect(warning(outside)).toBeUndefined();
  expect(warning({ ...outside, rules: 6 })).toMatchObject({ ranged: true });
});

it('거리가 시야 반경보다 한 칸 넘게 벌어지면 기억 시간이 남아도 추격을 끝낸다', () => {
  const enemy = { ...makeEnemy('watcher', 1, 4), fovRadius: 4 };
  const start = createExperimentalClock(makeOpenArena(game, player, [enemy]));
  const seen = advance(start, 800);
  expect(position(seen)).not.toEqual(enemy.pos);
  const escaped = advance(steer(seen, Math.PI / 2), 4400);
  expect(position(escaped)).toEqual(position(seen));
  expect(escaped.game.player.hp).toBe(game.player.hp);
});

it('시야를 잃고 2400ms까지 마지막 목격 지점을 찾으며 복원 후에도 같은 시각에 멈춘다', () => {
  const arena = makeOpenArena(game, { x: 7, y: 1 }, [makeEnemy('watcher', 1, 1)], { x: 6, y: 2 });
  const start = createExperimentalClock({ ...arena, floors: [...arena.floors, ...game.floors.slice(1)] });
  const seen = advance(start, 800);
  const hidden = steer(advance(steer(seen, Math.PI), 1400), null);
  const raw = encodeAdventure(hidden, 0, 0);
  expect(decodeAdventure(encodeAdventure({ ...hidden, rules: 6 }, 0, 0), content)).toBeUndefined();
  const future = { ...hidden, enemies: hidden.enemies.map(entry => ({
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
