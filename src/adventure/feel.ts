import type { MeleeCue } from './contact.ts';
import { projectilePath } from '../application/projectile.ts';
import { position, type Walks } from './walk.ts';
import { skillCue, type Cue } from './skillLight.ts';
import type { observeExperimentalClock } from '../application/experimentalClock.ts';

type Frame = ReturnType<typeof observeExperimentalClock>;
type Enemy = Frame['observation']['visibleEnemies'][number];
type Attack = NonNullable<Frame['attack']>;
export type Family = Attack['family'];
export type Material = Enemy['material'];
export const channels = ['stop', 'recoil', 'shake', 'sparks', 'sound', 'flinch', 'flash'] as const;
export type Channel = typeof channels[number];
export interface Mix {
  readonly level: number;
  readonly volume?: number;
  readonly off: readonly Channel[];
}
/** 실험은 게임 음량 슬라이더와 분리해 처음과 강도 재선택 시 같은 이득을 적용한다. */
export function labMix(reduced: boolean): Mix {
  return reduced ? { level: 0.35, off: ['shake', 'sparks', 'stop'] } : { level: 1, off: [] };
}

export type Strike = Attack & {
  readonly cue?: Cue | undefined;
  readonly path?: ReturnType<typeof projectilePath>;
  readonly melee?: MeleeCue;
  readonly casting: boolean;
  readonly burst?: { readonly center: Enemy['pos']; readonly tint: number };
  readonly ready: number;
  readonly hits: readonly Enemy[];
  readonly origin: Enemy['pos'];
}

const stopMs = { sword: 55, dagger: 30, katana: 42, heavy: 90, bow: 26, spell: 80 };
export const guardStopMs = { deflect: 95, shield: 110 } as const;
export const colors = { sword: 0xffce73, dagger: 0xadefff, katana: 0xdbeeff, heavy: 0xffaa52, bow: 0xffe89c, spell: 0xff682a };
export const frequencies = { bone: 760, metal: 1280, organic: 220, stone: 410, slime: 145, ethereal: 940 };

/** 공개된 시전과 피해 사건만 연출한다. 사망한 적은 직전 공개 위치를 사용한다. */
export function strikeAt(before: Frame, after: Frame, active?: Strike, walks?: Walks): Strike | undefined {
  const { attack, observation: view } = after;
  const shot = after.shot;
  if (shot && shot.at !== before.shot?.at) {
    const { origin, height, distance, yaw, pitch, at } = shot;
    const hits = view.recentEvents.slice(Math.max(0, view.recentEvents.length - (after.eventCount - before.eventCount)))
      .flatMap(
        /** 새로 발사한 화살의 공개 공격 기록을 직전 관찰의 개체와 연결한다. */
        event => event.type === 'attacked' && event.attackerId === view.player.id
          ? before.observation.visibleEnemies.filter(
            /** 발사 전에 보였던 적만 타격 연출에 추가한다. */
            e => e.id === event.targetId) : []);
    return { family: 'bow', origin, hits, targetId: undefined, casting: false, start: at, impactAt: at, ready: after.playerReadyAt,
      aim: { kind: 'aim', attack: 'shoot', yaw, pitch },
      path: { origin, height, distance, dx: Math.sin(yaw), dy: -Math.cos(yaw), slope: Math.tan(pitch), impacts: [], targets: [], coreId: undefined } };
  }
  if (attack) {
    const cue = after.pendingSkill ? skillCue(after.pendingSkill) : undefined;
    const guardBurst = active && active.start === attack.start && active.impactAt === attack.impactAt && view.guard && cue
      ? { center: view.position, tint: cue[1] }
      : undefined;
    return { ...attack,
      path: 'aim' in attack && attack.aim ? projectilePath(view, attack.aim) : undefined,
      cue,
      casting: after.pendingSkill !== undefined,
      ...(guardBurst && { burst: guardBurst }),
      ready: view.guard && !guardBurst ? view.guard.endsAt : after.playerReadyAt,
      hits: [],
      origin: view.position };
  }
  if (!active || after.timeMs >= active.ready || before.observation.currentFloor !== view.currentFloor) return undefined;
  if (!before.attack) return active;
  if (after.timeMs < active.impactAt) return undefined;
  const events = view.recentEvents.slice(Math.max(0, view.recentEvents.length - (after.eventCount - before.eventCount)));
  const hits: Enemy[] = [];
  if (after.eventCount > before.eventCount) {
    for (const event of events) {
      if (event.type !== 'attacked' || event.damage <= 0 || event.attackerId !== view.player.id || hits.some(
        /** 같은 대상의 연속 타격이 중복 연출을 만들지 않게 한다. */
        e => e.id === event.targetId)) continue;
      const enemy = view.visibleEnemies.find(/** 현재 보이는 적에서 타격 위치와 외형을 찾는다. */ e => e.id === event.targetId) ??
        before.observation.visibleEnemies.find(/** 타격 직후 사라진 적은 직전 공개 관찰로 연출한다. */ e => e.id === event.targetId);
      if (!enemy) continue;
      // 명중 순간의 표시 위치를 고정한다. 이후 이동이나 사망으로 파편이 순간 이동하지 않는다.
      const walk = walks?.get(enemy.id);
      hits.push(walk ? { ...enemy, pos: position(walk, active.impactAt) } : enemy);
    }
  }
  const used = events.find(
    /** 플레이어가 사용한 기술의 색과 폭발 중심을 결정할 사건을 찾는다. */
    e => e.type === 'skill_used' && e.actorId === view.player.id);
  if (used?.type === 'skill_used') {
    return { ...active, hits, burst: { center: before.pendingCast?.kind === 'cast' ? before.pendingCast.target : used.targetPos ?? active.origin, tint: skillCue(used.skillId)?.[1] ?? 0xcb97ff } };
  }
  // 다수 타격으로 최근 사건 창에서 발동이 밀려난 경우에도 확정된 지점은 보존한다.
  const cast = before.pendingCast;
  if (cast && after.lastRangedOutcome?.outcome === 'resolved') {
    const center = cast.kind === 'cast' ? cast.target : active.origin;
    return { ...active, hits, burst: { center, tint: active.cue?.[1] ?? 0xcb97ff } };
  }
  return { ...active, hits };
}

/** 준비는 수렴하고 확정된 효과만 퍼진다. 저자극 모드에서는 동적 조명을 끈다. */
export function castLight(strike: Strike, now: number, mix: Mix) {
  if (!strike.casting || mix.level <= 0.35 || now < strike.start || now >= strike.ready) return;
  const charge = now < strike.impactAt;
  if (!charge && !strike.burst) return;
  const t = charge ? (now - strike.start) / (strike.impactAt - strike.start)
    : (now - strike.impactAt) / (strike.ready - strike.impactAt);
  const center = strike.burst?.center ?? strike.origin;
  return {
    center, charge, t, tint: strike.burst?.tint ?? strike.cue?.[1] ?? 0xa684ff,
    intensity: Math.min(1.4, mix.level) * (charge ? 0.4 + 2.6 * t * t : 7 * (1 - t) ** 2),
    radius: charge ? 0.88 - 0.4 * t : 0.18 + 0.87 * (1 - (1 - t) ** 3),
  };
}

/** 공격당 하나의 반동과 국소 정지를 합성한다. 모든 값은 렌더링 전용이다. */
export function pose(strike: Strike, now: number, mix: Mix) {
  /** 끄기로 설정한 연출 채널의 움직임은 강도와 무관하게 0으로 둔다. */
  const amount = (key: Channel) => mix.off.includes(key) ? 0 : mix.level;
  const impact = now - strike.impactAt;
  const hit = strike.hits.length > 0 && impact >= 0;
  const stop = hit ? Math.min(120, stopMs[strike.family] * amount('stop')) : 0;
  const wind = strike.start === strike.impactAt ? 1 : Math.max(0, (now - strike.start) / (strike.impactAt - strike.start));
  const recovery = Math.min(1, Math.max(0, (impact - stop) / (strike.ready - strike.impactAt - stop)));
  const swing = wind < 0.55 ? -0.32 * Math.sin(wind * Math.PI / 1.1)
    : wind < 1 ? -0.32 + 1.32 * ((wind - 0.55) / 0.45) ** 2
    : (1 - recovery) ** 2 * Math.cos(recovery * 3.8);
  const impulse = hit ? Math.max(0, 1 - Math.max(0, impact - stop) / 170) ** 2 : 0;
  const reach = wind < 1 ? Math.max(0, (wind - .25) / .75) : 1 - recovery;
  return {
    // 헛손은 아래로 흘리고, 끊은 타격은 짧게 세운다. 저자극에서도 접촉 자세는 남긴다.
    follow: strike.melee === 'miss' ? -1 + recovery : strike.melee === 'interrupt' ? 1 - recovery : 0,
    flying: Boolean(strike.path),
    cue: strike.cue,
    reach: Math.sin(reach * Math.PI / 2) * Math.min(1, mix.level),
    spin: mix.level > .35 ? Math.min(wind, 1) + recovery : 0,
    swing: swing * Math.min(1.25, mix.level),
    kick: impulse * Math.min(1.5, amount('recoil')),
    shake: impulse * Math.min(1.5, amount('shake')) * 0.014,
    flinch: impulse * Math.min(1.5, amount('flinch')) * 0.16,
    count: hit && impact < 260 ? Math.min(32, Math.round((strike.melee ? 8 : 22) * amount('sparks'))) : 0,
    seconds: Math.max(0, impact / 1000),
  };
}
