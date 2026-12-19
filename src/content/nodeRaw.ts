import { readFileSync } from 'node:fs';
import type { RawContentFiles } from './schema.ts';

/**
 * 검증·시나리오 확장·캐시 적용 전의 기본 YAML을 호출마다 새로 읽는다.
 * @throws 기본 파일을 읽지 못하면 해당 파일의 I/O 오류를 전달한다.
 */
export function loadBaseRaw(): RawContentFiles {
  const base = new URL('../../content/base/', import.meta.url);
  return {
    statusesYaml: readFileSync(new URL('statuses.yaml', base), 'utf8'),
    skillsYaml: readFileSync(new URL('skills.yaml', base), 'utf8'),
    enemiesYaml: readFileSync(new URL('enemies.yaml', base), 'utf8'),
    itemsYaml: readFileSync(new URL('items.yaml', base), 'utf8'),
    scenariosYaml: readFileSync(new URL('scenarios.yaml', base), 'utf8'),
    classesYaml: readFileSync(new URL('classes.yaml', base), 'utf8'),
  };
}
