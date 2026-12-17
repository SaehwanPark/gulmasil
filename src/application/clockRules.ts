import { z } from 'zod';

/** 새 모험과 감사의 기본값. 저장 형식과 별도로 올려 기록 순위와 복원 호환성을 구분한다. */
export const currentClockRules = 42;

/** 입력 재생과 저장 복원은 과거 기록에 명시된 원래 규칙을 보존한다. */
export const clockRules = z.literal([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
  29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, currentClockRules,
]);
export type ClockRules = z.infer<typeof clockRules>;
