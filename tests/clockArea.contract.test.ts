import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState, type Coord } from '../src/engine/index.ts';
import { createExperimentalClock, observeExperimentalClock, submitClockIntent, advanceExperimentalClock, type ClockIntent } from '../src/application/experimentalClock.ts';
import { previewSkill } from '../src/application/skillPreview.ts';
import { aimFloor } from '../src/adventure/aim.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();
const center = { x: 5, y: 4 };
/**
 * 기술 하나와 반경 보너스, 표적 셋, 선택한 장애물을 둔 광역 시험장과 관찰을 만든다.
 * @throws 초기 무기나 관찰할 기술이 없으면 중단한다.
 */
function arena(skillId: string, bonus = 0, wall?: Coord) {
  const game = createNewRun('area-clock', pack, 1, 'crypt_relic', 'pyromancer');
  const weapon = game.player.equippedWeapon;
  if (!weapon) throw new Error('초기 장비 누락');
  const player = { ...game.player, skills: [skillId], equippedWeapon: { ...weapon, aoeRadiusBonus: bonus } };
  const state = createExperimentalClock(makeOpenArena({ ...game, player }, center, [
    makeEnemy('near', 5, 3, 60), makeEnemy('side', 4, 3, 60), makeEnemy('far', 5, 1, 60),
  ], wall));
  const view = observeExperimentalClock(state, pack).observation;
  const skill = view.skills[0];
  if (!skill) throw new Error('기술 누락');
  return { state, view, skill };
}

it.each([
  ['shield_bash', 1, 1], ['whirlwind', 4, 1], ['cleave_strike', 3, 2],
  ['piercing_shot', 3, 2], ['multi_shot', 3, 3], ['inferno_blast', 21, 3],
] as const)('%s 공개 예상 범위와 고정된 적의 실제 피해 사건이 일치한다',
  /** 기술별 예상 범위와 고정 표적에게 적용된 피해 대상을 비교한다. */
  (skillId, tiles, hits) => {
    const { state, view, skill } = arena(skillId);
    const target = { x: 5, y: skillId === 'piercing_shot' ? 1 : 3 };
    const area = previewSkill(view, skill, target);
    expect(area.error).toBe('');
    expect(area.tiles).toHaveLength(tiles);
    expect(area.targets).toHaveLength(hits);
    const intent: ClockIntent = skill.target === 'self' ? { kind: 'self', skillId }
      : skill.aoe ? { kind: 'cast', skillId, target } : { kind: 'skill', skillId, targetId: 'near' };
    const prepared = submitClockIntent(state, intent, pack);
    if (!prepared.ok) throw new Error(prepared.reason);
    const result = advanceExperimentalClock(prepared.state, 600, pack);
    if (!result.ok) throw new Error(result.reason);
    const damaged = result.state.publicEvents.flatMap(
      /** 피해가 기록된 대상 ID만 모은다. */
      e => e.type === 'attacked' ? [e.targetId] : []);
    expect(damaged.sort()).toEqual([...area.targets].sort());
  });

it('빈 지점은 장비 반경을 반영한다. 준비 중 영역을 벗어난 적을 추적하지 않는다',
  /** 빈 지점에 확정한 폭발이 준비 중 범위를 벗어난 적을 따라가지 않아야 한다. */
  () => {
    const { state, view, skill } = arena('inferno_blast', 1);
    const target = { x: 6, y: 4 };
    expect(previewSkill({ ...view, rules: 4 }, skill, target).tiles).toHaveLength(49);
    expect(previewSkill(view, skill, target).tiles).toHaveLength(37);
    const prepared = submitClockIntent(state, { kind: 'cast', skillId: skill.id, target }, pack);
    if (!prepared.ok) throw new Error(prepared.reason);
    const floor = getCurrentFloorState(state.game);
    const enemies = floor.enemies.map(
      /** 준비 뒤 가까운 적 하나만 폭발 반경 밖으로 옮긴다. */
      e => e.id === 'near' ? { ...e, pos: { x: 1, y: 2 } } : e);
    const result = advanceExperimentalClock({ ...prepared.state, game: { ...state.game, floors: [{ ...floor, enemies }] } }, 600, pack);
    if (!result.ok) throw new Error(result.reason);
    // 규칙 88: 화염 술사 주문 적중 시 MP +1 환급
    expect(result.state.game.player.mana).toBe(view.player.mana - 8 + 1);
    expect(getCurrentFloorState(result.state.game).enemies.find(
      /** 범위를 벗어난 적의 남은 체력을 확인한다. */
      e => e.id === 'near')?.hp).toBe(60);
    expect(result.state.publicEvents).toContainEqual(expect.objectContaining({ type: 'skill_used', targetPos: target }));
  });

it('벽에 가로막힌 바닥과 시야 밖 지점은 조준·입력할 수 없다',
  /** 벽과 시야가 막은 조준을 미리보기와 실제 제출 모두에서 거부해야 한다. */
  () => {
    const { state, view, skill } = arena('inferno_blast', 0, { x: 5, y: 2 });
    const target = { x: 5, y: 1 };
    expect(aimFloor(view, 0, -0.28)).toBeUndefined();
    expect(aimFloor(view, 0, 0.1)).toBeUndefined();
    expect(previewSkill(view, skill, target).error).toBe('시야선 차단');
    expect(submitClockIntent(state, { kind: 'cast', skillId: skill.id, target }, pack).ok).toBe(false);
    const hidden = { ...state.game, visible: state.game.visible.map(
      /** 시야를 완전히 가린 대조군의 각 행을 만든다. */
      row => row.map(
        /** 해당 칸을 보이지 않게 한다. */
        () => false)) };
    expect(submitClockIntent({ ...state, game: hidden }, { kind: 'cast', skillId: skill.id, target: { x: 4, y: 4 } }, pack).ok).toBe(false);
  });

it('같은 칸 안에서도 폭발 중심이 옮겨지면 몸체 경계의 실제 피해 대상이 바뀐다',
  /** 같은 타일에서 바꾼 중심점이 적 몸체와 겹치는지 피해 사건으로 확인한다. */
  () => {
    const { state, view, skill } = arena('inferno_blast');
    for (const [y, inside] of [[3.24, true], [3.26, false]] as const) {
      const target = { x: 5, y };
      const preview = previewSkill(view, skill, target);
      expect(preview.targets.includes('far')).toBe(inside);
      const cast = submitClockIntent(state, { kind: 'cast', skillId: skill.id, target }, pack);
      if (!cast.ok) throw new Error(cast.reason);
      const result = advanceExperimentalClock(cast.state, 600, pack);
      if (!result.ok) throw new Error(result.reason);
      expect(result.state.publicEvents.some(
        /** 경계에 선 먼 적의 피해 여부를 읽는다. */
        e => e.type === 'attacked' && e.targetId === 'far')).toBe(inside);
    }
  });

it('화염 작렬 한 번의 두 대상과 뒤따른 화상 틱은 준비 시작 시각을 공유한다',
  /** 여러 명중과 뒤따른 화상의 기점이 원래 기술 준비 시각이어야 한다. */
  () => {
    const { state } = arena('flame_nova');
    const cast = submitClockIntent(state, { kind: 'cast', skillId: 'flame_nova', target: { x: 5, y: 3 } }, pack);
    if (!cast.ok) throw new Error(cast.reason);
    const result = advanceExperimentalClock(cast.state, 1100, pack);
    if (!result.ok) throw new Error(result.reason);
    const rows = result.state.combat ?? [];
    const blast = rows.find(/** 준비 시작을 기록한 공격 행을 찾는다. */ row => row.attack);
    expect(blast).toMatchObject({ at: 300, attack: { start: 0, skillId: 'flame_nova' } });
    expect(result.state.publicEvents.slice(blast?.from, blast?.to).filter(
      /** 한 시전으로 발생한 타격만 센다. */
      e => e.type === 'attacked')).toHaveLength(2);
    expect(rows.flatMap(
      /** 시간순 판정에서 지속 피해 내역을 펼친다. */
      row => row.ticks?.map(
        /** 시작 시각·적용 시각과 연결된 사건 종류를 묶는다. */
        t => [t.start, row.at, result.state.publicEvents[t.event]?.type]) ?? []))
      .toEqual([[0, 900, 'status_ticked'], [0, 900, 'status_ticked']]);
  });
