import { z } from 'zod';
import type { Mix } from './feel.ts';

const storageKey = 'gulmasil:adventure:options:v1';
export const actions = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyT', 'KeyE', 'KeyI', 'KeyO', 'KeyR', 'KeyP'] as const;
export type Action = typeof actions[number];
export const labels: Record<Action, string> = {
  KeyW: '전진', KeyA: '좌', KeyS: '후진', KeyD: '우', KeyF: '근접', KeyT: '사격', KeyE: '조사',
  KeyI: '가방·기술', KeyO: '탐색', KeyR: '휴식', KeyP: '정지',
};
const schema = z.strictObject({
  jump: z.string().regex(/^(Space|Key[A-Z])$/).default('Space'),
  keys: z.record(z.enum(actions), z.string().regex(/^Key[A-Z]$/))
    .refine(keys => new Set(Object.values(keys)).size === actions.length),
  sensitivity: z.number().min(0.25).max(3), fov: z.number().int().min(55).max(95),
  volume: z.number().min(0).max(1), reduced: z.boolean(), shake: z.boolean(), particles: z.boolean(),
  bob: z.boolean(), flash: z.boolean(),
}).refine(value => !Object.values(value.keys).includes(value.jump));
export type Options = z.infer<typeof schema>;

export function defaults(reduced: boolean): Options {
  return schema.parse({
    keys: Object.fromEntries(actions.map(code => [code, code])),
    sensitivity: 1, fov: 72, volume: 0.7, reduced, shake: true, particles: true, bob: false, flash: true,
  });
}

export function loadOptions(reduced: boolean): Options {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return schema.parse(JSON.parse(raw));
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
  return schema.parse({ ...options, keys, jump: code === options.jump ? 'Space' : options.jump });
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
