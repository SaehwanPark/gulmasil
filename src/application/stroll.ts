import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { awardXp, getCurrentFloorState } from '../engine/step.ts';
import type { FloorState, GameEvent, GameState, TileKind } from '../engine/types.ts';
import { enterCourt } from './court.ts';
import { enterStreet } from './streets.ts';

const stages = [
  { course: 'bridge', name: '부서진 성문', goal: '도개교 손잡이' },
  { course: 'court', name: '종탑의 중정', goal: '종탑의 종' },
  { course: 'market', name: '잿빛 시장', goal: '상단의 인장' },
] as const;

export function activeCourse(scenario: ScenarioDefinition | undefined, depth: number) {
  return scenario?.adventureCourse === 'route' ? stages[depth - 1]?.course : scenario?.adventureCourse;
}

/** 전장 목표가 충족된 문만 단방향 계단으로 사용한다. */
export function onward(floor: FloorState): FloorState {
  const pos = floor.map.exitPos;
  if (!pos) throw new Error('전장 출구 누락 ' + floor.depth);
  const tiles = floor.map.tiles.map(row => row.map((tile): TileKind => tile === 'stairs_exit' ? 'stairs_down' : tile));
  return { ...floor, map: { ...floor.map, tiles, exitPos: undefined, stairsDownPos: pos } };
}

export function startRoute(game: GameState, pack: ContentPack): GameState {
  const first = enterStreet(game, pack, false);
  const floors = stages.map(({ course, name }, index) => {
    const scene = course === 'bridge' ? first : course === 'court' ? enterCourt(game, pack, true) : enterStreet(game, pack, true);
    const floor = getCurrentFloorState(scene);
    return { ...floor, depth: index + 1, zoneName: name, explored: index ? floor.explored.map(row => row.map(() => false)) : floor.explored };
  });
  return { ...first, floors };
}

/** 첫 전환의 경험치만으로 한 번 성장한다. 선택은 기존 기술 관리로 미룰 수 있다. */
export function arriveRoute(game: GameState, pack: ContentPack, events: GameEvent[]) {
  const stage = stages[game.currentFloor - 1];
  if (!stage) throw new Error('검증 원정의 전장 번호 오류 ' + game.currentFloor);
  const player = game.currentFloor === 2
    ? awardXp(game.player, game.player.nextLevelXp - game.player.xp, events, pack, game.classId) : game.player;
  return { ...game, player, relicCollected: false, relicName: stage.goal };
}
