import { tr } from '../i18n/presentation.ts';
import { z } from 'zod';
import type { Mix } from './feel.ts';

const storageKey = 'gulmasil:adventure:options:v1';
const legacy = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyT', 'KeyE', 'KeyI', 'KeyO', 'KeyR', 'KeyP'] as const;
export const combatKeys = ['KeyQ', 'KeyG', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'] as const;
const added = ['KeyK', ...combatKeys] as const;
export const actions = [...legacy, ...added, 'KeyM'] as const;
export type Action = typeof actions[number];
export const labels: Record<Action, string> = {
  KeyM: tr('큰 전장 지도'), KeyW: tr('전진'), KeyA: tr('좌'), KeyS: tr('후진'), KeyD: tr('우'), KeyF: tr('근접'), KeyT: tr('사격'), KeyE: tr('조사'),
  KeyI: tr('가방'), KeyK: tr('기술'), KeyQ: tr('좌클릭 기술'), KeyG: tr('우클릭 기술'),
  KeyZ: tr('단축 기술 1'), KeyX: tr('단축 기술 2'), KeyC: tr('단축 기술 3'), KeyV: tr('단축 기술 4'), KeyO: tr('탐색'), KeyR: tr('휴식'), KeyP: tr('정지'),
};
const schema = z.strictObject({
  sneak: z.string().regex(/^(Shift|Key[A-Z])$/).default('Shift'),
  jump: z.string().regex(/^(Space|Key[A-Z])$/).default('Space'),
  keys: z.record(z.enum(actions), z.string().regex(/^Key[A-Z]$/))
    .refine(keys => new Set(Object.values(keys)).size === actions.length),
  sensitivity: z.number().min(0.25).max(3), fov: z.number().int().min(55).max(95),
  volume: z.number().min(0).max(1), reduced: z.boolean(), shake: z.boolean(), particles: z.boolean(),
  bob: z.boolean(), flash: z.boolean(),
}).refine(value => value.sneak !== value.jump &&
  !Object.values(value.keys).some(key => key === value.jump || key === value.sneak));
export type Options = z.infer<typeof schema>;

export function defaults(reduced: boolean): Options {
  return schema.parse({
    keys: Object.fromEntries(actions.map(code => [code, code])),
    sensitivity: 1, fov: 72, volume: 0.7, reduced, shake: true, particles: true, bob: false, flash: true,
  });
}

/** 이전 설정의 물리 키와 점프를 먼저 확보한 뒤, 남은 글자만 새 입력에 사용한다. */
export function parseOptions(value: unknown): Options {
  const old = z.object({ keys: z.record(z.enum(legacy), z.string()), jump: z.string().optional() }).passthrough().safeParse(value);
  if (!old.success) {
    const previous = z.object({ keys: z.record(z.enum([...legacy, ...added]), z.string()) }).passthrough().safeParse(value);
    if (!previous.success) return schema.parse(value);
    const used = new Set([...Object.values(previous.data.keys), previous.data.jump, previous.data.sneak]);
    const key = Array.from('MABCDEFGHIJKLMNOPQRSTUVWXYZ', letter => 'Key' + letter).find(code => !used.has(code));
    return schema.parse({ ...previous.data, keys: { ...previous.data.keys, KeyM: key } });
  }
  const used = new Set([...Object.values(old.data.keys), old.data.jump, old.data.sneak]);
  const keys: Record<string, string> = { ...old.data.keys };
  const spare = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', letter => 'Key' + letter)
    .filter(key => key !== 'KeyM' && !added.some(code => code === key) && !used.has(key));
  for (const code of [...added, 'KeyM']) {
    const key = used.has(code) ? spare.shift() : code;
    if (key) keys[code] = key;
  }
  return schema.parse({ ...old.data, keys });
}

export function loadOptions(reduced: boolean): Options {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return parseOptions(JSON.parse(raw));
  } catch { /* 손상된 값이나 저장소 차단은 게임 진입을 막지 않는다. */ }
  return defaults(reduced);
}

export function storeOptions(options: Options) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(schema.parse(options)));
    return true;
  } catch { return false; }
}

export function keyName(options: Options, code: Action) {
  return options.keys[code].slice(3);
}

/** 중복 지정은 서로 교환한다. 모든 행동에 항상 한 개의 키가 남는다. */
export function rebind(options: Options, action: Action, code: string): Options {
  const other = actions.find(key => options.keys[key] === code);
  const keys = { ...options.keys };
  if (other) keys[other] = keys[action];
  keys[action] = code;
  return schema.parse({ ...options, keys, jump: code === options.jump ? 'Space' : options.jump,
    sneak: code === options.sneak ? 'Shift' : options.sneak });
}

export function inputCode(options: Options, physical: string) {
  if (!/^Key[A-Z]$/.test(physical)) return physical;
  return actions.find(key => options.keys[key] === physical) ?? '';
}

export function effectMix(settings: Options): Mix {
  return {
    level: settings.reduced ? 0.35 : 1, volume: settings.volume,
    off: [
      ...(!settings.flash || settings.reduced ? ['flash' as const] : []),
      ...(!settings.shake || settings.reduced ? ['shake' as const] : []),
      ...(!settings.particles || settings.reduced ? ['sparks' as const] : []),
      ...(settings.reduced ? ['stop' as const] : []),
    ],
  };
}
