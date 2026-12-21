import { describe, expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import {
  advanceExperimentalClock,
  createExperimentalClock,
  observeExperimentalClock,
  setExperimentalPaused,
  submitClockIntent,
} from '../src/application/experimentalClock.ts';
import { dashSpecOf } from '../src/application/playerDash.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import type { Actor, Surface, TileKind } from '../src/engine/types.ts';

const content = getNodeContentPack();

/** 열린 복도와 지정한 지형·적을 갖춘 검사 테스트 아레나를 생성한다. */
function makeCorridor(options?: {
  readonly enemies?: readonly Actor[];
  readonly tileAt?: (x: number, y: number) => TileKind;
  readonly groundAt?: (x: number, y: number) => Surface | undefined;
  readonly start?: { readonly x: number; readonly y: number };
}) {
  const base = createNewRun('swordsman-skills', content, undefined, 'deep_gauntlet', 'swordsman');
  const start = options?.start ?? { x: 5, y: 8 };
  const floor = getCurrentFloorState(base);
  const tiles = floor.map.tiles.map((row, y) =>
    row.map((tile, x) => {
      if (x >= 1 && x <= 12 && y >= 1 && y <= 12) {
        return options?.tileAt ? options.tileAt(x, y) : 'floor';
      }
      return tile;
    }),
  );
  const hasGround = Boolean(options?.groundAt);
  const ground = hasGround
    ? tiles.map((row, y) =>
        row.map((_, x): Surface => options?.groundAt?.(x, y) ?? { level: 0, riseX: 0, riseY: 0, ceiling: 3.5 }),
      )
    : undefined;
  const visible = base.visible.map((row, y) => row.map((_, x) => x >= 1 && x <= 12 && y >= 1 && y <= 12));
  const player: Actor = {
    ...base.player,
    pos: start,
    hp: base.player.maxHp,
    stamina: base.player.maxStamina,
    mana: base.player.maxMana,
  };
  const game = {
    ...base,
    player,
    visible,
    floors: base.floors.map((f, idx) =>
      idx === 0
        ? {
            ...f,
            enemies: [...(options?.enemies ?? [])],
            explored: visible,
            map: { ...f.map, tiles, ...(ground && { ground }) },
          }
        : f,
    ),
  };
  return createExperimentalClock(game, currentClockRules);
}

/** 테스트용 적을 생성한다. */
function enemy(id: string, x: number, y: number, patch?: Partial<Actor>): Actor {
  return {
    id,
    kind: 'skeleton',
    name: `적-${id}`,
    pos: { x, y },
    hp: 30,
    maxHp: 30,
    stamina: 0,
    maxStamina: 0,
    mana: 0,
    maxMana: 0,
    attack: 6,
    defense: 0,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 100,
    gold: 0,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
    ...patch,
  };
}

describe('검사 확장 3/6: 발도 돌진(iaido_dash) · 대공 검기(sky_slash)', () => {
  it('검사는 시작 기술 3종(iaido_dash, sky_slash, katana_deflect)을 기본 슬롯에서 즉시 사용할 수 있다', () => {
    const start = makeCorridor();
    const obs = observeExperimentalClock(start, content).observation;
    expect(obs.skills.map(s => s.id)).toEqual(['iaido_dash', 'sky_slash', 'katana_deflect']);
    expect(dashSpecOf(content.skills.get('iaido_dash'))).toMatchObject({
      maxDistance: 3.5,
      windupMs: 220,
      staggerMs: 720,
    });
    expect(obs.bindings.slice(0, 6).length).toBe(6);
  });

  it('발도 돌진은 220ms 선딜 후 첫 적 앞에서 정지해 1.25배 물리 피해와 짧은 경직을 주고 전투 기록을 남긴다', () => {
    const start = makeCorridor({ enemies: [enemy('front', 5, 5)] });
    const res = submitClockIntent(start, { kind: 'aim', attack: 'skill', skillId: 'iaido_dash', yaw: 0 }, content);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.pendingAction?.impactAt).toBe(220);

    const after = advanceExperimentalClock(res.state, 220, content);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const hitEnemy = getCurrentFloorState(after.state.game).enemies.find(e => e.id === 'front');
    expect(hitEnemy?.hp).toBeLessThan(30);
    // 적 몸체(5, 5)를 뚫지 않고 앞에서 정지
    expect(after.state.game.player.pos.y).toBeGreaterThan(5);
    expect(after.state.publicEvents.some(e => e.type === 'melee_response' && e.interrupted)).toBe(true);
    expect(after.state.combat?.some(row => row.attack?.skillId === 'iaido_dash')).toBe(true);
    expect(after.state.enemies.find(e => e.id === 'front')?.at).toBe(220 + 720);
  });

  it.each([
    ['벽', (x: number, y: number) => (x === 5 && y === 6 ? 'wall' : 'floor'), undefined, 7],
    ['독구름', (x: number, y: number) => (x === 5 && y === 6 ? 'poison_cloud' : 'floor'), undefined, 7],
    ['화염 함정', (x: number, y: number) => (x === 5 && y === 6 ? 'fire_trap' : 'floor'), undefined, 7],
    ['가시 함정', (x: number, y: number) => (x === 5 && y === 6 ? 'spike_trap' : 'floor'), undefined, 7],
    ['높은 단차/절벽', (): TileKind => 'floor', (x: number, y: number): Surface => ({ level: x === 5 && y <= 6 ? -1.5 : 0, riseX: 0, riseY: 0, ceiling: 3.5 }), 7],
  ] as const)('발도 돌진은 %s 앞에서 안전하게 정지한다', (_label, tileAt, groundAt, minY) => {
    const start = makeCorridor({ tileAt, ...(groundAt && { groundAt }) });
    const res = submitClockIntent(start, { kind: 'aim', attack: 'skill', skillId: 'iaido_dash', yaw: 0 }, content);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const after = advanceExperimentalClock(res.state, 220, content);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(after.state.game.player.pos.y).toBeGreaterThanOrEqual(minY);
    expect(after.state.game.player.hp).toBe(start.game.player.hp);
  });

  it('대공 검기는 사거리 5칸 안에서 지상 일렬 최대 3명 관통과 거리 감쇠, 공중 비행 적 명중을 처리한다', () => {
    const grounded = makeCorridor({
      start: { x: 5, y: 10 },
      enemies: [enemy('e1', 5, 8), enemy('e2', 5, 7), enemy('e3', 5, 6), enemy('e4', 5, 5), enemy('far', 5, 4)],
    });
    const res = submitClockIntent(grounded, { kind: 'aim', attack: 'skill', skillId: 'sky_slash', yaw: 0, pitch: 0 }, content);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const after = advanceExperimentalClock(res.state, 300, content);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const list = getCurrentFloorState(after.state.game).enemies;
    expect(list.find(e => e.id === 'e1')?.hp).toBeLessThan(30);
    expect(list.find(e => e.id === 'e2')?.hp).toBeLessThan(30);
    expect(list.find(e => e.id === 'e3')?.hp).toBeLessThan(30);
    expect(list.find(e => e.id === 'e4')?.hp).toBe(30);
    expect(list.find(e => e.id === 'far')?.hp).toBe(30);

    // 사거리 5칸 밖(거리 6) 적은 맞지 않음
    const outOfRange = makeCorridor({ start: { x: 5, y: 10 }, enemies: [enemy('too_far', 5, 3)] });
    const r2 = submitClockIntent(outOfRange, { kind: 'aim', attack: 'skill', skillId: 'sky_slash', yaw: 0, pitch: 0 }, content);
    if (!r2.ok) throw new Error('sky_slash 실패');
    const a2 = advanceExperimentalClock(r2.state, 300, content);
    if (!a2.ok) throw new Error('advance 실패');
    expect(getCurrentFloorState(a2.state.game).enemies[0]?.hp).toBe(30);

    // 고공 비행 적을 pitch 상향 조준으로 명중
    const flying = makeCorridor({
      start: { x: 5, y: 9 },
      enemies: [enemy('bird', 5, 6, { form: 'winged', flight: 'hover' })],
      groundAt: (): Surface => ({ level: 0, riseX: 0, riseY: 0, ceiling: 6 }),
    });
    const r3 = submitClockIntent(flying, { kind: 'aim', attack: 'skill', skillId: 'sky_slash', yaw: 0, pitch: 0.45 }, content);
    if (!r3.ok) throw new Error('sky_slash 공중 실패');
    const a3 = advanceExperimentalClock(r3.state, 300, content);
    if (!a3.ok) throw new Error('advance 공중 실패');
    expect(getCurrentFloorState(a3.state.game).enemies[0]?.hp).toBeLessThan(30);
  });

  it('발도 돌진 후 저장·복원이 위치와 상태를 보존한다', () => {
    const start = makeCorridor({ enemies: [enemy('front', 5, 5)] });
    const res = submitClockIntent(start, { kind: 'aim', attack: 'skill', skillId: 'iaido_dash', yaw: 0 }, content);
    if (!res.ok) throw new Error('dash 실패');
    const after = advanceExperimentalClock(res.state, 220, content);
    if (!after.ok) throw new Error('advance 실패');
    const paused = setExperimentalPaused(after.state, true);
    const decoded = decodeAdventure(encodeAdventure(paused), content);
    expect(decoded?.state.game.player.pos).toEqual(paused.game.player.pos);
    expect(decoded?.state.position).toEqual(paused.position);
  });
});
