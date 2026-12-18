import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { signalScene } from '../src/adventure/signalScene.ts';
import { dangerTiles, warning } from '../src/adventure/threats.ts';
import {
  advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, submitClockIntent,
  type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';

const pack = getNodeContentPack();
/**
 * 지정한 보스 예고 시험 장면의 시계를 만든다.
 * @throws 등록되지 않은 장면이면 중단한다.
 */
function setup(name: string) {
  const run = signalScene(name, pack);
  if (!run) throw new Error('실험 장면 누락');
  return createExperimentalClock(run);
}
/**
 * 예고부터 실제 판정까지 지정한 시각으로 진행한다.
 * @throws 거부 시 전이 사유를 알린다.
 */
function advance(state: ExperimentalClockState, at: number) {
  const result = advanceExperimentalClock(state, at, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([
  ['guardian', 1400, 5], ['queen', 2000, 21], ['overlord', 2000, 21],
] as const)('%s 2단계 예고는 엔진이 실제 피해를 판정하는 시각과 범위를 표시한다',
  /** 보스별 2단계 예고의 범위와 최초 충돌 시각을 실제 피해 경계와 비교한다. */
  (name, impact, size) => {
    const state = advance(setup(name), 800);
    const view = observeExperimentalClock(state, pack).observation;
    const id = view.visibleBoss?.id;
    expect(view.visibleBoss?.phase).toBe(2);
    expect(view.visibleTelegraphs.find(/** 해당 보스가 시작한 예고를 고른다. */ t => t.actorId === id)?.earliestImpactAt).toBe(impact);
    expect(dangerTiles({ ...view, rules: 4 })).toHaveLength(name === 'guardian' ? 9 : 25);
    expect(dangerTiles(view)).toHaveLength(size);
    expect(dangerTiles(view)).toContainEqual(view.player.pos);
    expect(warning(view, 800, 0)).toContain('위험');
    const before = advance(state, impact - 1);
    expect(before.publicEvents.some(/** 준비한 공격이 실제 실행된 사건을 찾는다. */ e => e.type === 'telegraph_executed')).toBe(false);
    const after = advance(before, impact);
    expect(after.publicEvents).toContainEqual(expect.objectContaining({ type: 'telegraph_executed', actorId: id }));
    expect(after.game.player.hp).toBeLessThan(before.game.player.hp);
  });

it('여왕 재생이 화상에 의해 억제되고 시야를 잃으면 장식·경고·보스 HP도 사라진다',
  /** 화상 중 여왕의 재생과 시야 상실 뒤 남는 보스 정보를 검사한다. */
  () => {
    const ready = advance(setup('queen'), 800);
    const prepared = submitClockIntent(ready, { kind: 'cast', skillId: 'inferno_blast', target: { x: 6, y: 5 } }, pack);
    if (!prepared.ok) throw new Error(prepared.reason);
    const state = advance(prepared.state, 1400);
    const view = observeExperimentalClock(state, pack).observation;
    expect(view.visibleEnemies.find(/** 재생으로 체력이 달라질 여왕을 찾는다. */ e => e.isBoss)?.regeneration).toBe('suppressed');
    const hidden = { ...state.game, visible: state.game.visible.map(
      /** 시야 상실을 재현하게 각 행을 비운다. */
      row => row.map(
        /** 모든 칸을 보이지 않게 처리한다. */
        () => false)) };
    const unseen = observeExperimentalClock({ ...state, game: hidden }, pack).observation;
    expect(unseen.visibleEnemies).toEqual([]);
    expect(unseen.visibleBoss).toBeNull();
    expect(dangerTiles(unseen)).toEqual([]);
    expect(warning(unseen, state.timeMs, 0)).toBeUndefined();
  });

it.each([
  { rules: 57, time: 4800, primary: '납골당 파수꾼' },
  { rules: 58, time: 3300, primary: '고블린 #2' },
] as const)('규칙 $rules · 파수꾼과 고블린의 경고가 겹치면 먼저 표시한 공격 외의 위험도 센다',
  /** 두 경고가 겹치면 주 경고에 나머지 위험 건수를 더해 표시해야 한다. */
  ({ rules, time, primary }) => {
    const view = observeExperimentalClock(advance({ ...setup('guardian'), rules }, time), pack).observation;
    expect(warning(view, time, 0)).toContain(primary + ' · 근접 0.2초 · 추가 위험 1건');
  });

it('광역과 직접 공격 중 현재 위치를 위협하는 예고만 합산한다',
  /** 광역과 직접 공격 중 현재 위치를 위협하는 예고만 집계해야 한다. */
  () => {
    const view = observeExperimentalClock(advance(setup('queen'), 800), pack).observation;
    const enemy = view.visibleEnemies[0];
    if (!enemy) throw new Error('공개 적 누락');
    for (const danger of [true, false]) {
      const attack = { ranged: true, yaw: Math.PI, impactAt: 2100, danger };
      const mixed = { ...view, visibleEnemies: [{ ...enemy, warning: attack }] };
      const suffix = danger ? ' · 추가 위험 1건' : '';
      expect(warning(mixed, 800, 0)).toBe('⚠ 위험 · 독성 포자 폭발 · 최단 1.2초' + suffix);
    }
  });
