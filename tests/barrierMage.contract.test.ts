import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { openClockSession } from '../src/application/clockSession.ts';
import type { ExperimentalClockState } from '../src/application/experimentalClock.ts';
import { launchBolt } from '../src/application/volley.ts';
import { getCurrentFloorState } from '../src/engine/step.ts';
import { mageDoor, mageTraces } from '../tools/stroll/masters.ts';
import { advance, checkRestores, enter, pack, play, view } from './fixtures/masters.ts';

const doors = (hero = 'warrior') => enter('practice_06', hero);
const mage = (s: ExperimentalClockState) => view(s).visibleEnemies.find(e => e.form === 'mage');
const hits = (s: ExperimentalClockState) => s.publicEvents.filter(e => e.type === 'attacked' && e.targetId === 'seal_mage');

it('이전 봉인과 출구를 유지하고 전편·연습의 남쪽 법구와 보급을 함께 연다', () => {
  const previous = openClockSession({
    schema: 1, mode: 'adventure', version: '2.94.0', contentVersion: pack.version, scenarioId: 'practice_06',
    classId: 'warrior', seed: 'duel-1', inputs: mageDoor, timeMs: 6300,
  }, pack, false);
  if (!previous) throw new Error('이전 원정 누락');
  const old = getCurrentFloorState(previous.state.game);
  const practice = getCurrentFloorState(doors().game);
  expect(previous.state.rules).toBe(53);
  expect(mage(previous.state)).toBeUndefined();
  expect(view(previous.state).position.y).toBeLessThan(48.5);
  expect(practice.relicPos).toEqual(old.relicPos);
  expect(practice.map.exitPos).toEqual(old.map.exitPos);
  expect(enter('hell_stroll').game.floors[5]?.map.tiles).toEqual(practice.map.tiles);
});

it('정지·후퇴·엄폐와 접근은 같은 조준에서 네 탄의 피해와 탈진 중의 유효타 수가 갈린다', () => {
  const traces = mageTraces('warrior');
  const start = doors();
  const [still, retreat, cover, close] = [traces.still, traces.retreat, traces.cover, traces.close].map(seq => play(start, ...seq));
  if (!still || !retreat || !cover || !close) throw new Error('비교 누락');
  expect([still, retreat, cover, close].map(s => [view(s).player.hp, hits(s).length]))
    .toEqual([[2, 0], [30, 0], [30, 1], [30, 3]]);
  expect(retreat.lastMeleeOutcome?.outcome).toBe('blocked');
  expect(mage(close)).toBeUndefined();
  expect(still.publicEvents.filter(e => e.type === 'attacked' && e.attackerId === 'seal_mage')).toHaveLength(4);
  expect(mage(advance(cover, 12600))?.barrier?.remaining).toBe(4);
});

it.each(['ranger', 'pyromancer'] as const)('%s는 장벽에 한 발이 막힌 뒤 여섯 칸 밖에서 기본 공격으로 마무리한다', hero => {
  const traces = mageTraces(hero);
  if (!('range' in traces)) throw new Error('원거리 재현 누락');
  const end = play(doors(hero), ...traces.range);
  expect(end.publicEvents.filter(e => e.type === 'barrier_blocked')).toHaveLength(1);
  expect(end.publicEvents).toContainEqual(expect.objectContaining({ type: 'actor_died', actorId: 'seal_mage', byActorId: 'player' }));
  expect(view(end).player.pos).toEqual({ x: 39, y: 52 });
});

it('불씨가 닿는 순간 판정하고 같은 시각이면 플레이어의 예약을 먼저 푼다', () => {
  const traces = mageTraces('pyromancer');
  if (!('range' in traces)) throw new Error('원거리 재현 누락');
  const inputs = traces.range.filter(c => c.command !== 'primary' || c.at < 6300);
  for (const [at, blocked] of [[5999, false], [6000, false], [6001, true], [9599, true], [9600, true], [9601, false]] as const) {
    const shot = play(doors('pyromancer'), ...inputs.filter(c => c.at <= at - 300),
      { command: 'submit', at: at - 300, intent: { kind: 'aim', attack: 'skill', skillId: 'ember', yaw: Math.PI, pitch: -.035 } },
      ...inputs.filter(c => c.at > at - 300 && c.at <= at), { command: 'advance', at });
    expect(shot.lastRangedOutcome).toEqual({ outcome: blocked ? 'blocked' : 'hit', timeMs: at });
    expect(mage(shot)?.hp).toBe(blocked ? 24 : 18);
    expect(hits(shot)).toHaveLength(blocked ? 0 : 1);
  }
});

it('화염 작렬의 비용은 남고 방어 중에는 부가 화상과 기존 화상 피해도 막는다', () => {
  const inputs = mageTraces('pyromancer').close;
  const spell = { kind: 'cast', skillId: 'flame_nova', target: { x: 39, y: 58 } } as const;
  const before = play(doors('pyromancer'), ...inputs.filter(c => c.at <= 8100), { command: 'advance', at: 8100 });
  const blocked = play(before, { command: 'submit', intent: spell, at: 8100 }, { command: 'advance', at: 8400 });
  expect(mage(blocked)?.hp).toBe(24);
  expect(view(blocked).player.mana).toBe(view(before).player.mana - 6);
  expect(blocked.publicEvents.slice(before.publicEvents.length).some(e => e.type === 'status_applied')).toBe(false);
  expect(blocked.game.rng).toEqual(before.game.rng);
  const end = play(doors('pyromancer'), ...inputs.filter(c => c.at < 9900), { command: 'submit', intent: spell, at: 10900 },
    { command: 'advance', at: 13000 });
  expect(end.publicEvents.slice(-2)).toMatchObject([{ type: 'barrier_blocked', source: 'status' },
    { type: 'status_expired', statusId: 'burning' }]);
  expect(mage(end)?.hp).toBe(9);
});

it('가려진 시전자를 드러내지 않고 한 발을 고정하며 오인 사격도 장벽에서 멎는다', () => {
  const initial = play(doors(), ...mageDoor);
  const hidden = play(initial, ...mageTraces('warrior').cover.filter(c => c.at > 6300 && c.at <= 7150));
  expect(mage(hidden)).toBeUndefined();
  const lock = advance(hidden, 7300);
  expect(view(lock).barrage).not.toHaveProperty('actorId');
  expect(view(lock).bolts).toBeUndefined();
  // 기둥 모서리를 지나 다시 보인 첫 발은 중앙을 유지한다. 다음 발도 가려진 새 위치로 꺾지 않는다.
  expect(view(advance(lock, 7450)).bolts?.[0]).toMatchObject({ yaw: 0, pos: { x: 39 } });
  expect(view(advance(lock, 8550)).bolts?.[0]?.yaw).toBeCloseTo(Math.atan2(7 / 6, 6));
  const archer = getCurrentFloorState(initial.game).enemies.find(e => e.company?.rank === 'bow');
  if (!archer) throw new Error('사수 누락');
  const end = advance(launchBolt(initial, { ...archer, pos: { x: 39, y: 55 } }, Math.PI, 0), 6900);
  expect(end.publicEvents.at(-1)).toMatchObject({ type: 'barrier_blocked', source: 'enemy' });
  expect(mage(end)?.hp).toBe(24);
});

it('조준·고정·비행·탈진을 복원하고 다른 패턴과 탄 소유자는 거부한다', () => {
  const start = play(doors(), ...mageDoor);
  checkRestores(start, [6300, 6550, 7200, 9590, 9600, 10200, 12590], 12610);
  const salvo = advance(start, 7200);
  expect(decodeAdventure(encodeAdventure({ ...salvo, bolts: salvo.bolts?.map(b => ({ ...b, owner: 'other' })) }), pack)).toBeUndefined();
  const enemies = salvo.enemies.map(e => e.windup?.barrage ? { ...e, windup: { ...e.windup,
    barrage: { ...e.windup.barrage, pattern: 'series' as const } } } : e);
  expect(decodeAdventure(encodeAdventure({ ...salvo, enemies }), pack)).toBeUndefined();
});
