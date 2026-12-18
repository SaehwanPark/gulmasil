import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { ringBell } from '../src/application/court.ts';
import { observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { generateField, validateField } from '../src/application/fieldPlan.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { FloorState } from '../src/engine/types.ts';

const pack = getNodeContentPack();
const scenarioId = 'practice_02';
/** 중정 연습을 주어진 시드와 영웅의 현재 규칙으로 시작한다. */
function court(seed: string, hero = 'orc') {
  return startAdventure(createNewRun(seed, pack, undefined, scenarioId, hero), pack);
}

/** 동쪽 회랑으로 가서 방어구 한 칸 앞에서 돌아선다. 시각은 출발 후 ms다. */
const eastVault = [
  { command: 'steer', at: 0, yaw: 0 },
  { command: 'steer', at: 900, yaw: Math.PI / 2 },
  { command: 'steer', at: 7200, yaw: 0 },
  { command: 'steer', at: 7800, yaw: Math.PI / 2 },
  { command: 'look', at: 9900, yaw: -Math.PI / 2, pitch: -.11 },
  { command: 'steer', at: 9900, yaw: -Math.PI / 2 },
] as const;

it('동쪽 쌍등은 보행로 양쪽에서 같은 위치에 보이고 먼 계단에는 경비의 윤곽만 보인다', () => {
  const initial = court('field-1', 'warrior');
  const { x, y } = initial.game.player.pos;
  /** 시선이 닿는 구조물과 지도에 남는 지형을 구별한다. */
  const view = (at: number) => {
    const result = replayClock(initial, [...eastVault.filter(input => input.at <= at), { command: 'advance', at }], pack);
    if (!result.ok) throw new Error(result.reason);
    return observeExperimentalClock(result.state, pack).observation;
  };
  const entry = view(0);
  expect(entry.tiles[y - 5]?.[x + 12]).toBe('unknown');
  expect(entry.court?.some(point => point.kind === 'lamp')).toBe(false);
  const lamp = view(3600).court?.find(point => point.kind === 'lamp');
  expect(lamp).toMatchObject({ x: x + 18, y: y - 3 });
  const fork = view(11100);
  expect(fork.court?.find(point => point.kind === 'lamp')).toEqual(lamp);
  expect(fork.outlines?.some(enemy => enemy.pos.x < x + 12)).toBe(true);
  expect(fork.visibleEnemies.some(enemy => enemy.pos.x < x + 12)).toBe(false);
});

it.each([['본선', 12000, 12600, 18900], ['계단', 15300, 16200, 19200]] as const)(
  '%s으로 걸어 돌아오면 장비와 보상을 그대로 둔다', (_, south, west, last) => {
    const initial = court('field-1', 'warrior');
    const result = replayClock(initial, [...eastVault,
      { at: south, command: 'steer', yaw: Math.PI }, { at: west, command: 'steer', yaw: -Math.PI / 2 },
      { at: last, command: 'steer', yaw: Math.PI }, { at: 19800, command: 'steer', yaw: null },
    ], pack);
    if (!result.ok) throw new Error(result.reason);
    const { game } = result.state;
    expect(game.player.pos).toEqual(initial.game.player.pos);
    expect(game.player.hp).toBe(initial.game.player.hp);
    expect(game.player.equippedArmor).toEqual(initial.game.player.equippedArmor);
    expect(getCurrentFloorState(game).groundItems).toEqual(getCurrentFloorState(initial.game).groundItems);
  });

it('2.92.0 동쪽 보관소 입력은 새 계단을 통과하지 않고 원래 벽에서 멈춘다', () => {
  const previous = openClockSession({
    version: '2.92.0', contentVersion: pack.version, scenarioId, classId: 'warrior', mode: 'adventure', schema: 1,
    seed: 'field-1', inputs: [...eastVault, { command: 'advance', at: 15300 }], timeMs: 15300,
  }, pack, true);
  if (!previous) throw new Error('이전 중정 재생 실패');
  const { x, y } = getCurrentFloorState(previous.state.game).map.startPos;
  expect(previous.state.game.player.pos).toEqual({ x: x + 19, y: y - 5 });
  expect(decodeAdventure(encodeAdventure(previous.state), pack)?.state.rules).toBe(51);
});

it('원래의 입력 기록과 새 연습의 시드를 구분하며 배치 재시도는 전투 난수를 쓰지 않는다',
  /** 옛 입력은 규칙 29로 복원하고 새 배치만 시드에 따라 달라지며 전투 난수는 같아야 한다. */
  () => {
    const seed = 'field-0';
    const original = openClockSession({
      version: '2.58.0', contentVersion: pack.version, scenarioId, classId: 'orc', mode: 'adventure', schema: 1,
      seed, inputs: [{ command: 'steer', yaw: 0, at: 0 }, { command: 'advance', at: 600 }], timeMs: 600,
    }, pack, true);
    if (!original) throw new Error('이전 입력 복원 실패');
    expect(original.state.game.player.pos).toEqual({ x: 12, y: 22 });
    expect(decodeAdventure(encodeAdventure(original.state), pack)?.state.rules).toBe(29);
    const start = court(seed);
    const field = getCurrentFloorState(start.game);
    expect(field.map).toMatchObject({ width: 96, height: 100 });
    expect(start.game.rng).toEqual(original.state.game.rng);
    expect(field).toEqual(getCurrentFloorState(court(seed).game));
    const other = getCurrentFloorState(court('field-1').game);
    // 출입구의 평행 이동만으로는 통과하지 못한다.
    /** 입구 기준 서쪽 회랑의 상대 높이 목록으로 배치 차이를 비교한다. */
    const upper = ({ map }: FloorState) => map.tiles.flatMap(/** 북쪽 22칸 내에서 서쪽 열이 열린 행의 오프셋만 남긴다. */ (row, y) =>
      row[map.startPos.x - 12] === 'floor' && y < map.startPos.y && y > map.startPos.y - 23 ? [y - map.startPos.y] : []);
    expect(upper(field)).not.toEqual(upper(other));
    /** 보급품 배치를 출발점 기준의 상대 좌표로 변환한다. */
    const posts = ({ map, groundItems }: FloorState) => groundItems
      .filter(/** 위치를 비교할 치유 물약을 고른다. */ g => g.item.defId === 'healing_potion')
      .map(/** 입구의 평행 이동 효과를 뺀다. */ ({ pos }) => [pos.x - map.startPos.x, pos.y - map.startPos.y]);
    expect(posts(field)).not.toEqual(posts(other));
    const view = observeExperimentalClock(start, pack).observation;
    expect(view.court?.map(/** 종·문·석상의 관찰 순서를 기록한다. */ p => p.kind)).toEqual(['bell', 'gate', 'statue']);
    expect(view.loot.some(/** 너무 먼 북쪽 물품이 노출됐는지 검사한다. */ p => p.pos.y < field.map.startPos.y - 30)).toBe(false);
  });

it('충돌·고립·선행 목표 단절·북문 우회를 거부하고 같은 실패를 네 번까지만 보고한다',
  /** 잘못된 배치별 실패 이유와 재생성 횟수 상한을 확인한다. */
  () => {
    const field = getCurrentFloorState(startAdventure(createNewRun('field-1', pack, undefined, scenarioId, 'orc'), pack, 30).game);
    const opened = ringBell(field, pack);
    const gate = opened.map.exitPos, bell = field.relicPos;
    if (!gate || !bell) throw new Error('중정 목표 누락');
    /** 종을 울리기 전후 지도로 목표와 출구 동선을 검증한다. */
    const check = (f: FloorState) => validateField(f, ringBell(f, pack), [bell], gate);
    const { map } = field;
    const blocked = { ...field, map: { ...map, tiles: map.tiles.map(
      /** 종을 둘러싼 벽을 추가할 타일 행을 복사한다. */
      (row, y) => row.map(
        /** 종의 상하좌우 칸을 벽으로 바꾼다. */
        (t, x) =>
          Math.abs(x - bell.x) + Math.abs(y - bell.y) === 1 ? 'wall' as const : t)) } };
    expect(/** 종까지의 필수 경로가 끊긴 예를 검사한다. */ () => check(blocked)).toThrow('필수 동선 단절');
    expect(/** 유물과 시작 위치를 겹쳐 충돌을 유도한다. */ () => check({ ...field, relicPos: map.startPos })).toThrow('배치 충돌');
    expect(/** 이미 열린 지도를 시작 상태로 넘겨 우회를 재현한다. */ () => check(opened)).toThrow('관문 우회');
    const pit = { ...field, map: { ...map, ground: map.ground?.map(
      /** 고립된 칸을 포함할 지면을 행별로 구성한다. */
      (row, y) => row.map(
        /** 시작점 북쪽 두 칸 거리의 지면을 낮춘다. */
        (s, x) =>
          x === map.startPos.x && y === map.startPos.y - 2 ? { ...s, level: -1.5 } : s)) } };
    expect(/** 고립된 구덩이가 있는 지도를 검증한다. */ () => check(pit)).toThrow('고립');
    expect(generateField('bad', 'court',
      /** 첫 시도만 구덩이를 두어 한 번의 재시도로 성공하게 한다. */
      i => check(i ? field : pit)).reasons).toHaveLength(1);
    expect(
      /** 같은 배치 오류가 반복되는 생성의 종료를 확인한다. */
      () => generateField('bad', 'court',
        /** 매 시도마다 같은 구덩이를 검증한다. */
        () => check(pit))).toThrow(/court · bad( · [^·]+고립 [^·]+){4}$/);
    expect(
      /** 일반 오류를 재시도 사유로 바꾸지 않는지 본다. */
      () => generateField('bad', 'court',
        /** 배치 실패와 구별할 정의 오류를 던진다. */
        () => { throw new Error('정의 누락'); })).toThrow(/^정의 누락$/);
  });

it.each(['orc', 'fire_elemental', 'goblin_archer'])('%s는 서쪽 외곽 회랑을 걸어 종탑으로 돌아오고 북문을 연다',
  /** 외곽 경유 후 종을 울려 기존 개체 보존과 저장 복원 및 훼손 거부를 확인한다. */
  hero => {
    const start = court('field-1', hero);
    const field = getCurrentFloorState(start.game);
    const run = replayClock(start, [
      { command: 'steer', yaw: 0, at: 0 },
      { command: 'steer', yaw: -Math.PI / 2, at: 900 },
      { command: 'steer', yaw: 0, at: 6900 },
      { command: 'steer', yaw: Math.PI / 2, at: 12000 },
      { command: 'steer', yaw: null, at: 19800 },
      { command: 'submit', intent: { kind: 'pickup' }, at: 19800 },
      { command: 'advance', at: 19900 },
    ], pack);
    if (!run.ok) throw new Error(run.reason);
    const opened = getCurrentFloorState(run.state.game);
    expect(run.state.game.relicCollected).toBe(true);
    expect(opened.map.exitPos).toBeDefined();
    expect(opened.enemies.map(
      /** 문이 열린 뒤의 적 ID를 나열한다. */
      e => e.id)).toEqual(expect.arrayContaining(field.enemies.map(
      /** 초기 적 전체를 포함하는지 대조한다. */
      e => e.id)));
    expect(opened.groundItems).toEqual(expect.arrayContaining([...field.groundItems]));
    const raw = encodeAdventure(run.state);
    const restored = decodeAdventure(raw, pack);
    if (!restored) throw new Error('중정 저장 복원 실패');
    expect(getCurrentFloorState(restored.state.game)).toEqual(opened);
    expect(decodeAdventure(raw.replace(/(rows\\":\[\\")\w/, '$1!'), pack)).toBeUndefined();
  });

it('같은 높이의 천장·경사·건널목은 저장과 복원 뒤에도 구분한다',
  /** 지면 높이만 같고 속성이 다른 칸을 저장해 차이를 보존해야 한다. */
  () => {
    const start = court('field-0');
    const field = getCurrentFloorState(start.game);
    const flat = { level: 0, riseX: 0, riseY: 0, ceiling: null };
    const variants = [flat, { ...flat, ceiling: 4 }, { ...flat, riseY: .25 }, { ...flat, crossing: true as const }];
    const ground = field.map.ground?.map(
      /** 1행 앞쪽만 천장·경사·건널목 표본으로 바꾼다. */
      (row, y) => y === 1 ? [...variants, ...row.slice(variants.length)] : row);
    const game = { ...start.game, floors: [{ ...field, map: { ...field.map, ground } }] };
    const restored = decodeAdventure(encodeAdventure({ ...start, game }), pack);
    expect(restored?.state.game.floors[0]?.map.ground?.[1]?.slice(0, variants.length)).toEqual(variants);
  });
