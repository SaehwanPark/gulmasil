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
    .refine(
      /** 모든 일반 행동이 서로 다른 물리 키를 사용하도록 검증한다. */
      keys => new Set(Object.values(keys)).size === actions.length),
  sensitivity: z.number().min(0.25).max(3), fov: z.number().int().min(55).max(95),
  volume: z.number().min(0).max(1), reduced: z.boolean(), shake: z.boolean(), particles: z.boolean(),
  bob: z.boolean(), flash: z.boolean(),
}).refine(/** 점프와 잠행은 서로 또는 일반 조작과 겹칠 수 없다. */ value => value.sneak !== value.jump &&
  !Object.values(value.keys).some(
    /** 일반 키 중 점프나 잠행 키로 이미 쓰이는 값을 찾는다. */
    key => key === value.jump || key === value.sneak));
export type Options = z.infer<typeof schema>;

/** 시스템의 동작 감소 선호로 검증된 초기 조작과 효과 설정을 만든다. */
export function defaults(reduced: boolean): Options {
  return schema.parse({
    keys: Object.fromEntries(actions.map(/** 기본 행동 코드와 실제 키를 같은 값으로 시작한다. */ code => [code, code])),
    sensitivity: 1, fov: 72, volume: 0.7, reduced, shake: true, particles: true, bob: false, flash: true,
  });
}

/**
 * 이전 설정의 물리 키와 점프를 먼저 확보한 뒤, 남은 글자만 새 입력에 사용한다.
 * @throws ZodError - 이관 후에도 현재 설정 스키마를 만족하지 못한 경우.
 */
export function parseOptions(value: unknown): Options {
  const old = z.object({ keys: z.record(z.enum(legacy), z.string()), jump: z.string().optional() }).passthrough().safeParse(value);
  if (!old.success) {
    const previous = z.object({ keys: z.record(z.enum([...legacy, ...added]), z.string()) }).passthrough().safeParse(value);
    if (!previous.success) return schema.parse(value);
    const used = new Set([...Object.values(previous.data.keys), previous.data.jump, previous.data.sneak]);
    const key = Array.from('MABCDEFGHIJKLMNOPQRSTUVWXYZ',
      /** 이전 형식에 없던 지도 키를 M부터 우선 탐색한다. */
      letter => 'Key' + letter).find(/** 점프·잠행을 포함해 이미 배정된 키를 피한다. */ code => !used.has(code));
    return schema.parse({ ...previous.data, keys: { ...previous.data.keys, KeyM: key } });
  }
  const used = new Set([...Object.values(old.data.keys), old.data.jump, old.data.sneak]);
  const keys: Record<string, string> = { ...old.data.keys };
  const spare = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    /** 기존 배정을 지키면서 새 입력에 쓸 문자 키 목록을 만든다. */
    letter => 'Key' + letter)
    .filter(
      /** 새 행동과 지도가 쓸 기본값 및 사용 중인 키는 예비 목록에서 뺀다. */
      key => key !== 'KeyM' && !added.some(
        /** 추가된 행동이 기본으로 쓸 글자를 미리 확보한다. */
        code => code === key) && !used.has(key));
  for (const code of [...added, 'KeyM']) {
    const key = used.has(code) ? spare.shift() : code;
    if (key) keys[code] = key;
  }
  return schema.parse({ ...old.data, keys });
}

/** 브라우저에서 설정을 읽고 변환한다. 손상되었거나 읽기를 거부하면 동작 감소 설정을 반영한 기본값을 쓴다. */
export function loadOptions(reduced: boolean): Options {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return parseOptions(JSON.parse(raw));
  } catch { /* 손상된 값이나 저장소 차단은 게임 진입을 막지 않는다. */ }
  return defaults(reduced);
}

/** 검증을 통과한 키와 효과만 저장한다. 검증이나 쓰기에 실패하면 false다. */
export function storeOptions(options: Options) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(schema.parse(options)));
    return true;
  } catch { return false; }
}

/** 현재 할당한 물리 키 코드에서 표시용 글자만 추린다. */
export function keyName(options: Options, code: Action) {
  return options.keys[code].slice(3);
}

/** 중복 지정은 서로 교환한다. 모든 행동에 항상 한 개의 키가 남는다. */
export function rebind(options: Options, action: Action, code: string): Options {
  const other = actions.find(/** 선택한 키를 이미 쓰는 행동을 찾아 두 배정을 교환한다. */ key => options.keys[key] === code);
  const keys = { ...options.keys };
  if (other) keys[other] = keys[action];
  keys[action] = code;
  return schema.parse({ ...options, keys, jump: code === options.jump ? 'Space' : options.jump,
    sneak: code === options.sneak ? 'Shift' : options.sneak });
}

/** 문자 키를 재배정한 행동으로 변환한다. 미배정 문자는 빈 문자열, 특수 키는 원래 코드를 반환한다. */
export function inputCode(options: Options, physical: string) {
  if (!/^Key[A-Z]$/.test(physical)) return physical;
  return actions.find(/** 사용자 설정에서 눌린 물리 키에 대응하는 행동을 찾는다. */ key => options.keys[key] === physical) ?? '';
}

/** 동작 감소를 우선해 화면 효과의 강도와 비활성 채널을 정하고 음량을 전달한다. */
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
