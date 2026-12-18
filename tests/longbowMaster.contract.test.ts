import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import { submitClockIntent, type ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { fortDoor, longbowTraces } from '../tools/stroll/masters.ts';
import { advance, checkRestores, enter, pack, play, view } from './fixtures/masters.ts';

const fort = (hero = 'warrior') => enter('practice_09', hero);
const approach = () => play(fort(), ...fortDoor);

function archer(state: ExperimentalClockState) {
  const obs = view(state);
  return [...obs.visibleEnemies, ...(obs.outlines ?? [])].find(e => e.form === 'longbow');
}

it('규칙 54의 벽과 북쪽 두 장치를 보존하고 새 전편과 연습에서 남쪽 사격대만 연다', () => {
  const old = openClockSession({
    schema: 1, mode: 'adventure', version: '2.95.0', contentVersion: pack.version, scenarioId: 'practice_09',
    classId: 'warrior', seed: 'duel-1', inputs: fortDoor, timeMs: 5700,
  }, pack, false);
  if (!old) throw new Error('이전 요새 복원 실패');
  expect(old.state.rules).toBe(54);
  expect(view(old.state).position.y).toBeLessThan(47.5);
  expect(archer(old.state)).toBeUndefined();
  const base = getCurrentFloorState(old.state.game);
  const fresh = fort();
  const practice = getCurrentFloorState(fresh.game);
  const real = enter('hell_stroll').game.floors[8];
  expect(practice.encounters).toEqual(base.encounters);
  expect(real?.map.tiles).toEqual(practice.map.tiles);
  expect(real?.map.ground).toEqual(practice.map.ground);
  expect(real?.enemies.find(e => e.form === 'longbow')).toEqual(practice.enemies.find(e => e.form === 'longbow'));
  const waiting = advance(play(fresh, ...fortDoor.slice(0, 3)), 12000);
  expect(view(waiting).player.hp).toBe(31);
  expect(view(waiting).bow).toBeUndefined();
});

it.each(['warrior', 'ranger', 'pyromancer'] as const)('%s는 직진에서만 한 발 맞고 엄폐와 우회로 무피해 처치한다', hero => {
  const initial = fort(hero);
  const runs = longbowTraces(hero);
  const hp = view(play(initial, ...fortDoor)).player.hp;
  for (const inputs of [runs.straight, runs.cover, runs.flank, ...('range' in runs ? [runs.range] : [])]) {
    const end = play(initial, ...inputs);
    expect(end.publicEvents).toContainEqual(expect.objectContaining({ type: 'actor_died', actorId: 'fort_archer', byActorId: 'player' }));
    const arrows = end.publicEvents.filter(e => e.type === 'attacked' && e.attackerId === 'fort_archer');
    if (inputs === runs.straight) {
      expect(arrows).toHaveLength(1);
      expect(view(end).player.hp).toBeLessThan(hp);
    } else {
      expect(arrows).toHaveLength(0);
      expect(view(end).player.hp).toBe(hp);
    }
  }
});

it('먼 윤곽은 신원을 숨기고 고정 뒤 횡보 10ms 차이가 경고와 거리 감쇠 피격을 가른다', () => {
  const start = approach();
  expect(archer(start)).toMatchObject({ foot: .75 });
  expect(view(start).bow).toEqual({ stage: 'draw', direction: 4, danger: true });
  const turned = play(start, { command: 'look', at: 6100, yaw: 0, pitch: 0 });
  expect(archer(turned)).toBeUndefined();
  expect(view(turned).bow).toEqual(view(start).bow);
  expect(submitClockIntent(turned, { kind: 'field', action: { type: 'rest_turn' } }, pack))
    .toEqual({ ok: false, reason: 'cannot_rest_in_danger' });
  expect(archer(start)).not.toHaveProperty('id');
  expect(archer(start)).not.toHaveProperty('hp');
  for (const [stop, danger, hp] of [[7200, true, 21], [7210, false, 31]] as const) {
    const moved = play(start, { command: 'steer', at: 7100, yaw: Math.PI / 2 }, { command: 'steer', at: stop, yaw: null });
    expect(view(moved).bow).toEqual({ stage: 'lock', danger, direction: 4 });
    expect(view(advance(moved, 9000)).player.hp).toBe(hp);
  }
  const arrow = advance(start, 8100);
  expect(view(arrow).bow?.stage).toBe('reload');
  expect(view(arrow).bolts?.[0]).not.toHaveProperty('owner');
  expect(view(arrow).skillLock).toBe('원거리 교전 중');
  expect(view(advance(arrow, 9000)).skillLock).toBeUndefined();
  expect(advance(arrow, 8570).publicEvents.at(-1)).toMatchObject({
    type: 'attacked', attackerId: 'unknown', damage: 10, attenuated: true,
  });
});

it('감시 사이에 한 보폭만 가려져도 새 조준이 필요하고 오래 숨어도 첫 노출 때 쏘지 않는다', () => {
  const start = approach();
  const peek = play(start, { command: 'steer', at: 6500, yaw: Math.PI / 2 },
    { command: 'steer', at: 6680, yaw: -Math.PI / 2 }, { command: 'steer', at: 6860, yaw: null });
  expect(view(advance(peek, 8070)).bow?.stage).toBe('draw');
  expect(view(advance(peek, 8080)).bow?.stage).toBe('lock');
  const cover = play(start, { command: 'steer', at: 7100, yaw: Math.PI / 2 }, { command: 'steer', at: 7400, yaw: null });
  expect(archer(advance(cover, 12000))).toBeUndefined();
  const back = play(cover, { command: 'steer', at: 12000, yaw: -Math.PI / 2 }, { command: 'steer', at: 12300, yaw: null });
  expect(view(back).player.hp).toBe(31);
  expect(view(advance(back, 13690)).bow?.stage).toBe('draw');
  expect(view(advance(back, 13700)).bow?.stage).toBe('lock');
});

it('확정한 사선은 엄폐 뒤로 꺾이지 않고 기둥 앞면에서 끝난다', () => {
  const traces = longbowTraces('warrior');
  if (!('pillar' in traces)) throw new Error('기둥 입력 누락');
  const ready = play(fort(), ...traces.pillar.filter(input => input.at <= 8300));
  const before = advance(ready, 8350);
  expect(archer(before)).toBeUndefined();
  expect(view(before).bow).toBeUndefined();
  expect(view(before).bolts).toBeUndefined();
  expect(before.bolts?.[0]?.pos.y).toBeCloseTo(52.58);
  expect(advance(before, 8360).bolts).toBeUndefined();
  expect(view(advance(before, 8800)).player.hp).toBe(31);
});

it('추격자에게 첫 화살을 넘기고, 단독 전투 후에는 중앙으로 내려와 보급한다', () => {
  const traces = longbowTraces('warrior');
  if (!('intercept' in traces)) throw new Error('추격 입력 누락');
  const before = play(fort(), ...traces.intercept.filter(input => input.at <= 3300));
  const after = advance(before, 4060);
  expect(after.publicEvents.slice(before.publicEvents.length)).toMatchObject([
    { type: 'attacked', attackerId: 'unknown', targetName: '거대 까마귀', damage: 15, targetHpAfter: 0 },
    { type: 'actor_died', byActorId: 'unknown' }, { type: 'xp_gained', amount: 1 },
  ]);
  expect(view(after).player.hp).toBe(32);
  const back = play(fort(), ...traces.supplies);
  expect(back.publicEvents).toContainEqual(expect.objectContaining({ type: 'item_picked_up', itemId: 'fort_archer-supply' }));
  expect(view(back).position.y).toBeCloseTo(46, 1);
  expect(view(back).player.hp).toBe(31);
});

it('조준·고정·하강 비행·재장전을 복원하고 손상된 탄속 표식과 조준 시간은 거부한다', () => {
  const start = approach();
  checkRestores(start, [5700, 6990, 7000, 7590, 7600, 8100, 8570, 10790], 10810);
  const shot = advance(start, 8100);
  const bad = { ...shot, bolts: shot.bolts?.map(b => ({ ...b, longbow: undefined })) };
  expect(decodeAdventure(encodeAdventure(bad), pack)).toBeUndefined();
  const enemies = start.enemies.map(e => e.drawingBow ? { ...e, at: e.at + 10 } : e);
  expect(decodeAdventure(encodeAdventure({ ...start, enemies }), pack)).toBeUndefined();
});
