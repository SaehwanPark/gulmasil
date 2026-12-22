import type { MeleeCue } from './contact.ts';
import { projectilePath } from '../application/projectile.ts';
import { position, type Walks } from './walk.ts';
import { skillCue, type Cue } from './skillLight.ts';
import type { observeExperimentalClock } from '../application/experimentalClock.ts';

type Frame = ReturnType<typeof observeExperimentalClock>;
type Enemy = Frame['observation']['visibleEnemies'][number];
type SkillAoe = Frame['observation']['skills'][number]['aoe'];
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

export interface StrikeHit {
  readonly targetId: string;
  readonly pos: Enemy['pos'];
  readonly damage: number;
  readonly count: number;
  readonly killed: boolean;
}

export interface DashMotion {
  readonly from: Enemy['pos'];
  readonly to?: Enemy['pos'] | undefined;
  readonly previewTo: Enemy['pos'];
  readonly yaw: number;
  readonly maxDistance: number;
}

export type DashPreviewFn = (
  skillId: string,
  yaw: number,
) => { readonly previewTo: Enemy['pos']; readonly maxDistance: number } | undefined;

export type Strike = Attack & {
  readonly skillId?: string | undefined;
  readonly aoe?: SkillAoe | undefined;
  readonly range?: number | undefined;
  readonly delivery?: string | undefined;
  readonly dash?: DashMotion | undefined;
  readonly hitEvents?: readonly StrikeHit[] | undefined;
  readonly cue?: Cue | undefined;
  readonly path?: ReturnType<typeof projectilePath>;
  readonly melee?: MeleeCue;
  readonly casting: boolean;
  readonly burst?: { readonly center: Enemy['pos']; readonly tint: number };
  readonly ready: number;
  readonly hits: readonly Enemy[];
  readonly origin: Enemy['pos'];
}

export const DASH_GLIDE_MS = 165;
const stopMs = { sword: 55, dagger: 30, katana: 42, heavy: 90, bow: 26, spell: 80 };
export const guardStopMs = { deflect: 95, shield: 110 } as const;
export const colors = { sword: 0xffce73, dagger: 0xadefff, katana: 0xdbeeff, heavy: 0xffaa52, bow: 0xffe89c, spell: 0xff682a };
export const frequencies = { bone: 760, metal: 1280, organic: 220, stone: 410, slime: 145, ethereal: 940 };

/** 공개된 시전과 피해 사건만 연출한다. 사망한 적은 직전 공개 위치를 사용한다. */
export function strikeAt(
  before: Frame,
  after: Frame,
  active?: Strike,
  walks?: Walks,
  dashPreview?: DashPreviewFn,
): Strike | undefined {
  const { attack, observation: view } = after;
  const shot = after.shot;
  if (shot && shot.at !== before.shot?.at) {
    const { origin, height, distance, yaw, pitch, at } = shot;
    const recent = view.recentEvents.slice(Math.max(0, view.recentEvents.length - (after.eventCount - before.eventCount)));
    const hits = recent.flatMap(
      /** 새로 발사한 화살의 공개 공격 기록을 직전 관찰의 개체와 연결한다. */
      event => event.type === 'attacked' && event.attackerId === view.player.id
        ? before.observation.visibleEnemies.filter(
          /** 발사 전에 보였던 적만 타격 연출에 추가한다. */
          e => e.id === event.targetId) : []);
    const hitEvents = collectHitEvents(recent, view, before.observation, walks, at);
    return { family: 'bow', origin, hits, hitEvents, targetId: undefined, casting: false, start: at, impactAt: at, ready: after.playerReadyAt,
      aim: { kind: 'aim', attack: 'shoot', yaw, pitch },
      path: { origin, height, distance, dx: Math.sin(yaw), dy: -Math.cos(yaw), slope: Math.tan(pitch), impacts: [], targets: [], coreId: undefined } };
  }
  if (attack) {
    const skillId = after.pendingSkill;
    const cue = skillId ? skillCue(skillId) : undefined;
    const skillDef = skillId ? view.skills.find(/** 공개 기술 목록에서 연출에 쓸 범위와 사거리를 읽는다. */ s => s.id === skillId) : undefined;
    const yaw = 'aim' in attack && attack.aim ? attack.aim.yaw : undefined;
    const preview = skillId && yaw !== undefined ? dashPreview?.(skillId, yaw) : undefined;
    const dash: DashMotion | undefined = preview && yaw !== undefined
      ? { from: view.position, previewTo: preview.previewTo, yaw, maxDistance: preview.maxDistance }
      : undefined;
    const guardBurst = active && active.start === attack.start && active.impactAt === attack.impactAt && view.guard && cue
      ? { center: view.position, tint: cue[1] }
      : undefined;
    return { ...attack,
      ...(skillId && { skillId }),
      ...(skillDef?.aoe && { aoe: skillDef.aoe }),
      ...(skillDef && { range: skillDef.range }),
      ...(skillDef?.delivery && { delivery: skillDef.delivery }),
      ...(dash && { dash }),
      path: 'aim' in attack && attack.aim ? projectilePath(view, attack.aim) : undefined,
      cue,
      casting: skillId !== undefined,
      ...(guardBurst && { burst: guardBurst }),
      ready: view.guard && !guardBurst ? view.guard.endsAt : after.playerReadyAt,
      hits: [],
      origin: view.position };
  }
  if (!active || after.timeMs >= active.ready || before.observation.currentFloor !== view.currentFloor) return undefined;
  if (!before.attack) return active;
  if (after.timeMs < active.impactAt) return undefined;
  const events = after.eventCount > before.eventCount
    ? view.recentEvents.slice(Math.max(0, view.recentEvents.length - (after.eventCount - before.eventCount)))
    : [];
  const hits: Enemy[] = [];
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
  const hitEvents = collectHitEvents(events, view, before.observation, walks, active.impactAt);
  const dash = active.dash ? { ...active.dash, to: view.position } : undefined;
  const baseStrike: Strike = {
    ...active,
    hits,
    hitEvents,
    ...(dash && { dash }),
  };
  const used = events.find(
    /** 플레이어가 사용한 기술의 색과 폭발 중심을 결정할 사건을 찾는다. */
    e => e.type === 'skill_used' && e.actorId === view.player.id);
  if (used?.type === 'skill_used') {
    const center = before.pendingCast?.kind === 'cast' ? before.pendingCast.target
      : active.aoe?.shape === 'around_self' ? active.origin
      : used.targetPos ?? active.origin;
    return { ...baseStrike, burst: { center, tint: skillCue(used.skillId)?.[1] ?? 0xcb97ff } };
  }
  // 다수 타격으로 최근 사건 창에서 발동이 밀려난 경우에도 확정된 지점은 보존한다.
  const cast = before.pendingCast;
  if (cast && after.lastRangedOutcome?.outcome === 'resolved') {
    const center = cast.kind === 'cast' ? cast.target : active.origin;
    return { ...baseStrike, burst: { center, tint: active.cue?.[1] ?? 0xcb97ff } };
  }
  return baseStrike;
}

/** 공개된 공격 사건들을 대상별로 합산해 다단 타격·광역 피해를 표시용으로 정리한다. */
function collectHitEvents(
  events: Frame['observation']['recentEvents'],
  view: Frame['observation'],
  prior: Frame['observation'],
  walks: Walks | undefined,
  impactAt: number,
): StrikeHit[] {
  const byTarget = new Map<string, { pos: Enemy['pos']; damage: number; count: number; killed: boolean }>();
  const died = new Set(events.flatMap(
    /** 같은 틱에 플레이어가 처치한 대상 ID를 모은다. */
    e => e.type === 'actor_died' && e.byActorId === view.player.id ? [e.actorId] : []));
  for (const event of events) {
    if (event.type !== 'attacked' || event.damage <= 0 || event.attackerId !== view.player.id) continue;
    const existing = byTarget.get(event.targetId);
    if (existing) {
      existing.damage += event.damage;
      existing.count += 1;
      existing.killed = existing.killed || event.targetHpAfter === 0 || died.has(event.targetId);
      continue;
    }
    const enemy = view.visibleEnemies.find(/** 현재 보이는 적 위치를 먼저 사용한다. */ e => e.id === event.targetId) ??
      prior.visibleEnemies.find(/** 처치되어 사라진 적은 직전 공개 위치를 쓴다. */ e => e.id === event.targetId);
    if (!enemy) continue;
    const walk = walks?.get(enemy.id);
    byTarget.set(event.targetId, {
      pos: walk ? position(walk, impactAt) : enemy.pos,
      damage: event.damage,
      count: 1,
      killed: event.targetHpAfter === 0 || died.has(event.targetId),
    });
  }
  return Array.from(byTarget, /** 대상 ID별 합산 타격을 배열로 변환한다. */ ([targetId, entry]) => ({ targetId, ...entry }));
}

export interface DashCameraPose {
  readonly x: number;
  readonly y: number;
  readonly eyeOffset: number;
  readonly fovDelta: number;
  readonly roll: number;
  readonly progress: number;
  readonly gliding: boolean;
}

/** 돌진 준비(응축)와 돌진 질주(고속 보간·시야각 펀치) 카메라 자세를 계산한다. */
export function dashCameraPose(strike: Strike | undefined, now: number, mix: Mix): DashCameraPose | undefined {
  const dash = strike?.dash;
  if (!strike || !dash || now < strike.start || now >= strike.ready) return undefined;
  const reduced = mix.level <= 0.35;
  const noShake = mix.off.includes('shake') || reduced;
  if (now < strike.impactAt) {
    const t = Math.min(1, Math.max(0, (now - strike.start) / Math.max(1, strike.impactAt - strike.start)));
    const coil = t * t;
    return {
      x: dash.from.x,
      y: dash.from.y,
      eyeOffset: reduced ? 0 : -0.06 * coil,
      fovDelta: noShake ? 0 : -4 * coil * Math.min(1.2, mix.level),
      roll: 0,
      progress: t,
      gliding: false,
    };
  }
  const to = dash.to;
  if (!to) return undefined;
  const elapsed = now - strike.impactAt;
  if (elapsed >= DASH_GLIDE_MS) return undefined;
  const t = Math.min(1, Math.max(0, elapsed / DASH_GLIDE_MS));
  // 초반 폭발 가속 후 목표 앞에서 날카롭게 정지하는 ease-out quartic.
  const eased = 1 - (1 - t) ** 4;
  const dist = Math.hypot(to.x - dash.from.x, to.y - dash.from.y);
  const scale = dist < 0.05 ? 0.35 : Math.min(1.15, dist / 2.6);
  return {
    x: reduced ? to.x : dash.from.x + (to.x - dash.from.x) * eased,
    y: reduced ? to.y : dash.from.y + (to.y - dash.from.y) * eased,
    eyeOffset: reduced ? 0 : -0.085 * (1 - eased),
    fovDelta: noShake ? 0 : 11.5 * scale * Math.sin(Math.PI * t ** 0.72) * Math.min(1.2, mix.level),
    roll: noShake ? 0 : -0.032 * scale * Math.sin(Math.PI * t),
    progress: t,
    gliding: true,
  };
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
