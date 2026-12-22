import { describe, expect, it } from 'vitest';
import { contact } from '../src/adventure/contact.ts';
import { DASH_GLIDE_MS, dashCameraPose, labMix, strikeAt, type DashPreviewFn } from '../src/adventure/feel.ts';
import { drawSkillVfx } from '../src/adventure/skillVfx.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import {
  advanceExperimentalClock,
  createExperimentalClock,
  observeExperimentalClock,
  submitClockIntent,
  type ClockIntent,
} from '../src/application/experimentalClock.ts';
import { dashSpecOf, previewDashEndpoint } from '../src/application/playerDash.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Actor, TileKind } from '../src/engine/types.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const pack = getNodeContentPack();

/** 지정한 기술과 적으로 시계 전이를 실행해 준비·발동 직후 관찰과 연출 상태를 반환한다. */
function runSkill(
  skillId: string,
  enemies: readonly Actor[],
  options?: { readonly tileAt?: (x: number, y: number) => TileKind; readonly start?: { readonly x: number; readonly y: number } },
) {
  const skill = pack.skills.get(skillId);
  if (!skill) throw new Error(`누락된 기술: ${skillId}`);
  const hero = [...pack.classes.values()].find(/** 해당 기술을 기본으로 가진 직업을 고른다. */ c => c.skillIds.includes(skillId));
  const base = createNewRun('vfx-test', pack, undefined, 'deep_gauntlet', hero?.id ?? 'swordsman');
  const start = options?.start ?? { x: 5, y: 7 };
  const arena = makeOpenArena(base, start, [...enemies]);
  const floor = getCurrentFloorState(arena);
  const tiles = options?.tileAt
    ? floor.map.tiles.map(/** 시험 지형을 채운다. */ (row, y) =>
      row.map(/** 각 칸의 지형을 교체한다. */ (t, x) => options.tileAt?.(x, y) ?? t))
    : floor.map.tiles;
  const game = {
    ...arena,
    player: {
      ...arena.player,
      skills: [skillId],
      mana: 100,
      maxMana: 100,
      stamina: 100,
      maxStamina: 100,
    },
    floors: arena.floors.map(/** 첫 층의 지형만 교체한다. */ (f, i) => i === 0 ? { ...f, map: { ...f.map, tiles } } : f),
  };
  const initial = createExperimentalClock(game, currentClockRules);
  const target = enemies[0]?.pos ?? { x: start.x, y: start.y - 2 };
  const intent: ClockIntent = skill.target === 'self'
    ? { kind: 'self', skillId }
    : skill.aoe && skill.aoe.shape !== 'line_pierce'
      ? { kind: 'cast', skillId, target }
      : { kind: 'aim', attack: 'skill', skillId, yaw: 0, pitch: 0 };
  const beforeObs = observeExperimentalClock(initial, pack);
  const submitted = submitClockIntent(initial, intent, pack);
  if (!submitted.ok) throw new Error(`제출 실패 (${skillId}): ${submitted.reason}`);
  const preparedObs = observeExperimentalClock(submitted.state, pack);
  const previewFn: DashPreviewFn = (id, yaw) => {
    const spec = dashSpecOf(pack.skills.get(id));
    if (!spec) return undefined;
    return {
      previewTo: previewDashEndpoint(preparedObs.observation, spec.maxDistance, yaw),
      maxDistance: spec.maxDistance,
    };
  };
  const startStrike = strikeAt(beforeObs, preparedObs, undefined, undefined, previewFn);
  if (!startStrike) throw new Error(`준비 연출 누락: ${skillId}`);
  const resolved = advanceExperimentalClock(submitted.state, startStrike.impactAt, pack);
  if (!resolved.ok) throw new Error(`진행 실패 (${skillId}): ${resolved.reason}`);
  const afterObs = observeExperimentalClock(resolved.state, pack);
  const endStrike = strikeAt(preparedObs, afterObs, startStrike, undefined, previewFn);
  if (!endStrike) throw new Error(`종료 연출 누락: ${skillId}`);
  return { beforeObs, preparedObs, afterObs, startStrike, endStrike };
}

describe('돌진 체감 및 기술 시각 전달력 계약', () => {
  it('발도 돌진은 준비(응축) → 질주(부드러운 보간 + 시야각 펀치) → 도착 정지로 이어지며 저자극 모드에서는 카메라 왜곡을 끈다', () => {
    const { startStrike, endStrike } = runSkill('iaido_dash', [makeEnemy('e1', 5, 4, 100)], { start: { x: 5, y: 7 } });
    const full = labMix(false);
    const reduced = labMix(true);

    expect(startStrike.dash).toBeDefined();
    expect(endStrike.dash?.to).toBeDefined();
    const from = endStrike.dash?.from;
    const to = endStrike.dash?.to;
    if (!from || !to) throw new Error('돌진 좌표 누락');
    expect(to.y).toBeLessThan(from.y);

    // 준비 중: 출발점 유지 + 눈높이 낮춤 + 시야각 살짝 조임.
    const windup = dashCameraPose(startStrike, startStrike.impactAt - 10, full);
    expect(windup?.gliding).toBe(false);
    expect(windup?.x).toBeCloseTo(from.x);
    expect(windup?.y).toBeCloseTo(from.y);
    expect(windup?.fovDelta).toBeLessThan(0);

    // 질주 중간: 순간이동하지 않고 from→to 사이로 보간되며 시야각이 확장된다.
    const mid = dashCameraPose(endStrike, endStrike.impactAt + Math.round(DASH_GLIDE_MS * 0.4), full);
    expect(mid?.gliding).toBe(true);
    expect(mid?.y).toBeLessThan(from.y);
    expect(mid?.y).toBeGreaterThan(to.y);
    expect(mid?.fovDelta).toBeGreaterThan(4);

    // 질주 종료 후: 카메라가 목표 지점과 기본 시야각으로 복귀한다.
    expect(dashCameraPose(endStrike, endStrike.impactAt + DASH_GLIDE_MS + 10, full)).toBeUndefined();

    // 저자극 모드: 시야각·기울기·눈높이 왜곡 없이 즉시 목표 좌표로 정지한다.
    const calm = dashCameraPose(endStrike, endStrike.impactAt + 40, reduced);
    expect(calm?.y).toBeCloseTo(to.y);
    expect(calm?.fovDelta).toBe(0);
    expect(calm?.roll).toBe(0);
    expect(calm?.eyeOffset).toBe(0);
  });

  it('previewDashEndpoint는 벽·함정·가시 적 앞에서 정지하고 숨은 적은 미리보기에 노출하지 않는다', () => {
    const { preparedObs } = runSkill('iaido_dash', [], {
      start: { x: 5, y: 7 },
      tileAt: (x, y) => (x === 5 && y === 5 ? 'wall' : 'floor'),
    });
    const wallStop = previewDashEndpoint(preparedObs.observation, 3.5, 0);
    expect(wallStop.y).toBeGreaterThan(5);

    const open = runSkill('iaido_dash', [], { start: { x: 5, y: 7 } });
    const withHiddenEnemy = {
      ...open.preparedObs.observation,
      visibleEnemies: [],
    };
    const clearStop = previewDashEndpoint(withHiddenEnemy, 3.5, 0);
    expect(clearStop.y).toBeCloseTo(3.5, 1);

    const visibleStop = previewDashEndpoint(
      {
        ...open.preparedObs.observation,
        visibleEnemies: [{ id: 'vis', pos: { x: 5, y: 5 }, stature: undefined, form: undefined }],
      },
      3.5,
      0,
    );
    expect(visibleStop.y).toBeGreaterThan(5);
  });

  it('고속 연속베기는 다단 타격 총합 피해와 연타 수를 hitEvents와 contact 문구로 보존한다', () => {
    const { preparedObs, afterObs, endStrike } = runSkill('rapid_flurry', [makeEnemy('dummy', 5, 6, 100)], {
      start: { x: 5, y: 7 },
    });
    expect(endStrike.hitEvents).toHaveLength(1);
    const hit = endStrike.hitEvents?.[0];
    expect(hit?.count).toBe(3);
    expect(hit?.damage).toBeGreaterThan(0);

    const note = contact(preparedObs, afterObs);
    expect(note?.text).toContain(`${hit?.damage} 피해`);
    expect(note?.text).toContain('(3연타)');
  });

  it.each([
    'iaido_dash',
    'sky_slash',
    'cleave_strike',
    'whirlwind',
    'blade_tempest',
    'flame_nova',
    'cinder_storm',
    'inferno_blast',
    'acid_flask',
    'multi_shot',
    'rapid_flurry',
    'holy_smite',
    'shield_bash',
    'shield_throw',
    'judgment_hammer',
    'piercing_shot',
    'deadeye_shot',
  ])('%s 월드 연출은 예산 내에서 발광 상자를 생성한다', skillId => {
    const enemies = [makeEnemy('a', 5, 6, 100), makeEnemy('b', 4, 6, 100), makeEnemy('c', 6, 6, 100)];
    const { startStrike, endStrike } = runSkill(skillId, enemies, { start: { x: 5, y: 7 } });
    const full = labMix(false);
    let windupCount = 0;
    let impactCount = 0;
    drawSkillVfx(() => { windupCount += 1; }, startStrike, startStrike.start + 120, full, () => 0);
    drawSkillVfx(() => { impactCount += 1; }, endStrike, endStrike.impactAt + 60, full, () => 0);
    expect(impactCount).toBeGreaterThan(0);
    expect(windupCount + impactCount).toBeLessThan(1500);
  });
});
