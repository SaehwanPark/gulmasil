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
function court(seed: string, hero = 'orc') {
  return startAdventure(createNewRun(seed, pack, undefined, scenarioId, hero), pack);
}

it('원래의 입력 기록과 새 연습의 시드를 구분하며 배치 재시도는 전투 난수를 쓰지 않는다', () => {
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
  const upper = ({ map }: FloorState) => map.tiles.flatMap((row, y) =>
    row[map.startPos.x - 12] === 'floor' && y < map.startPos.y && y > map.startPos.y - 23 ? [y - map.startPos.y] : []);
  expect(upper(field)).not.toEqual(upper(other));
  const posts = ({ map, groundItems }: FloorState) => groundItems
    .filter(g => g.item.defId === 'healing_potion')
    .map(({ pos }) => [pos.x - map.startPos.x, pos.y - map.startPos.y]);
  expect(posts(field)).not.toEqual(posts(other));
  const view = observeExperimentalClock(start, pack).observation;
  expect(view.court?.map(p => p.kind)).toEqual(['bell', 'gate', 'statue']);
  expect(view.loot.some(p => p.pos.y < field.map.startPos.y - 30)).toBe(false);
});

it('충돌·고립·선행 목표 단절·북문 우회를 거부하고 같은 실패를 네 번까지만 보고한다', () => {
  const field = getCurrentFloorState(startAdventure(createNewRun('field-1', pack, undefined, scenarioId, 'orc'), pack, 30).game);
  const opened = ringBell(field, pack);
  const gate = opened.map.exitPos, bell = field.relicPos;
  if (!gate || !bell) throw new Error('중정 목표 누락');
  const check = (f: FloorState) => validateField(f, ringBell(f, pack), [bell], gate);
  const { map } = field;
  const blocked = { ...field, map: { ...map, tiles: map.tiles.map((row, y) => row.map((t, x) =>
    Math.abs(x - bell.x) + Math.abs(y - bell.y) === 1 ? 'wall' as const : t)) } };
  expect(() => check(blocked)).toThrow('필수 동선 단절');
  expect(() => check({ ...field, relicPos: map.startPos })).toThrow('배치 충돌');
  expect(() => check(opened)).toThrow('관문 우회');
  const pit = { ...field, map: { ...map, ground: map.ground?.map((row, y) => row.map((s, x) =>
    x === map.startPos.x && y === map.startPos.y - 2 ? { ...s, level: -1.5 } : s)) } };
  expect(() => check(pit)).toThrow('고립');
  expect(generateField('bad', 'court', i => check(i ? field : pit)).reasons).toHaveLength(1);
  expect(() => generateField('bad', 'court', () => check(pit))).toThrow(/court · bad( · [^·]+고립 [^·]+){4}$/);
  expect(() => generateField('bad', 'court', () => { throw new Error('정의 누락'); })).toThrow(/^정의 누락$/);
});

it.each(['orc', 'fire_elemental', 'goblin_archer'])('%s는 서쪽 외곽 회랑을 걸어 종탑으로 돌아오고 북문을 연다', hero => {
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
  expect(opened.enemies.map(e => e.id)).toEqual(expect.arrayContaining(field.enemies.map(e => e.id)));
  expect(opened.groundItems).toEqual(expect.arrayContaining([...field.groundItems]));
  const raw = encodeAdventure(run.state);
  const restored = decodeAdventure(raw, pack);
  if (!restored) throw new Error('중정 저장 복원 실패');
  expect(getCurrentFloorState(restored.state.game)).toEqual(opened);
  expect(decodeAdventure(raw.replace(/(rows\\":\[\\")\w/, '$1!'), pack)).toBeUndefined();
});

it('같은 높이의 천장·경사·건널목은 저장과 복원 뒤에도 구분한다', () => {
  const start = court('field-0');
  const field = getCurrentFloorState(start.game);
  const flat = { level: 0, riseX: 0, riseY: 0, ceiling: null };
  const variants = [flat, { ...flat, ceiling: 4 }, { ...flat, riseY: .25 }, { ...flat, crossing: true as const }];
  const ground = field.map.ground?.map((row, y) => y === 1 ? [...variants, ...row.slice(variants.length)] : row);
  const game = { ...start.game, floors: [{ ...field, map: { ...field.map, ground } }] };
  const restored = decodeAdventure(encodeAdventure({ ...start, game }), pack);
  expect(restored?.state.game.floors[0]?.map.ground?.[1]?.slice(0, variants.length)).toEqual(variants);
});
