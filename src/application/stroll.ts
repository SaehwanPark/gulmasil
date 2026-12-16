import type { ClockRules } from './clockRules.ts';
import { expanded } from './fieldShape.ts';
import { expandField } from './districts.ts';
import { depths, full, practiceStage, stages } from '../content/stroll.ts';
import { computeFov } from '../engine/fov.ts';
import type { ContentPack, ScenarioDefinition } from '../content/schema.ts';
import { awardXp, getCurrentFloorState } from '../engine/step.ts';
import type { FloorState, GameEvent, GameState, TileKind } from '../engine/types.ts';
import { garrison } from './garrisons.ts';
import { buildFinale, raiseFort } from './heart.ts';
import { buildHall, openHall } from './depths.ts';
import { enterCourt } from './court.ts';
import { enterStreet } from './streets.ts';

function route(id: string) {
  const practice = practiceStage(id);
  if (practice) return [practice];
  if (id === 'hell_stroll') return full;
  return id === 'stroll_depths' ? depths : stages;
}

export function isRoute(id: string) {
  return Boolean(practiceStage(id)) || id === 'hell_stroll' || id === 'stroll_depths' || id === 'stroll_route';
}

export function fieldCompanies(id: string, rules: number) {
  return rules >= 23 && (id === 'hell_stroll' || Boolean(practiceStage(id)));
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

export function startRoute(game: GameState, pack: ContentPack, rules: ClockRules): GameState {
  const formations = rules >= 26 && fieldCompanies(game.scenarioId, rules);
  const first = enterStreet(game, pack, false);
  const floors = route(game.scenarioId).map(({ course, name }, index) => {
    const floor = course === 'bridge' ? getCurrentFloorState(first)
      : course === 'court' ? getCurrentFloorState(enterCourt(game, pack, true, rules >= 22, fieldCompanies(game.scenarioId, rules) ? rules : 0))
      : course === 'market' ? getCurrentFloorState(enterStreet(game, pack, true, formations))
      : course === 'prison' || course === 'mine' || course === 'doors' ? buildHall(getCurrentFloorState(game), pack, course)
      : buildFinale(getCurrentFloorState(game), pack, course, rules >= 25, formations);
    const defended = formations ? garrison(floor, course, pack, game.classId, rules) : floor;
    const field = formations && expanded(course, rules)
      ? expandField(defended, pack, game.seed, course, game.classId, rules).value : defended;
    return { ...field, depth: index + 1, zoneName: name,
      explored: index ? field.explored.map(row => row.map(() => false)) : field.explored };
  });
  const initial = floors[0];
  if (!initial) throw new Error('전장 누락 ' + game.scenarioId);
  const pos = initial.map.startPos;
  const visible = computeFov(initial.map, pos, game.player.fovRadius);
  return { ...first, player: { ...first.player, pos }, visible,
    floors: [{ ...initial, explored: visible }, ...floors.slice(1)] };
}

/** 조사 완료 수를 바탕으로 미해결 장치를 닫고 목표 달성을 한 번만 확정한다. */
export function hallTransition(floor: FloorState, course: ReturnType<typeof activeCourse>, events: readonly GameEvent[], rules: number) {
  if (course === 'doors' && events.some(e => e.type === 'relic_collected')) {
    return openHall(floor, expanded(course, rules) ? 'seal' : 'gate');
  }
  if (course === 'fort' && events.some(e => e.type === 'encounter_resolved') &&
    floor.encounters.every(e => e.resolved)) return raiseFort(floor, rules >= 26);
  if (course !== 'mine' && course !== 'prison') return;
  const use = events.find(e => e.type === 'encounter_resolved');
  if (!use || course === 'prison' && floor.encounters.filter(e => e.resolved).length < 2) return;
  return openHall({ ...floor, encounters: floor.encounters.filter(e => e.resolved) }, use.choiceId === 'mine_crystal' ? 'crystal' : 'gate');
}

/** 초기 강점이 이어지도록 지정한 전환에서 한 레벨씩 성장한다. 선택은 기존 기술 관리로 미룰 수 있다. */
export function arriveRoute(game: GameState, pack: ContentPack, events: GameEvent[]) {
  const stage = route(game.scenarioId)[game.currentFloor - 1];
  if (!stage) throw new Error('검증 원정의 전장 번호 오류 ' + game.currentFloor);
  const player = game.currentFloor === 2 || game.scenarioId === 'hell_stroll' && [5, 7, 10].includes(game.currentFloor)
    ? awardXp(game.player, game.player.nextLevelXp - game.player.xp, events, pack, game.classId) : game.player;
  return { ...game, player, relicCollected: false, relicName: stage.goal };
}
