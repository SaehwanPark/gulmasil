import { placePatrol, patrolAt } from './mixedFields.ts';
import { transformEnemy } from './encounterForms.ts';
import { clearPath } from './direct.ts';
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

/** 연습은 지정한 한 전장만, 전편과 과거 경로는 해당 순서의 전장 목록을 쓴다. */
function route(id: string) {
  const practice = practiceStage(id);
  if (practice) return [practice];
  if (id === 'hell_stroll') return full;
  return id === 'stroll_depths' ? depths : stages;
}

/** 단독 진단 장면과 구분해 전장 순서로 진행하는 시나리오를 판별한다. */
export function isRoute(id: string) {
  return Boolean(practiceStage(id)) || id === 'hell_stroll' || id === 'stroll_depths' || id === 'stroll_route';
}

/** 규칙 23부터 전편과 해당 연습 전장에만 부대 규칙을 적용한다. */
export function fieldCompanies(id: string, rules: number) {
  return rules >= 23 && (id === 'hell_stroll' || Boolean(practiceStage(id)));
}

/** 1부터 세는 진행 층으로 현재 전장을 찾고 단독 시나리오는 자체 설정을 쓴다. */
export function activeCourse(scenario: ScenarioDefinition | undefined, depth: number) {
  return scenario && isRoute(scenario.id) ? route(scenario.id)[depth - 1]?.course : scenario?.adventureCourse;
}

/** 전장 목표가 충족된 문만 단방향 계단으로 사용한다. */
export function onward(floor: FloorState): FloorState {
  const pos = floor.map.exitPos;
  if (!pos) throw new Error('전장 출구 누락 ' + floor.depth);
  const tiles = floor.map.tiles.map(
    /** 다음 전장으로 이어질 지도를 원본과 분리한다. */
    row => row.map(/** 탈출 계단만 아래층 계단으로 바꾼다. */ (tile): TileKind => tile === 'stairs_exit' ? 'stairs_down' : tile));
  return { ...floor, map: { ...floor.map, tiles, exitPos: undefined, stairsDownPos: pos } };
}

/** 기존 보병 한 자리를 주 진입로 옆으로 옮긴다. 보관소와 수호자, 부대 지휘관은 건드리지 않는다. */
function flightPost(floor: FloorState, course: string, pack: ContentPack) {
  const def = [...pack.enemies.values()].find(e => e.wingCourse === course);
  if (!def) return floor;
  const { map, enemies } = floor;
  const start = map.startPos;
  const distance = (e: typeof enemies[number]) => Math.hypot(e.pos.x - start.x, e.pos.y - start.y);
  const post = enemies.filter(e => e.company?.rank === 'soldier' && !e.stature && !e.isBoss)
    .sort((a, b) => distance(a) - distance(b))[0];
  if (!post) return floor;
  const spots = [4, 5, 3, 6].flatMap(d => [-1, 1, 0, -2, 2].map(dx => ({ x: start.x + dx, y: start.y - d })));
  const pos = spots.find(p => map.tiles[p.y]?.[p.x] === 'floor' && clearPath(map.tiles, start, p) &&
    ![...enemies, ...floor.groundItems, ...floor.encounters].some(e => e.pos.x === p.x && e.pos.y === p.y));
  const flyer = transformEnemy({ ...post, company: undefined }, def, pos ?? post.pos);
  return { ...floor, enemies: enemies.map(e => e === post ? flyer : e) };
}

/**
 * 규칙에 맞춰 전장을 순서대로 만들고 첫 입구에 플레이어와 시야를 둔다.
 * @throws 경로가 비었거나 전장 생성에 실패한 경우.
 */
export function startRoute(game: GameState, pack: ContentPack, rules: ClockRules): GameState {
  const formations = rules >= 26 && fieldCompanies(game.scenarioId, rules);
  const first = enterStreet(game, pack, false);
  const floors = route(game.scenarioId).map(
    /** 해당 버전의 지형과 수비대·확장 조건을 적용하고 진행 순서로 층 번호를 매긴다. */
    ({ course, name }, index) => {
      const floor = course === 'bridge' ? getCurrentFloorState(first)
        : course === 'court' ? getCurrentFloorState(enterCourt(game, pack, true, rules >= 22, fieldCompanies(game.scenarioId, rules) ? rules : 0))
        : course === 'market' ? getCurrentFloorState(enterStreet(game, pack, true, formations))
        : course === 'prison' || course === 'mine' || course === 'doors' ? buildHall(getCurrentFloorState(game), pack, course)
        : buildFinale(getCurrentFloorState(game), pack, course, rules >= 25, formations, formations && rules >= 49);
      const defended = formations ? garrison(floor, course, pack, game.classId, rules) : floor;
      const field = formations && expanded(course, rules)
        ? expandField(defended, pack, game.seed, course, game.classId, rules).value : defended;
      const air = rules >= 41 && formations ? flightPost(field, course, pack) : field;
      const arranged = rules >= 44 && formations ? placePatrol(air, pack, patrolAt(undefined, air, course)) : air;
      return { ...arranged, depth: index + 1, zoneName: name,
        explored: index ? field.explored.map(
          /** 후속 전장은 지형을 생성해도 탐색 기록을 넘기지 않는다. */
          row => row.map(
            /** 진입하지 않은 전장의 칸은 모두 미탐색으로 둔다. */
            () => false)) : field.explored };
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
  if (course === 'doors' && events.some(/** 일곱 문의 봉인 회수 사건이 있을 때만 길을 연다. */ e => e.type === 'relic_collected')) {
    return openHall(floor, expanded(course, rules) ? 'seal' : 'gate');
  }
  if (course === 'fort' && events.some(
    /** 요새에서 장치를 실제로 작동한 단계인지 확인한다. */
    e => e.type === 'encounter_resolved') &&
    floor.encounters.every(
      /** 요새의 모든 잠금장치가 해제되어야 계단을 올린다. */
      e => e.resolved)) return raiseFort(floor, rules >= 26);
  if (course !== 'mine' && course !== 'prison') return;
  const use = events.find(/** 이번에 해결한 조우에서 광산 통로를 여는 방법을 읽는다. */ e => e.type === 'encounter_resolved');
  if (!use || course === 'prison' && floor.encounters.filter(
    /** 감옥에서 해제한 장치가 두 개에 도달했는지 센다. */
    e => e.resolved).length < 2) return;
  return openHall({ ...floor, encounters: floor.encounters.filter(
    /** 목표 확정 후에는 해결한 장치 기록만 남긴다. */
    e => e.resolved) }, use.choiceId === 'mine_crystal' ? 'crystal' : 'gate');
}

/** 초기 강점이 이어지도록 지정한 전환에서 한 레벨씩 성장한다. 선택은 기존 기술 관리로 미룰 수 있다. */
export function arriveRoute(game: GameState, pack: ContentPack, events: GameEvent[]) {
  const stage = route(game.scenarioId)[game.currentFloor - 1];
  if (!stage) throw new Error('검증 원정의 전장 번호 오류 ' + game.currentFloor);
  const player = game.currentFloor === 2 || game.scenarioId === 'hell_stroll' && [5, 7, 10].includes(game.currentFloor)
    ? awardXp(game.player, game.player.nextLevelXp - game.player.xp, events, pack, game.classId) : game.player;
  return { ...game, player, relicCollected: false, relicName: stage.goal };
}
