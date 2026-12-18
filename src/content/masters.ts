import type { Form } from '../engine/stature.ts';
import type { full } from './stroll.ts';

export const salvoPower = 12;

/** 연습과 전편의 같은 전장에 한 명만 배치한다. 기존 원정의 적·통로·보상은 바꾸지 않는다. */
export const masters = [
  { course: 'prison', since: 53, kind: 'prison_duelist', form: 'duelist' },
  { course: 'doors', since: 54, kind: 'seal_mage', form: 'mage' },
] as const satisfies readonly {
  course: typeof full[number]['course']; since: number; kind: string; form: Form;
}[];

/** 규칙 도입 전에 만든 원정과 다른 전장에는 정의를 돌려주지 않는다. */
export function masterAt(course: string | undefined, rules: number) {
  return masters.find(m => m.course === course && rules >= m.since);
}
