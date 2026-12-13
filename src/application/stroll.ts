import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { awardXp, getCurrentFloorState } from '../engine/step.ts';
import type { FloorState, GameEvent, GameState, TileKind } from '../engine/types.ts';
import { buildHall, openHall } from './depths.ts';
import { enterCourt } from './court.ts';
import { enterStreet } from './streets.ts';

const stages = [
  { course: 'bridge', name: '부서진 성문', goal: '도개교 손잡이' },
  { course: 'court', name: '종탑의 중정', goal: '종탑의 종' },
  { course: 'market', name: '잿빛 시장', goal: '상단의 인장' },
] as const;

const depths = [
  stages[0], stages[1], { course: 'prison', name: '세 갈래 감옥', goal: '감방 빗장 두 곳' }, stages[2],
  { course: 'mine', name: '불안정한 광산', goal: '운반로 개방' },
  { course: 'doors', name: '일곱 개의 문', goal: '중앙 봉인' },
] as const;

function route(id: string) {
  return id === 'stroll_depths' ? depths : stages;
}

export function isRoute(id: string) {
  return id === 'stroll_depths' || id === 'stroll_route';
}

export function activeCourse(scenario: ScenarioDefinition | undefined, depth: number) {
  return scenario && isRoute(scenario.id) ? route(scenario.id)[depth - 1]?.course : scenario?.adventureCourse;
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
  const floors = route(game.scenarioId).map(({ course, name }, index) => {
    const floor = course === 'bridge' ? getCurrentFloorState(first)
      : course === 'court' ? getCurrentFloorState(enterCourt(game, pack, true))
      : course === 'market' ? getCurrentFloorState(enterStreet(game, pack, true))
      : buildHall(getCurrentFloorState(game), pack, course);
    return { ...floor, depth: index + 1, zoneName: name, explored: index ? floor.explored.map(row => row.map(() => false)) : floor.explored };
  });
  return { ...first, floors };
}

/** 조사 완료 수를 바탕으로 미해결 장치를 닫고 목표 달성을 한 번만 확정한다. */
export function hallTransition(floor: FloorState, course: ReturnType<typeof activeCourse>, events: readonly GameEvent[]) {
  if (course === 'doors' && events.some(e => e.type === 'relic_collected')) return openHall(floor, false);
  if (course !== 'mine' && course !== 'prison') return;
  const use = events.find(e => e.type === 'encounter_resolved');
  if (!use || course === 'prison' && floor.encounters.filter(e => e.resolved).length < 2) return;
  return openHall({ ...floor, encounters: floor.encounters.filter(e => e.resolved) }, use.choiceId === 'mine_crystal');
}

/** 첫 전환의 경험치만으로 한 번 성장한다. 선택은 기존 기술 관리로 미룰 수 있다. */
export function arriveRoute(game: GameState, pack: ContentPack, events: GameEvent[]) {
  const stage = route(game.scenarioId)[game.currentFloor - 1];
  if (!stage) throw new Error('검증 원정의 전장 번호 오류 ' + game.currentFloor);
  const player = game.currentFloor === 2
    ? awardXp(game.player, game.player.nextLevelXp - game.player.xp, events, pack, game.classId) : game.player;
  return { ...game, player, relicCollected: false, relicName: stage.goal };
}
