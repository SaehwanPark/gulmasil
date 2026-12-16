import { expect, it } from 'vitest';
import { actions, defaults, effectMix, inputCode, parseOptions, rebind } from '../src/adventure/options.ts';

it('바꾼 키의 원래 동작을 중복 실행하지 않으며 모든 동작과 탈출 키를 유지한다', () => {
  const changed = rebind(rebind(defaults(false), 'KeyP', 'KeyI'), 'KeyI', 'KeyJ');
  expect(actions.map(key => inputCode(changed, changed.keys[key]))).toEqual(actions);
  expect(inputCode(changed, 'KeyP')).toBe('');
  expect(inputCode(changed, 'Escape')).toBe('Escape');
  expect(inputCode(changed, 'Space')).toBe('Space');
});

it('동작 감소는 흔들림·입자·타격 정지를 끄고 음량 설정을 보존한다', () => {
  const mix = effectMix({ ...defaults(true), volume: 0 });
  expect(mix.off).toEqual(expect.arrayContaining(['shake', 'sparks', 'stop']));
  expect(mix.volume).toBe(0);
});

it('기존 K·Z 재지정과 점프를 보존하고 새 입력은 빈 글자로 옮긴다', () => {
  const keys = { KeyW: 'KeyK', KeyA: 'KeyA', KeyS: 'KeyS', KeyD: 'KeyD', KeyF: 'KeyZ', KeyT: 'KeyT',
    KeyE: 'KeyE', KeyI: 'KeyI', KeyO: 'KeyO', KeyR: 'KeyR', KeyP: 'KeyP' };
  const options = parseOptions({ ...defaults(true), keys, jump: 'KeyG', volume: .3 });
  expect(options).toMatchObject({ keys, jump: 'KeyG', volume: .3, reduced: true });
  expect(actions.map(key => inputCode(options, options.keys[key]))).toEqual(actions);
  expect(parseOptions(options)).toEqual(options);
});

it('기존 M 지정과 잠행 키를 유지하며 큰 지도에 빈 키를 배정한다', () => {
  const { KeyM, ...keys } = defaults(false).keys;
  const restored = parseOptions({ ...defaults(false), keys: { ...keys, KeyW: KeyM }, sneak: 'KeyB' });
  expect(inputCode(restored, 'KeyM')).toBe('KeyW');
  expect(restored.sneak).toBe('KeyB');
  expect(inputCode(restored, restored.keys.KeyM)).toBe('KeyM');
});
