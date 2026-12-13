export const stages = [
  { course: 'bridge', name: '부서진 성문', goal: '도개교 손잡이' },
  { course: 'court', name: '종탑의 중정', goal: '종탑의 종' },
  { course: 'market', name: '잿빛 시장', goal: '상단의 인장' },
] as const;

export const depths = [
  stages[0], stages[1], { course: 'prison', name: '세 갈래 감옥', goal: '감방 빗장 두 곳' }, stages[2],
  { course: 'mine', name: '불안정한 광산', goal: '운반로 개방' },
  { course: 'doors', name: '일곱 개의 문', goal: '중앙 봉인' },
] as const;

export const full = [
  ...depths,
  { course: 'shrine', name: '가라앉는 성소', goal: '성소 수호자' },
  { course: 'gallery', name: '망령의 회랑', goal: '급강하 망령' },
  { course: 'fort', name: '뒤집힌 요새', goal: '양쪽 장치' },
  { course: 'heart', name: '심연의 심장', goal: '마력원' },
] as const;

export const practices = full.map((stage, i) => ({ ...stage, id: 'practice_' + String(i + 1).padStart(2, '0') }));

export function practiceStage(id: string | undefined) {
  return practices.find(stage => stage.id === id);
}
