import { z } from 'zod';

/** 새 모험과 감사의 기본값. 저장 형식과 별도로 올려 기록 순위와 복원 호환성을 구분한다. */
export const currentClockRules = 89;

/** 입력 재생과 저장 복원은 과거 기록에 명시된 원래 규칙을 보존한다. */
export const clockRules = z.literal([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
  29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, currentClockRules,
]);
export type ClockRules = z.infer<typeof clockRules>;

/** 6화의 종족·지휘·장비와 독립된 원정 전투. 적용 전 입력은 당시 시야·접촉 시각을 보존한다. */
export function campaignCombat(id: string, rules: number) {
  return rules >= 58 && ['deep_campaign', 'golden_abyss', 'forgotten_kingdom'].includes(id) ||
    rules >= 60 && id === 'seven_citadels' || rules >= 70 && id === 'mist_march' ||
    rules >= 82 && id === 'crypt_relic' || rules >= 83 && id === 'deep_gauntlet';
}

/** 같은 배치를 대조할 때만 측정기가 주입한다. 입력·저장 스키마에서는 받지 않는다. */
export type CombatTrial = 'base' | 'falloff' | 'melee' | 'both' | 'noCrossfire';
type Conditions = { readonly rules: ClockRules; readonly trial?: CombatTrial };

/** 정식 원정에는 기록한 버전의 거리 규칙을 적용한다. */
export function usesFalloff({ rules, trial }: Conditions) {
  return trial && trial !== 'noCrossfire' ? trial === 'falloff' || trial === 'both' : rules >= 42;
}

/** 먼저 검증한 거리 효과와 관계없이 근접 보상을 대조할 수 있다. */
export function usesPressure({ rules, trial }: Conditions) {
  return trial && trial !== 'noCrossfire' ? trial === 'melee' || trial === 'both' : rules >= 43;
}
