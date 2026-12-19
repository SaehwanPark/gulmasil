import { parse } from 'yaml';
import { z } from 'zod';

// 원문을 편집할 때 쓰는 필드만 확인한다. 기본값 적용과 참조 검증은 편집 후 buildContentPack이 맡는다.
const scenarioFile = z.looseObject({
  version: z.number(),
  scenarios: z.array(z.unknown()),
  encounters: z.array(z.unknown()),
});
const enemyFile = z.looseObject({
  enemies: z.array(z.looseObject({ id: z.string() })),
});

/** 기본 시나리오와 조우 목록을 새 정의와 합칠 수 있도록 읽는다. */
export function readScenarios(yaml: string) {
  return scenarioFile.parse(parse(yaml));
}

/** 보상 후보를 바꿀 적을 ID로 찾을 수 있도록 읽는다. */
export function readEnemies(yaml: string) {
  return enemyFile.parse(parse(yaml));
}
