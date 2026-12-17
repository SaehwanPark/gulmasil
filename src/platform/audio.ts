import type { GameEvent } from '../engine/index.ts';

const MUTE_STORAGE_KEY = 'gulmasil:muted';

export type SoundEffectKind =
  | 'move'
  | 'attack'
  | 'hit'
  | 'death'
  | 'level_up'
  | 'skill'
  | 'pickup'
  | 'stairs'
  | 'victory'
  | 'defeat';

/** 브라우저 localStorage에서 음소거 설정을 읽어옵니다. */
export function loadMutePreference(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/** 음소거 설정을 브라우저 localStorage에 저장합니다. */
export function saveMutePreference(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? 'true' : 'false');
  } catch {
    // 무시
  }
}

/**
 * Web Audio API 기반 경량 프로시저럴 사운드 합성기.
 * 외부 오디오 애셋 없이 브라우저 제스처 이후 안전하게 효과음을 재생합니다.
 */
export class SoundController {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private lastPlayedAt = new Map<SoundEffectKind, number>();

  /** 저장된 음소거 설정이나 지정한 초기값을 적용한다. 오디오 장치는 첫 재생까지 열지 않는다. */
  constructor(initialMuted = loadMutePreference()) {
    this.muted = initialMuted;
  }

  /** 저장소를 다시 읽지 않고 현재 재생에 적용할 음소거 여부를 알려 준다. */
  public isMuted(): boolean {
    return this.muted;
  }

  /** 음소거를 즉시 반영하고 브라우저에 설정 저장을 시도한다. */
  public setMuted(muted: boolean): void {
    this.muted = muted;
    saveMutePreference(muted);
  }

  /** 음소거 또는 미지원 환경이면 null을 반환한다. 필요할 때만 장치를 열고 중단된 장치에 재개를 요청한다. */
  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** 효과음을 합성해 예약한다. 같은 종류의 40ms 이내 반복을 억제하며 게임 시계에는 관여하지 않는다. */
  public play(kind: SoundEffectKind): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prevMs = this.lastPlayedAt.get(kind) ?? 0;
    if (nowMs - prevMs < 40) return;
    this.lastPlayedAt.set(kind, nowMs);

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    switch (kind) {
      case 'move':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.04);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        osc.start(now);
        osc.stop(now + 0.045);
        break;
      case 'attack':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.09);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.095);
        break;
      case 'hit':
        osc.type = 'square';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(65, now + 0.07);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.start(now);
        osc.stop(now + 0.075);
        break;
      case 'death':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      case 'level_up':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(554, now + 0.07);
        osc.frequency.setValueAtTime(659, now + 0.14);
        osc.frequency.setValueAtTime(880, now + 0.21);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.start(now);
        osc.stop(now + 0.35);
        break;
      case 'skill':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(360, now);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      case 'pickup':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(720, now + 0.06);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      case 'stairs':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.18);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
        break;
      case 'victory':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(554, now + 0.1);
        osc.frequency.setValueAtTime(659, now + 0.2);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.start(now);
        osc.stop(now + 0.37);
        break;
      case 'defeat':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.35);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.36);
        break;
    }
  }

  /** 발생한 도메인 이벤트 목록에 맞춰 대표적인 효과음 하나를 재생합니다. */
  public playForEvents(events: readonly GameEvent[]): void {
    if (this.muted || events.length === 0) return;
    if (events.some(/** 탈출 승리가 한 번이라도 있으면 다른 소리보다 우선한다. */ (e) => e.type === 'victory_escaped')) {
      this.play('victory');
    } else if (events.some(/** 패배가 확정되면 피격이나 사망음 대신 패배음을 고른다. */ (e) => e.type === 'defeat_slain')) {
      this.play('defeat');
    } else if (events.some(/** 한 번의 처리로 여러 레벨을 올려도 성장음을 한 번만 낸다. */ (e) => e.type === 'leveled_up')) {
      this.play('level_up');
    } else if (events.some(/** 층 전환이 있으면 일반 이동음보다 우선한다. */ (e) => e.type === 'floor_changed')) {
      this.play('stairs');
    } else if (events.some(/** 처치 사건이 있으면 그 원인이 된 타격음보다 우선한다. */ (e) => e.type === 'actor_died')) {
      this.play('death');
    } else if (events.some(/** 기술 사용과 피해가 함께 발생하면 기술음을 택한다. */ (e) => e.type === 'skill_used')) {
      this.play('skill');
    } else if (
      events.some(
        /** 플레이어가 맞거나 지형이 발동하면 피격음을 재생한다. */
        (e) =>
          (e.type === 'attacked' && e.targetId === 'player') ||
          e.type === 'terrain_triggered',
      )
    ) {
      this.play('hit');
    } else if (events.some(/** 앞선 조건에 해당하지 않은 공격을 일반 타격음으로 알린다. */ (e) => e.type === 'attacked')) {
      this.play('attack');
    } else if (
      events.some(
        /** 일반 습득과 유물 회수에 같은 효과음을 쓴다. */
        (e) => e.type === 'item_picked_up' || e.type === 'relic_collected',
      )
    ) {
      this.play('pickup');
    } else if (events.some(/** 더 우선하는 사건이 없을 때만 발걸음 소리를 낸다. */ (e) => e.type === 'moved')) {
      this.play('move');
    }
  }
}
