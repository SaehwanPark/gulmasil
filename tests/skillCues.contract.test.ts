import { expect, it } from 'vitest';
import { pose, strikeAt, labMix } from '../src/adventure/feel.ts';
import { skillCue } from '../src/adventure/skillLight.ts';
import { advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, submitClockIntent, type ClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();

/**
 * 기술을 제출해 실제 판정 전후의 준비와 회복 연출을 얻는다.
 * @throws 기술·연출이 없거나 시계가 거부하면 실패한다.
 */
function perform(skillId: string, miss = false) {
  const skill = pack.skills.get(skillId);
  const hero = [...pack.classes.values()].find(/** 해당 기술을 가진 시작 직업을 찾는다. */ c => c.skillIds.includes(skillId));
  if (!skill) throw new Error(skillId);
  const base = createNewRun('travel-1', pack, undefined, 'deep_gauntlet', hero?.id ?? 'warrior');
  const target = { x: 5, y: 4 };
  const arena = makeOpenArena(base, { x: 5, y: 5 }, [makeEnemy('target', target.x, target.y, 100)]);
  const initial = createExperimentalClock({ ...arena, player: { ...arena.player, skills: [skillId],
    mana: 100, maxMana: 100, stamina: 100, maxStamina: 100 } });
  const intent: ClockIntent = skill.target === 'self' ? { kind: 'self', skillId }
    : skill.aoe ? { kind: 'cast', skillId, target }
    : { kind: 'aim', attack: 'skill', skillId, yaw: miss ? Math.PI : 0 };
  const submitted = submitClockIntent(initial, intent, pack);
  if (!submitted.ok) throw new Error(submitted.reason);
  const prepared = observeExperimentalClock(submitted.state, pack);
  const start = strikeAt(observeExperimentalClock(initial, pack), prepared);
  if (!start) throw new Error('준비 누락');
  const result = advanceExperimentalClock(submitted.state, start.impactAt, pack);
  if (!result.ok) throw new Error(result.reason);
  const after = observeExperimentalClock(result.state, pack);
  const end = strikeAt(prepared, after, start);
  if (!end) throw new Error('회복 누락');
  return { start, end };
}

it.each([...pack.skills.keys()])('%s 실제 발동에 동작·색·음향을 연결한다',
  /** 기술 발동의 준비와 효과에 연결된 동작·색·음향을 확인한다. */
  id => {
    const { start, end } = perform(id);
    expect(start.cue).toBeDefined();
    expect(start.cue).toEqual(skillCue(id));
    expect(start.burst).toBeUndefined();
    expect(end.burst?.tint).toBe(start.cue?.[1]);
    expect(end.cue?.[2]).toBeGreaterThan(0);
  });

it.each([['shield_bash', 'bash'], ['shield_throw', 'throw']])('%s 왼손 동작과 회복, 빗나감',
  /** 왼손 동작을 회복한 뒤 빗나감 표시의 종료를 점검한다. */
  (id, action) => {
    const { end } = perform(id);
    const full = labMix(false);
    expect(pose(end, end.impactAt, full)).toMatchObject({ reach: 1, cue: end.cue });
    expect(end.cue?.[0]).toBe(action);
    expect(pose(end, end.ready, full).reach).toBeCloseTo(0);
    expect(pose(end, end.impactAt, labMix(true)).spin).toBe(0);
    expect(perform(id, true).end.burst).toBeUndefined();
  });
