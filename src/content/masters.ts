import type { Form } from '../engine/stature.ts';
import type { full } from './stroll.ts';

export const salvoPower = 12;
/** 신궁만 쓰는 위력·사거리(칸), 조준 시간(ms), 화살 속도(칸/ms). */
export const longbow = { power: 17, range: 11, aim: 1300, speed: .01 } as const;

/** 연습과 전편의 같은 전장에 한 명만 배치한다. 기존 원정의 적·통로·보상은 바꾸지 않는다. */
export const masters = [
  { course: 'prison', since: 53, kind: 'prison_duelist', form: 'duelist' },
  { course: 'doors', since: 54, kind: 'seal_mage', form: 'mage' },
  { course: 'fort', since: 55, kind: 'fort_archer', form: 'longbow' },
] as const satisfies readonly {
  course: typeof full[number]['course']; since: number; kind: string; form: Form;
}[];

/** 규칙 도입 전에 만든 원정과 다른 전장에는 정의를 돌려주지 않는다. */
export function masterAt(course: string | undefined, rules: number) {
  return masters.find(m => m.course === course && rules >= m.since);
}
