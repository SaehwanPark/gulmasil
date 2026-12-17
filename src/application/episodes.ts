/** 화 번호는 모드별 표시 순서와 독립적이다. */
export const episodes = [
  'deep_campaign', 'golden_abyss', 'forgotten_kingdom', 'mist_march', 'seven_citadels', 'hell_stroll',
] as const;
export type Episode = typeof episodes[number];
export const testScenarios = ['crypt_relic', 'deep_gauntlet'] as const;

/** 검증용 단기 시나리오는 연습 및 개발 팩 장면과 별개다. */
export function isTestScenario(id: string | undefined | null) {
  return testScenarios.some(/** 등록된 두 ID만 테스트로 분류한다. */ test => test === id);
}
