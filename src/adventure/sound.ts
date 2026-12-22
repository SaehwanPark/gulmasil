import type { BowStage } from '../application/longbow.ts';
import type { Pattern } from '../application/barrage.ts';
import type { Cue } from './skillLight.ts';
import type { Coord } from '../engine/types.ts';
import { frequencies, type Mix, type Material, type Family } from './feel.ts';
import type { View } from './crypt.ts';

/** 북쪽 yaw=0, 오른쪽이 양수. 화면 중앙의 소리와 좌우 경고를 모두 남긴다. */
export function bearing(origin: Coord, source: Coord, yaw: number) {
  const x = source.x - origin.x, z = source.y - origin.y;
  return 0.82 * (x * Math.cos(yaw) + z * Math.sin(yaw)) / Math.max(1, Math.hypot(x, z));
}

/** 효과음을 끄면 저장 음량보다 무음을 우선한다. */
function level(mix: Mix) {
  return mix.off.includes('sound') ? 0 : mix.volume ?? Math.min(1.4, mix.level);
}

/** 한 번 만든 마찰음을 필터로 다듬는다. 엔진 난수열과 무관하다. */
function room(context: AudioContext) {
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * 4), context.sampleRate);
  const data = noise.getChannelData(0);
  let seed = 17;
  for (let i = 0; i < data.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    data[i] = seed / 2147483648;
  }
  const bus = context.createGain();
  const reflection = context.createDelay();
  reflection.delayTime.value = 0.078;
  const wet = context.createGain();
  wet.gain.value = 0.16;
  bus.connect(context.destination);
  bus.connect(reflection).connect(wet).connect(context.destination);
  const air = context.createBufferSource();
  air.buffer = noise;
  air.loop = true;
  const resonance = context.createBiquadFilter();
  resonance.type = 'bandpass';
  resonance.Q.value = 4;
  const ambience = context.createGain();
  ambience.gain.value = 0;
  air.connect(resonance).connect(ambience).connect(bus);
  air.start();
  return { context, noise, bus, resonance, ambience };
}

/** 사용자 제스처 후에만 시작한다. 짧은 반사음은 공유하고 배경 1개와 효과음 7개로 제한한다. */
export function createSound() {
  let space: ReturnType<typeof room> | undefined;
  let previousGain = 0;
  const voices = new Set<AudioScheduledSourceNode>();
  /** 시작·종료 주파수(Hz) 사이를 지정한 초 동안 변화시킨다. 초기화 전이나 동시 발음 한도에서는 생략한다. */
  function voice(hz: number, end: number, duration: number, gain: number, pan: number, type: OscillatorType | 'noise') {
    if (!space || voices.size >= 7 || gain <= 0) return;
    const { context, bus, noise } = space;
    const at = context.currentTime;
    const volume = context.createGain();
    const stereo = context.createStereoPanner();
    stereo.pan.value = pan;
    let source: AudioScheduledSourceNode;
    if (type === 'noise') {
      const sample = context.createBufferSource();
      sample.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(hz, at);
      filter.frequency.exponentialRampToValueAtTime(end, at + duration);
      sample.connect(filter).connect(volume);
      source = sample;
    } else {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(hz, at);
      oscillator.frequency.exponentialRampToValueAtTime(end, at + duration);
      oscillator.connect(volume);
      source = oscillator;
    }
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(gain, at + 0.006);
    volume.gain.exponentialRampToValueAtTime(gain * 0.002, at + duration);
    volume.connect(stereo).connect(bus);
    voices.add(source);
    source.onended = /** 재생이 끝난 음의 연결을 끊고 동시 발음 자리를 돌려준다. */ () => {
      voices.delete(source);
      source.disconnect();
      volume.disconnect();
      stereo.disconnect();
    };
    source.start(at);
    source.stop(at + duration);
  }
  let side = 1;
  return {
    /** 지정한 좌우 방향에서 잡음과 저음을 겹쳐 날갯짓을 낸다. */
    wings(mix: Mix, pan: number) {
      voice(980, 210, .31, level(mix) * .15, pan, 'noise');
      voice(245, 88, .23, level(mix) * .08, pan, 'triangle');
    },
    /** 사용자 입력 시 오디오 공간을 한 번 만들고 재개를 요청한다. 지원하지 않거나 생성에 실패하면 false다. */
    start() {
      if (!window.AudioContext) return false;
      try {
        space ??= room(new AudioContext());
        void space.context.resume().catch(/** 브라우저가 재개를 거부해도 플레이는 이어 간다. */ () => {});
        return true;
      } catch { return false; }
    },
    /** 공개 구역만 사용한다. 정지·종료 시 짧게 감쇠하고 재개 시 천천히 올린다. */
    environment(biome: View['biome'], mix: Mix, active: boolean) {
      if (!space) return;
      const { context, resonance, ambience } = space;
      const hz = { crypt: 164, fungal_cavern: 390, obsidian_sanctum: 94 }[biome];
      const gain = active ? level(mix) * 0.095 : 0;
      if (resonance.frequency.value !== hz) resonance.frequency.value = hz;
      if (gain === previousGain) return;
      previousGain = gain;
      ambience.gain.setTargetAtTime(gain, context.currentTime, gain ? 0.35 : 0.012);
    },
    /** 넓게 퍼지는 낮은 화음과 짧은 고음. 방향 고정 때는 두 패턴 모두 마찰음을 더한다. */
    barrage(mix: Mix, pattern: Pattern, locked: boolean) {
      const gain = level(mix) * .09;
      const hz = pattern === 'fan' ? 176 : 660;
      if (locked) voice(3100, 480, .11, gain * 1.8, 0, 'noise');
      voice(hz, hz * (locked ? .5 : 1.5), locked ? .14 : .37, gain, 0, 'triangle');
      if (pattern === 'fan') voice(264, 352, .36, gain, 0, 'sine');
    },
    /** 당길 때의 마찰음, 조준 확정의 높은 울림, 발사 순간 시위가 튕기는 소리. */
    longbow(mix: Mix, pan: number, stage: BowStage) {
      const gain = level(mix) * .1;
      if (stage === 'draw') {
        voice(510, 1270, .75, gain * 1.6, pan, 'noise');
        voice(184, 290, .68, gain * .72, pan, 'triangle');
      } else if (stage === 'lock') {
        voice(1570, 1430, .36, gain, pan, 'sine');
        voice(2355, 2145, .21, gain * .6, pan, 'sine');
      } else {
        voice(2450, 385, .21, gain * 1.8, pan, 'noise');
        voice(423, 82, .31, gain * 1.54, pan, 'triangle');
      }
    },
    /** 법구가 떠오르거나 떨어질 때는 긴 두 음을, 장벽에 부딪칠 때는 짧은 두 음을 낸다. */
    orb(mix: Mix, pan: number, stage: 'rise' | 'block' | 'fall') {
      const gain = level(mix) * .085;
      const [hz, end, duration] = stage === 'block' ? [1210, 1160, .26] as const :
        stage === 'rise' ? [290, 670, .62] as const : [520, 98, .68] as const;
      voice(hz, end, duration, gain, pan, 'sine');
      voice(hz * 1.48, end * 1.48, duration * .7, gain * .8, pan, 'triangle');
    },
    /** 칼자루의 금속음, 칼날의 마찰음, 지나가서 발을 딛는 저음을 각 시점의 방향으로 보낸다. */
    sword(mix: Mix, pan: number, stage: 'grip' | 'draw' | 'stop') {
      const gain = level(mix) * .11;
      if (stage === 'grip') {
        voice(1120, 1070, .46, gain, pan, 'sine');
        voice(1680, 1590, .26, gain * .55, pan, 'triangle');
      } else if (stage === 'draw') {
        voice(5400, 290, .37, gain * 2.6, pan, 'noise');
        voice(1300, 330, .24, gain, pan, 'triangle');
      } else {
        voice(157, 49, .32, gain * 1.65, pan, 'sine');
        voice(1060, 420, .21, gain * 1.45, pan, 'noise');
      }
    },
    /** 쳐내기 금속 공명음. 퍼펙트는 고음 울림, 일반 막기는 둔한 마찰음을 낸다. */
    deflect(mix: Mix, perfect = true) {
      const gain = level(mix) * (perfect ? .14 : .08);
      if (perfect) {
        voice(1860, 1420, .38, gain, 0, 'sine');
        voice(2790, 2240, .24, gain * .7, 0, 'triangle');
        voice(4200, 1800, .09, gain * 1.5, 0, 'noise');
      } else {
        voice(920, 610, .16, gain, 0, 'triangle');
        voice(2200, 900, .08, gain * 1.2, 0, 'noise');
      }
    },
    /** 방패 저스트 디펜스의 묵직한 철 공명음. */
    justGuard(mix: Mix, perfect = true) {
      const gain = level(mix) * (perfect ? .15 : .09);
      if (perfect) {
        voice(220, 110, .42, gain * 1.5, 0, 'sine');
        voice(680, 490, .28, gain, 0, 'triangle');
        voice(1900, 620, .11, gain * 1.3, 0, 'noise');
      } else {
        voice(180, 95, .2, gain, 0, 'sine');
        voice(880, 420, .1, gain, 0, 'noise');
      }
    },
    /** 고속 연속베기의 타격별 가벼운 상승음. */
    flurry(mix: Mix, step = 0) {
      const gain = level(mix) * .08;
      const hz = 520 + step * 110;
      voice(hz * 2.8, hz, .11, gain * 1.8, 0, 'noise');
      voice(hz, hz * .65, .09, gain * .9, 0, 'triangle');
    },
    /** 돌진 질주 순간 공기를 가르는 마찰음과 짧은 착지 저음. */
    dash(mix: Mix, finisher = false) {
      const gain = level(mix) * (finisher ? .14 : .11);
      voice(finisher ? 4200 : 3400, 320, finisher ? .26 : .2, gain * 2.2, 0, 'noise');
      voice(finisher ? 180 : 220, 62, .18, gain * 1.35, 0, 'sine');
      voice(finisher ? 1240 : 980, 460, .14, gain * .7, 0, 'triangle');
    },
    /** 보복으로 시선이 바뀌는 위치에서 짧은 두 음을 교차시킨다. */
    retaliation(mix: Mix, pan: number) {
      voice(215, 440, .18, level(mix) * .09, pan, 'sine');
      voice(520, 155, .32, level(mix) * .08, pan, 'triangle');
    },
    /** 서로 다른 세 주파수를 함께 감쇠시켜 종소리를 만든다. */
    bell(mix: Mix) {
      for (const hz of [392, 784, 1180]) voice(hz, hz * .99, 1.6, level(mix) * .06, 0, 'sine');
    },
    /** 이미 재생 중인 효과음이 많으면 발소리를 생략하고 재생할 때만 좌우를 번갈아 쓴다. */
    step(biome: View['biome'], mix: Mix) {
      if (voices.size > 4 || !level(mix)) return;
      side *= -1;
      const surface = { crypt: 1800, fungal_cavern: 780, obsidian_sanctum: 2800 }[biome];
      const pan = side * 0.13;
      voice(126 + side * 9, 54, 0.16, level(mix) * 0.053, pan, 'sine');
      voice(surface, 320, 0.19, level(mix) * 0.14, pan, 'noise');
    },
    /** 준비 마찰음과 성공 시의 본음을 분리한다. 빗나가면 충돌음을 내지 않는다. */
    skill([action, , hz]: Cue, mix: Mix, release: boolean, pan = 0) {
      const gain = .083 * level(mix);
      if (!gain) return;
      const metal = action === 'bash' || action === 'guard' || action === 'hammer' || action === 'throw';
      const bow = action === 'arrow' || action === 'pierce' || action === 'volley' || action === 'dart';
      const chime = action === 'heal' || action === 'barrier' || action === 'focus';
      if (!release) {
        voice(hz, hz * (action === 'throw' ? 4 : bow ? 1.35 : 2), .24, gain * .65, pan, chime ? 'sine' : 'noise');
        if (action === 'throw' || action === 'spin') voice(hz * 2, hz / 2, .29, gain * .5, pan, 'triangle');
        return;
      }
      if (metal) {
        voice(hz * 3, hz * 2.8, .26, gain, pan, 'triangle');
        voice(155, 46, .17, gain * 1.5, pan, 'sine');
      } else if (chime) {
        voice(hz, hz * 1.5, .36, gain, pan, 'sine');
        voice(hz * 1.5, hz * 2, .42, gain * .6, pan, 'sine');
      } else {
        voice(hz, hz * (bow ? .21 : .48), bow ? .115 : .29, gain, pan, 'triangle');
        voice(hz * 5, hz * .52, action === 'storm' ? .43 : .21, gain * 1.6, pan, 'noise');
        if (action === 'volley') for (const side of [-1, 1]) voice(hz + side * 85, 180, .18, gain * .6, side * .55, 'triangle');
      }
    },
    /** 대상 재질이 없으면 동작음만 내고, 명중 시에는 처치·중단 여부에 따라 재질음의 끝을 바꾼다. */
    play(family: Family, mix: Mix, target?: Material, pan = 0, result?: 'kill' | 'interrupt') {
      const gain = 0.06 * level(mix);
      const hz = { sword: 350, dagger: 540, katana: 460, heavy: 170, bow: 690, spell: 440 }[family];
      if (!target) {
        voice(hz * 4, hz, 0.21, gain * 2, pan, 'noise');
        return voice(hz, family === 'spell' ? hz * 2 : hz / 3, 0.16, gain * 0.65, pan, 'triangle');
      }
      const freq = frequencies[target];
      const interrupted = result === 'interrupt';
      voice(freq, freq * (result === 'kill' ? 1.6 : interrupted ? .24 : .72),
        interrupted ? .16 : target === 'metal' ? .28 : .1, gain, pan, 'triangle');
      voice(hz / 2, 48, family === 'heavy' ? 0.26 : 0.15, gain * 1.6, pan, 'sine');
      voice(freq * 5, freq, 0.13, gain * 3.5, pan, 'noise');
    },
    /** 실제 헛손질에만 재질음 없이 짧은 바람 소리를 남긴다. */
    whiff(mix: Mix) {
      voice(1600, 360, .13, .09 * level(mix), .2, 'noise');
    },
    /** 오디오 컨텍스트가 만들어졌으면 비동기 종료를 요청한다. */
    dispose() { void space?.context.close(); },
  };
}
