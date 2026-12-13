import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { awardXp, getCurrentFloorState } from '../engine/step.ts';
import type { FloorState, GameEvent, GameState, TileKind } from '../engine/types.ts';
import { buildFinale, raiseFort } from './heart.ts';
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

const full = [
  ...depths,
  { course: 'shrine', name: '가라앉는 성소', goal: '성소 수호자' },
  { course: 'gallery', name: '망령의 회랑', goal: '급강하 망령' },
  { course: 'fort', name: '뒤집힌 요새', goal: '양쪽 장치' },
  { course: 'heart', name: '심연의 심장', goal: '마력원' },
] as const;

function route(id: string) {
  if (id === 'hell_stroll') return full;
  return id === 'stroll_depths' ? depths : stages;
}

export function isRoute(id: string) {
  return id === 'hell_stroll' || id === 'stroll_depths' || id === 'stroll_route';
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
      : course === 'prison' || course === 'mine' || course === 'doors' ? buildHall(getCurrentFloorState(game), pack, course)
      : buildFinale(getCurrentFloorState(game), pack, course);
    return { ...floor, depth: index + 1, zoneName: name, explored: index ? floor.explored.map(row => row.map(() => false)) : floor.explored };
  });
  return { ...first, floors };
}

/** 조사 완료 수를 바탕으로 미해결 장치를 닫고 목표 달성을 한 번만 확정한다. */
export function hallTransition(floor: FloorState, course: ReturnType<typeof activeCourse>, events: readonly GameEvent[]) {
  if (course === 'doors' && events.some(e => e.type === 'relic_collected')) return openHall(floor, false);
  if (course === 'fort' && events.some(e => e.type === 'encounter_resolved') &&
    floor.encounters.every(e => e.resolved)) return raiseFort(floor);
  if (course !== 'mine' && course !== 'prison') return;
  const use = events.find(e => e.type === 'encounter_resolved');
  if (!use || course === 'prison' && floor.encounters.filter(e => e.resolved).length < 2) return;
  return openHall({ ...floor, encounters: floor.encounters.filter(e => e.resolved) }, use.choiceId === 'mine_crystal');
}

/** 초기 강점이 이어지도록 지정한 전환에서 한 레벨씩 성장한다. 선택은 기존 기술 관리로 미룰 수 있다. */
export function arriveRoute(game: GameState, pack: ContentPack, events: GameEvent[]) {
  const stage = route(game.scenarioId)[game.currentFloor - 1];
  if (!stage) throw new Error('검증 원정의 전장 번호 오류 ' + game.currentFloor);
  const player = game.currentFloor === 2 || game.scenarioId === 'hell_stroll' && [5, 7, 10].includes(game.currentFloor)
    ? awardXp(game.player, game.player.nextLevelXp - game.player.xp, events, pack, game.classId) : game.player;
  return { ...game, player, relicCollected: false, relicName: stage.goal };
}
