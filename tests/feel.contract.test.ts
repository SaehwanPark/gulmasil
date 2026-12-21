import { contact } from '../src/adventure/contact.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { walkingPose } from '../src/adventure/walk.ts';
import { bearing } from '../src/adventure/sound.ts';
import { expect, it } from 'vitest';
import { makeOpenArena } from './fixtures/openArena.ts';
import { castLight, labMix, pose, strikeAt } from '../src/adventure/feel.ts';
import { advanceExperimentalClock, createExperimentalClock, startAdventure, observeExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { EnemyDefinitionSchema, ItemDefinitionSchema } from '../src/content/schema.ts';

const pack = getNodeContentPack();

it.each([
  ['warrior', 200, 600], ['rogue', 130, 400], ['paladin', 360, 900],
] as const)('%s 장비의 준비/회복은 연출 강도와 무관하다',
  /** 장비별 실제 판정 시각과 명중 보간 위치를 연출 설정을 바꿔 대조한다. */
  (hero, windup, total) => {
    const initial = createExperimentalClock(createNewRun('crypt-370', pack, undefined, 'deep_gauntlet', hero));
    const ready = advanceExperimentalClock(initial, 2600, pack);
    if (!ready.ok) throw new Error(ready.reason);
    const before = observeExperimentalClock(ready.state, pack);
    const victim = before.meleeTargets[0];
    if (!victim) throw new Error('인접한 대상 필요');
    const attack = submitClockIntent(ready.state, { kind: 'melee', targetId: victim }, pack);
    if (!attack.ok) throw new Error(attack.reason);
    const prepared = observeExperimentalClock(attack.state, pack);
    const cue = strikeAt(before, prepared);
    expect(cue).toMatchObject({ start: 2600, impactAt: 2600 + windup, ready: 2600 + total });
    const at = 2600 + windup;
    const result = advanceExperimentalClock(attack.state, at, pack);
    if (!result.ok) throw new Error(result.reason);
    const after = observeExperimentalClock(result.state, pack);
    const hit = strikeAt(prepared, after, cue);
    if (!hit) throw new Error('공격 연출 누락');
    expect(hit.hits.map(/** 타격 연출에 포함된 적을 ID로 비교한다. */ enemy => enemy.id)).toEqual([victim]);
    // 늦게 그린 충돌도 명중 시각의 보간 위치에서 시작한다.
    const walks = new Map([[victim, { from: { x: 2, y: 3 }, to: { x: 3, y: 3 }, start: at - 300, duration: 600 }]]);
    const moving = strikeAt(prepared, { ...after, timeMs: at + 55 }, cue, walks);
    expect(moving?.hits[0]?.pos).toMatchObject({ x: 2.5, y: 3 });
    const full = { level: 1, off: [] };
    const contact = pose(hit, at, full);
    expect(pose(hit, at, { level: 1, off: ['recoil'] })).toMatchObject({ swing: contact.swing, kick: 0 });
    expect(contact.count).toBeGreaterThan(0);
    expect(pose(hit, at + 20, full).swing).toBe(contact.swing);
    expect(pose(hit, at + 20, { level: 1, off: ['stop'] }).swing).toBeLessThan(contact.swing);
    expect(pose({ ...hit, hits: [] }, at, full)).toMatchObject({ count: 0, shake: 0, flinch: 0, kick: 0 });
    const many = pose({ ...hit, hits: Array(8).fill(hit.hits[0]) }, at, { level: 2.5, off: [] });
    expect(many.count).toBeLessThanOrEqual(32);
    expect(many.shake).toBeLessThanOrEqual(0.021);
    expect(advanceExperimentalClock(attack.state, at, pack)).toEqual(result);
  });

it('콘텐츠 경계에서 잘못된 재질과 무기 시간 분류를 거부한다',
  /** 적 재질과 무기 시간 분류의 허용값을 벗어난 정의를 거부한다. */
  () => {
    expect(EnemyDefinitionSchema.safeParse({ ...pack.enemies.get('skeleton'), material: 'unknown' }).success).toBe(false);
    expect(ItemDefinitionSchema.safeParse({ ...pack.items.get('iron_mace'), meleeStyle: 'unknown' }).success).toBe(false);
  });

it.each(['inferno_blast', 'arcane_barrier'])('%s 적이 없어도 준비와 성공만 밝힌다',
  /** 적 없는 주문에서 준비와 성공을 구분하고 가짜 타격을 표시하지 않아야 한다. */
  skillId => {
    const game = createNewRun('light', pack, 1, 'crypt_relic', 'pyromancer');
    const center = { x: 5, y: 4 };
    const initial = createExperimentalClock(makeOpenArena({
      ...game, player: { ...game.player, skills: [skillId] },
    }, center, []));
    const target = { x: 6, y: 4 };
    const self = skillId === 'arcane_barrier';
    const cast = submitClockIntent(initial, self ? { kind: 'self', skillId } : { kind: 'cast', skillId, target }, pack);
    if (!cast.ok) throw new Error(cast.reason);
    const prepared = observeExperimentalClock(cast.state, pack);
    const start = strikeAt(observeExperimentalClock(initial, pack), prepared);
    if (!start) throw new Error('준비 누락');
    const full = { level: 1, off: [] };
    expect(castLight(start, 100, full)).toMatchObject({ charge: true, center });
    expect(castLight(start, start.impactAt, full)).toBeUndefined();
    const result = advanceExperimentalClock(cast.state, start.impactAt, pack);
    if (!result.ok) throw new Error(result.reason);
    const end = strikeAt(prepared, observeExperimentalClock(result.state, pack), start);
    if (!end) throw new Error('효과 누락');
    expect(end.hits).toHaveLength(0);
    expect(castLight(end, end.impactAt, full)).toMatchObject({ center: self ? center : target, charge: false });
    expect(castLight(end, end.impactAt, labMix(true))).toBeUndefined();
    expect(castLight(end, end.ready, full)).toBeUndefined();
  });

it.each([
  [0, 1, 0, 0.82], [Math.PI / 2, 0, -1, -0.82], [Math.PI, 0, 1, 0], [0, 0, 0, 0],
])('시점 %s에서 공개된 상대 위치 (%s,%s)의 좌우 음향',
  /** 시점과 공개 상대 위치로 정해지는 좌우 음향 값을 대조한다. */
  (yaw, x, y, pan) => {
    expect(bearing({ x: 0, y: 0 }, { x, y }, yaw)).toBeCloseTo(pan);
  });

it('추격 중 양발을 교대로 내딛고 정지·동작 감소 시 기본 자세를 유지한다',
  /** 보행 주기의 양발 교대와 정지·동작 감소의 기본 자세를 확인한다. */
  () => {
    expect(walkingPose(0.25, false)).toEqual({ swing: 1, bounce: 1 });
    expect(walkingPose(0.75, false)).toEqual({ swing: -1, bounce: 1 });
    expect(walkingPose(0.25, true)).toEqual(walkingPose(1, false));
    expect(walkingPose(1, false)).toEqual({ swing: 0, bounce: 0 });
  });

it.each([
  ['practice_10', 0, Math.PI, '벽에 막힘', undefined],
  ['practice_10', 1250, .66, '빗나감', undefined],
  ['practice_01', 2100, .35, '고블린 궁수 · 9 피해 · 처치 완료', 25],
  ['practice_01', 500, 0, '척후 졸개 · 9 피해 · 처치 완료', undefined],
  ['practice_01', 2100, .35, '회랑 보병 · 10 피해', undefined],
] as const)('즉발 사격의 공개 결과 %s %i ms는 한 번만 표시한다',
  /** 즉발 사격의 한 공개 결과가 다음 화면에 중복으로 표시되지 않아야 한다. */
  (scenario, at, yaw, text, rules) => {
    const initial = startAdventure(createNewRun('battle-1', pack, undefined, scenario, 'goblin_archer'), pack, rules);
    const walk = replayClock(initial, [{ command: 'steer', yaw: 0, at: 0 },
      { command: 'steer', yaw: null, at }, { command: 'look', at, yaw, pitch: -.06 }], pack);
    if (!walk.ok) throw new Error(walk.reason);
    const shot = replayClock(walk.state, [{ command: 'primary', down: true, at }], pack);
    if (!shot.ok) throw new Error(shot.reason);
    const frame = observeExperimentalClock(shot.state, pack);
    expect(contact(observeExperimentalClock(walk.state, pack), frame)?.text).toBe(text);
    expect(contact(frame, observeExperimentalClock(shot.state, pack))).toBeUndefined();
  });

it.each([
  [300, -3 * Math.PI / 4, '야생견 · 8 피해', 'hit'],
  [450, Math.atan2(-1.5, -1), '빗나감 · 사거리 밖', 'miss'],
  [450, 0, '빗나감', 'miss'],
] as const)('야생견 옆걸음 %i ms, 시선 %f에서 근접 결과의 거리 단서를 구별한다',
  /** 똑같이 물기를 피한 뒤 닿는 위치, 거리 부족, 반대편 헛손질을 나눈다. */
  (duration, yaw, text, melee) => {
    const start = startAdventure(createNewRun('hound-0', pack, undefined, 'deep_campaign', 'warrior'), pack, 58);
    const ready = replayClock(start, [
      { command: 'steer', at: 1850, yaw: Math.PI / 2 },
      { command: 'steer', at: 1850 + duration, yaw: null },
      { command: 'look', at: 2650, yaw, pitch: -.32 },
      { command: 'submit', at: 2650, intent: { kind: 'aim', attack: 'melee', yaw } },
    ], pack);
    if (!ready.ok) throw new Error(ready.reason);
    const result = advanceExperimentalClock(ready.state, 2850, pack);
    if (!result.ok) throw new Error(result.reason);
    expect(contact(observeExperimentalClock(ready.state, pack), observeExperimentalClock(result.state, pack)))
      .toMatchObject({ text, melee });
  });
