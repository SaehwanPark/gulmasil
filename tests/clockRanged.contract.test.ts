import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, queueClockIntent, submitClockIntent } from '../src/application/experimentalClock.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { pickTarget } from '../src/adventure/target.ts';

const pack = getNodeContentPack();
/** 같은 고블린 사수를 겨눌 수 있는 영웅별 시계를 만든다. */
const start = (hero: string) => createExperimentalClock(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', hero));
const targetId = 'f1-goblin_archer-3';
const firebolt = { kind: 'skill', skillId: 'firebolt', targetId } as const;

/**
 * 원거리 판정을 관찰할 절대 시각까지 진행한다.
 * @throws 시계 전이가 거부되면 사유를 전달한다.
 */
function advance(state: ReturnType<typeof start>, at: number) {
  const result = advanceExperimentalClock(state, at, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([
  { hero: 'pyromancer', intent: firebolt, ready: 700, mana: 4 },
  { hero: 'ranger', intent: { kind: 'shoot', targetId } as const, ready: 800, mana: 0 },
])('$hero 공개 대상을 고정하고 300ms에만 피해와 비용을 반영한다',
  /** 공개 표적에 쏜 화살과 화염탄의 300ms 전후 피해·마나·회복을 구분한다. */
  ({ hero, intent, ready, mana }) => {
    const state = start(hero);
    const view = observeExperimentalClock(state, pack).observation;
    expect(pickTarget(view, 0, intent.kind, 'firebolt')?.intent).toEqual(intent);
    expect(pickTarget(view, -Math.PI / 2, intent.kind, 'firebolt')).toBeUndefined();
    const result = replayClock(state, clockTrace.parse([{ at: 0, command: 'submit', intent }]), pack);
    if (!result.ok) throw new Error(result.reason);
    expect(advance(result.state, 299).game).toEqual(state.game);
    const hit = advance(result.state, 300);
    expect(hit.playerReadyAt).toBe(ready);
    // 규칙 88: 화염 술사 주문 적중 시 MP +1 환급
    expect(hit.game.player.mana).toBe(view.player.mana - mana + (intent.kind === 'skill' ? 1 : 0));
    expect(hit.publicEvents).toContainEqual(expect.objectContaining({ type: 'attacked', targetId, attackerId: 'player' }));
    expect(submitClockIntent(advance(hit, ready - 1), intent, pack)).toEqual({ ok: false, reason: 'busy' });
    if (intent.kind === 'skill') {
      expect(hit.game.player.cooldowns.firebolt).toBe(2);
      expect(advance(hit, 1499).game.player.cooldowns.firebolt).toBe(1);
      expect(advance(hit, 1500).game.player.cooldowns.firebolt ?? 0).toBe(0);
    }
  });

it('준비 중 시야를 벗어나면 비용·대체 공격 없이 회복하며 숨은 ID는 처음부터 거부한다',
  /** 준비 후 시야 상실과 최초 비공개 표적 거부에서 비용과 난수를 확인한다. */
  () => {
    const state = start('pyromancer');
    const hidden = { ...state.game, visible: state.game.visible.map(
      /** 표적을 숨길 시야 격자를 행별로 복제한다. */
      row => row.map(
        /** 보이는 칸이 없도록 표시한다. */
        () => false)) };
    expect(submitClockIntent({ ...state, game: hidden }, firebolt, pack)).toEqual({ ok: false, reason: 'no_target' });
    const result = submitClockIntent(state, firebolt, pack);
    if (!result.ok) throw new Error(result.reason);
    const miss = advance({ ...result.state, game: hidden }, 300);
    expect(miss.lastRangedOutcome).toEqual({ outcome: 'miss', timeMs: 300 });
    expect(miss.playerReadyAt).toBe(700);
    expect(miss.game.player).toEqual(state.game.player);
    expect(miss.game.rng).toEqual(state.game.rng);
  });

it('공개 관찰에 있어도 맞닿은 벽 모서리에 가린 적은 자동 조준하지 않는다',
  /** 관찰 가능한 적도 벽 모서리에 가린 경우 자동 조준에서 제외한다. */
  () => {
    const game = createNewRun('crypt-67', pack, undefined, 'deep_gauntlet', 'pyromancer');
    const view = observeExperimentalClock(createExperimentalClock(game), pack).observation;
    expect(view.rangedChoices).toContainEqual(firebolt);
    expect(pickTarget(view, Math.PI / 4, 'skill', 'firebolt')).toBeUndefined();
  });

it('이동 회복 마지막 150ms부터 직접 기술을 조준하고 회복 후 한 번만 실행한다',
  /** 이동 회복 말미의 기술 예약이 중복 시전이나 마나 중복 차감을 일으키지 않아야 한다. */
  () => {
    const move = submitClockIntent(start('pyromancer'), { kind: 'move', dir: 'n' }, pack);
    if (!move.ok) throw new Error(move.reason);
    const early = advance(move.state, 149);
    expect(observeExperimentalClock(early, pack).observation.rangedChoices).toEqual([]);
    const ready = advance(early, 150);
    expect(observeExperimentalClock(ready, pack).observation.rangedChoices).toContainEqual(firebolt);
    const queued = queueClockIntent(ready, firebolt, pack);
    if (!queued.ok) throw new Error(queued.reason);
    expect(observeExperimentalClock(queued.state, pack).observation.rangedChoices).toEqual([]);
    expect(advance(queued.state, 599).game.player.mana).toBe(19);
    // 규칙 88: 화염 술사 주문 적중 시 MP +1 환급 (19 - 4 + 1 = 16)
    expect(advance(queued.state, 600).game.player.mana).toBe(16);
  });
