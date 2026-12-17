import { expect, it } from 'vitest';
import { actions, defaults, effectMix, inputCode, parseOptions, rebind } from '../src/adventure/options.ts';

it('바꾼 키의 원래 동작을 중복 실행하지 않으며 모든 동작과 탈출 키를 유지한다',
  /** 키 재배정 이후에도 모든 동작을 한 번씩 실행할 수 있고 탈출 키는 유지돼야 한다. */
  () => {
    const changed = rebind(rebind(defaults(false), 'KeyP', 'KeyI'), 'KeyI', 'KeyJ');
    expect(actions.map(
      /** 변경된 실제 키에서 원래 동작 코드를 역으로 찾는다. */
      key => inputCode(changed, changed.keys[key]))).toEqual(actions);
    expect(inputCode(changed, 'KeyP')).toBe('');
    expect(inputCode(changed, 'Escape')).toBe('Escape');
    expect(inputCode(changed, 'Space')).toBe('Space');
  });

it('동작 감소는 흔들림·입자·타격 정지를 끄고 음량 설정을 보존한다',
  /** 동작 감소가 시각 효과만 제한하고 별도 음량 설정을 유지하는지 본다. */
  () => {
    const mix = effectMix({ ...defaults(true), volume: 0 });
    expect(mix.off).toEqual(expect.arrayContaining(['shake', 'sparks', 'stop']));
    expect(mix.volume).toBe(0);
  });

it('기존 K·Z 재지정과 점프를 보존하고 새 입력은 빈 글자로 옮긴다',
  /** K·Z 사용자 배정과 점프를 보존한 채 새 입력을 이전한다. */
  () => {
    const keys = { KeyW: 'KeyK', KeyA: 'KeyA', KeyS: 'KeyS', KeyD: 'KeyD', KeyF: 'KeyZ', KeyT: 'KeyT',
      KeyE: 'KeyE', KeyI: 'KeyI', KeyO: 'KeyO', KeyR: 'KeyR', KeyP: 'KeyP' };
    const options = parseOptions({ ...defaults(true), keys, jump: 'KeyG', volume: .3 });
    expect(options).toMatchObject({ keys, jump: 'KeyG', volume: .3, reduced: true });
    expect(actions.map(
      /** 이관한 각 키로 접근 가능한 동작을 대조한다. */
      key => inputCode(options, options.keys[key]))).toEqual(actions);
    expect(parseOptions(options)).toEqual(options);
  });

it('기존 M 지정과 잠행 키를 유지하며 큰 지도에 빈 키를 배정한다',
  /** 이미 사용한 M과 잠행 키를 건드리지 않고 큰 지도 키를 정해야 한다. */
  () => {
    const { KeyM, ...keys } = defaults(false).keys;
    const restored = parseOptions({ ...defaults(false), keys: { ...keys, KeyW: KeyM }, sneak: 'KeyB' });
    expect(inputCode(restored, 'KeyM')).toBe('KeyW');
    expect(restored.sneak).toBe('KeyB');
    expect(inputCode(restored, restored.keys.KeyM)).toBe('KeyM');
  });
